import { env, serviceModes } from "@/env";
import { logger } from "@/lib/logger";
import { UpstreamServiceError } from "@/lib/errors";
import type { Locale } from "@/lib/i18n/locale";
import { getMessages } from "@/lib/i18n/messages";
import type { DietaryFilter } from "@/lib/types";
import { extractDomain } from "@/lib/search/normalize";
import {
  buildEnglishFallbackSnippets,
  MOCK_RECIPE_CATALOG_EN,
} from "@/lib/search/mock-catalog-en";
import {
  buildSpanishFallbackSnippets,
  MOCK_RECIPE_CATALOG_ES,
} from "@/lib/search/mock-catalog-es";
import { enrichSnippetsWithJsonLd } from "@/lib/search/recipe-jsonld";
import type { WebSearchOutput, WebSearchSnippet } from "@/lib/search/types";

export type { WebSearchOutput, WebSearchSnippet };

function buildRecipeQuery(
  ingredients: string[],
  dietaryFilters: DietaryFilter[],
  locale: Locale = "en"
): string {
  const queryTerms = getMessages(locale).dietaryQueryTerms;
  const localizedFilters = dietaryFilters.map((f) => queryTerms[f]);
  const dietClause =
    localizedFilters.length > 0 ? `${localizedFilters.join(" ")} ` : "";

  if (locale === "es") {
    return `receta ${dietClause}con ${ingredients.join(", ")}`.trim();
  }
  return `${dietClause}recipe using ${ingredients.join(", ")}`.trim();
}

const MEASUREMENT_UNITS = new Set([
  "cup",
  "cups",
  "tbsp",
  "tsp",
  "tablespoon",
  "tablespoons",
  "teaspoon",
  "teaspoons",
  "pound",
  "pounds",
  "lb",
  "lbs",
  "oz",
  "clove",
  "cloves",
  "gram",
  "grams",
  "kg",
  "g",
  "ml",
  "l",
  "can",
  "cans",
  "cucharada",
  "cucharadas",
  "cucharadita",
  "cucharaditas",
  "taza",
  "tazas",
  "diente",
  "dientes",
  "gramo",
  "gramos",
  "litro",
  "litros",
  "pizca",
  "lata",
  "latas",
  "bote",
  "botes",
  "rama",
  "ramas",
  "hoja",
  "hojas",
]);

const QUANTITY_TOKEN_PATTERN = /\b\d+\s?(\p{L}+)\b/gu;

const MAX_RECIPE_EXCERPT_CHARS = 2_200;

const INGREDIENT_HEADING_PREFIXES = [
  "ingredients",
  "what you'll need",
  "what you’ll need",
  "ingredientes",
  "qué necesitas",
  "que necesitas",
  "lo que necesitas",
];

function isIngredientsHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.length > 80) {
    return false;
  }
  const normalized = trimmed.replace(/^[#*\s]+/, "").toLowerCase();
  return INGREDIENT_HEADING_PREFIXES.some((prefix) =>
    normalized.startsWith(prefix)
  );
}

function hasMeasurementCue(chunk: string): boolean {
  for (const match of chunk.matchAll(QUANTITY_TOKEN_PATTERN)) {
    const unit = match[1];
    if (unit && MEASUREMENT_UNITS.has(unit.toLowerCase())) {
      return true;
    }
  }
  return chunk.split("\n").some((line) => /^[-*•]\s/.test(line.trimStart()));
}

function findIngredientsHeadingOffset(cleanedRaw: string): number {
  const lines = cleanedRaw.split("\n");
  const headingOffsets: number[] = [];
  let offset = 0;

  for (const line of lines) {
    if (isIngredientsHeadingLine(line)) {
      headingOffsets.push(offset);
    }
    offset += line.length + 1;
  }

  if (headingOffsets.length === 0) {
    return -1;
  }

  // Prefer the last Ingredients heading followed by actual ingredient quantities
  // (WordPress recipe cards typically appear after the intro story).
  for (let i = headingOffsets.length - 1; i >= 0; i--) {
    const idx = headingOffsets[i];
    if (
      idx !== undefined &&
      hasMeasurementCue(cleanedRaw.slice(idx, idx + 700))
    ) {
      return idx;
    }
  }

  return headingOffsets[headingOffsets.length - 1] ?? -1;
}

/**
 * Extracts the recipe card / Ingredients block from a scraped recipe page so
 * the AI extractor sees the complete ingredient list instead of a blog intro.
 */
export function extractRecipeExcerpt(
  rawContent: string | null | undefined,
  fallbackSnippet: string
): string {
  const cleanedRaw = rawContent
    ?.replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleanedRaw) {
    return fallbackSnippet.slice(0, 1_200);
  }

  const headingIndex = findIngredientsHeadingOffset(cleanedRaw);
  if (headingIndex >= 0) {
    const start = Math.max(0, headingIndex - 320);
    const end = Math.min(cleanedRaw.length, start + MAX_RECIPE_EXCERPT_CHARS);
    return cleanedRaw.slice(start, end).trim();
  }

  return (fallbackSnippet || cleanedRaw).slice(0, 1_400);
}

async function fetchUpstreamJson<T>(
  serviceName: string,
  url: string,
  init: RequestInit
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    logger.error(
      { err, service: serviceName },
      "Upstream search network or timeout error"
    );
    throw new UpstreamServiceError(serviceName);
  }

  if (!response.ok) {
    logger.error(
      { status: response.status, service: serviceName },
      "Upstream search request failed"
    );
    throw new UpstreamServiceError(serviceName);
  }

  try {
    return (await response.json()) as T;
  } catch (err) {
    logger.error(
      { err, service: serviceName },
      "Upstream search returned invalid JSON"
    );
    throw new UpstreamServiceError(serviceName);
  }
}

async function searchTavily(query: string): Promise<WebSearchSnippet[]> {
  const apiKey = env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new UpstreamServiceError("Tavily Search");
  }

  const data = await fetchUpstreamJson<{
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      raw_content?: string | null;
    }>;
  }>("Tavily Search", "https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      max_results: 10,
      include_answer: false,
      include_raw_content: true,
      exclude_domains: [
        "pinterest.com",
        "youtube.com",
        "tiktok.com",
        "instagram.com",
      ],
    }),
    signal: AbortSignal.timeout(15_000),
  });

  return (data.results ?? [])
    .filter(
      (
        r
      ): r is {
        title: string;
        url: string;
        content: string;
        raw_content?: string | null;
      } => Boolean(r.title && r.url && (r.content || r.raw_content))
    )
    .slice(0, 10)
    .map((r) => ({
      title: r.title,
      url: r.url,
      sourceDomain: extractDomain(r.url),
      snippet: extractRecipeExcerpt(r.raw_content, r.content ?? ""),
    }));
}

async function searchSerper(
  query: string,
  locale: Locale = "en"
): Promise<WebSearchSnippet[]> {
  const apiKey = env.SERPER_API_KEY;
  if (!apiKey) {
    throw new UpstreamServiceError("Serper Search");
  }

  const data = await fetchUpstreamJson<{
    organic?: Array<{
      title?: string;
      link?: string;
      snippet?: string;
      rating?: number;
      ratingCount?: number;
    }>;
  }>("Serper Search", "https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({
      q: query,
      num: 10,
      ...(locale === "es" ? { hl: "es", gl: "es" } : {}),
    }),
    signal: AbortSignal.timeout(12_000),
  });

  return (data.organic ?? [])
    .filter(
      (
        r
      ): r is {
        title: string;
        link: string;
        snippet: string;
        rating?: number;
        ratingCount?: number;
      } => Boolean(r.title && r.link && r.snippet)
    )
    .slice(0, 10)
    .map((r) => ({
      title: r.title,
      url: r.link,
      sourceDomain: extractDomain(r.link),
      snippet: [
        r.snippet,
        r.rating ? `Rating: ${r.rating}/5 (${r.ratingCount ?? 0} reviews)` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    }));
}

async function searchBrave(
  query: string,
  locale: Locale = "en"
): Promise<WebSearchSnippet[]> {
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", "10");
  if (locale === "es") {
    url.searchParams.set("search_lang", "es");
    url.searchParams.set("country", "ES");
  }

  const apiKey = env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    throw new UpstreamServiceError("Brave Search");
  }

  const data = await fetchUpstreamJson<{
    web?: {
      results?: Array<{ title?: string; url?: string; description?: string }>;
    };
  }>("Brave Search", url.toString(), {
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey,
    },
    signal: AbortSignal.timeout(12_000),
  });

  return (data.web?.results ?? [])
    .filter((r): r is { title: string; url: string; description: string } =>
      Boolean(r.title && r.url && r.description)
    )
    .slice(0, 10)
    .map((r) => ({
      title: r.title,
      url: r.url,
      sourceDomain: extractDomain(r.url),
      snippet: r.description.slice(0, 800),
    }));
}

function searchMockCatalog(
  ingredients: string[],
  dietaryFilters: DietaryFilter[],
  locale: Locale = "en"
): WebSearchSnippet[] {
  const catalog =
    locale === "es" ? MOCK_RECIPE_CATALOG_ES : MOCK_RECIPE_CATALOG_EN;
  const normalizedUserSet = new Set(ingredients.map((i) => i.toLowerCase()));

  const scored = catalog.map((item) => {
    const meta = item.mockMeta;
    const matchesDiet = meta
      ? dietaryFilters.every((filter) => meta.dietaryTags.includes(filter))
      : false;
    const overlap = meta
      ? meta.ingredients.filter((ing) =>
          Array.from(normalizedUserSet).some(
            (u) => ing.includes(u) || u.includes(ing)
          )
        ).length
      : 0;

    return { item, matchesDiet, overlap };
  });

  const dietFiltered = scored.filter((entry) => entry.matchesDiet);
  const pool = dietFiltered.length >= 3 ? dietFiltered : scored;

  const sortedPool = pool.toSorted((a, b) => {
    if (b.overlap !== a.overlap) {
      return b.overlap - a.overlap;
    }
    return (b.item.mockMeta?.rating ?? 0) - (a.item.mockMeta?.rating ?? 0);
  });

  const ranked = sortedPool.slice(0, 8).map((entry) => entry.item);

  const topOverlap = sortedPool[0]?.overlap ?? 0;
  if (topOverlap === 0 && ingredients.length > 0) {
    const primary = ingredients.slice(0, 4);
    const fallbacks =
      locale === "es"
        ? buildSpanishFallbackSnippets(primary, dietaryFilters)
        : buildEnglishFallbackSnippets(primary, dietaryFilters);
    ranked.unshift(...fallbacks);
  }

  return ranked.slice(0, 8);
}

export async function searchWebRecipes(
  ingredients: string[],
  dietaryFilters: DietaryFilter[],
  locale: Locale = "en"
): Promise<WebSearchOutput> {
  const provider = serviceModes.search;
  const query = buildRecipeQuery(ingredients, dietaryFilters, locale);

  logger.info(
    { provider, locale, query, dietaryFilters },
    "Running recipe web search"
  );

  if (provider === "tavily") {
    const raw = await searchTavily(query);
    return { provider, results: await enrichSnippetsWithJsonLd(raw, locale) };
  }
  if (provider === "serper") {
    const raw = await searchSerper(query, locale);
    return { provider, results: await enrichSnippetsWithJsonLd(raw, locale) };
  }
  if (provider === "brave") {
    const raw = await searchBrave(query, locale);
    return { provider, results: await enrichSnippetsWithJsonLd(raw, locale) };
  }

  return {
    provider: "mock",
    results: searchMockCatalog(ingredients, dietaryFilters, locale),
  };
}
