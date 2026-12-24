import { env, serviceModes } from "@/env";
import { logger } from "@/lib/logger";
import { UpstreamServiceError } from "@/lib/errors";
import type { Locale } from "@/lib/i18n/locale";
import { getMessages } from "@/lib/i18n/messages";
import type { DietaryFilter, SearchProvider } from "@/lib/types";
import { extractDomain } from "@/lib/search/normalize";
import {
  buildSpanishFallbackSnippets,
  MOCK_RECIPE_CATALOG_ES,
} from "@/lib/search/mock-catalog-es";
import {
  enrichSnippetsWithJsonLd,
  type StructuredRecipeMeta,
} from "@/lib/search/recipe-jsonld";

const DIET_VEGAN: DietaryFilter = "Vegan";
const DIET_VEGETARIAN: DietaryFilter = "Vegetarian";
const DIET_GLUTEN_FREE: DietaryFilter = "Gluten-Free";
const DIET_DAIRY_FREE: DietaryFilter = "Dairy-Free";
const DIET_HIGH_PROTEIN: DietaryFilter = "High-Protein";
const DIET_LOW_FODMAP: DietaryFilter = "Low-FODMAP";
const DIET_KETO: DietaryFilter = "Keto";

const COOK_15_MINS = "15 mins";
const COOK_20_MINS = "20 mins";
const COOK_25_MINS = "25 mins";
const COOK_30_MINS = "30 mins";
const SERIOUS_EATS_DOMAIN = "seriouseats.com";

export interface WebSearchSnippet {
  title: string;
  url: string;
  sourceDomain: string;
  snippet: string;
  // Verified Schema.org JSON-LD metadata parsed directly from the recipe page
  structuredMeta?: StructuredRecipeMeta;
  // Optional structured hints used by mock extractor when OPENAI_API_KEY is unset
  mockMeta?: {
    ingredients: string[];
    dietaryTags: DietaryFilter[];
    rating: number;
    reviewCount: number;
    cookTime: string;
  };
}

export interface WebSearchOutput {
  provider: SearchProvider;
  results: WebSearchSnippet[];
}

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
    if (MEASUREMENT_UNITS.has(match[1].toLowerCase())) {
      return true;
    }
  }
  return chunk
    .split("\n")
    .some((line) => /^[-*•]\s/.test(line.trimStart()));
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
    if (hasMeasurementCue(cleanedRaw.slice(idx, idx + 700))) {
      return idx;
    }
  }

  return headingOffsets[headingOffsets.length - 1];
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

async function searchTavily(query: string): Promise<WebSearchSnippet[]> {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: env.TAVILY_API_KEY,
      query,
      search_depth: "basic",
      max_results: 10,
      include_answer: false,
      include_raw_content: true,
      exclude_domains: ["pinterest.com", "youtube.com", "tiktok.com", "instagram.com"],
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    logger.error({ status: response.status }, "Tavily search request failed");
    throw new UpstreamServiceError("Tavily Search");
  }

  const data = (await response.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      raw_content?: string | null;
    }>;
  };

  return (data.results ?? [])
    .filter((r): r is { title: string; url: string; content: string; raw_content?: string | null } =>
      Boolean(r.title && r.url && (r.content || r.raw_content))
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
  const response = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": env.SERPER_API_KEY!,
    },
    body: JSON.stringify({
      q: query,
      num: 10,
      ...(locale === "es" ? { hl: "es", gl: "es" } : {}),
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    logger.error({ status: response.status }, "Serper search request failed");
    throw new UpstreamServiceError("Serper Search");
  }

  const data = (await response.json()) as {
    organic?: Array<{
      title?: string;
      link?: string;
      snippet?: string;
      rating?: number;
      ratingCount?: number;
    }>;
  };

  return (data.organic ?? [])
    .filter((r): r is { title: string; link: string; snippet: string; rating?: number; ratingCount?: number } =>
      Boolean(r.title && r.link && r.snippet)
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

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": env.BRAVE_SEARCH_API_KEY!,
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    logger.error({ status: response.status }, "Brave search request failed");
    throw new UpstreamServiceError("Brave Search");
  }

  const data = (await response.json()) as {
    web?: {
      results?: Array<{ title?: string; url?: string; description?: string }>;
    };
  };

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

// Curated real-world recipe catalog used in MOCK_MODE when no search API key is set.
const MOCK_RECIPE_CATALOG: WebSearchSnippet[] = [
  {
    title: "Warm Moroccan Chickpea, Spinach & Tomato Skillet",
    url: "https://minimalistbaker.com/moroccan-spiced-chickpea-spinach-skillet/",
    sourceDomain: "minimalistbaker.com",
    snippet:
      "A 25-minute one-pan stew simmered with chickpeas, baby spinach, diced tomatoes, garlic, cumin, and olive oil. Rated 4.9/5 across 412 reviews.",
    mockMeta: {
      ingredients: ["chickpeas", "spinach", "tomatoes", "garlic", "olive oil", "cumin"],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_DAIRY_FREE, DIET_HIGH_PROTEIN],
      rating: 4.9,
      reviewCount: 412,
      cookTime: COOK_25_MINS,
    },
  },
  {
    title: "Mediterranean Chickpea & Spinach Shakshuka",
    url: "https://cookieandkate.com/chickpea-spinach-shakshuka-recipe/",
    sourceDomain: "cookieandkate.com",
    snippet:
      "Spiced tomato and chickpea sauce wilted with fresh spinach and topped with jammy poached eggs and crumbled feta. Ready in 30 minutes. 4.8 stars (289 reviews).",
    mockMeta: {
      ingredients: ["chickpeas", "spinach", "tomatoes", "eggs", "garlic", "feta", "olive oil"],
      dietaryTags: [DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_HIGH_PROTEIN],
      rating: 4.8,
      reviewCount: 289,
      cookTime: COOK_30_MINS,
    },
  },
  {
    title: "Crispy Lemon Garlic Chickpeas with Wilted Spinach",
    url: "https://www.loveandlemons.com/crispy-garlic-chickpeas-spinach/",
    sourceDomain: "loveandlemons.com",
    snippet:
      "Pan-roasted chickpeas tossed with baby spinach, fresh lemon juice, garlic, and flaky salt. 20 minutes start to finish. 4.7/5 (198 reviews).",
    mockMeta: {
      ingredients: ["chickpeas", "spinach", "garlic", "lemon", "olive oil"],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_DAIRY_FREE],
      rating: 4.7,
      reviewCount: 198,
      cookTime: COOK_20_MINS,
    },
  },
  {
    title: "15-Minute Tomato Spinach Pasta with Roasted Chickpeas",
    url: "https://www.budgetbytes.com/tomato-spinach-chickpea-pasta/",
    sourceDomain: "budgetbytes.com",
    snippet:
      "Weeknight pasta tossed in a silky blistered tomato sauce with baby spinach, crispy chickpeas, garlic, and olive oil. 4.8/5 (530 reviews).",
    mockMeta: {
      ingredients: ["pasta", "tomatoes", "spinach", "chickpeas", "garlic", "olive oil"],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 530,
      cookTime: COOK_15_MINS,
    },
  },
  {
    title: "Creamy Tuscan Garlic Chicken with Spinach & Tomatoes",
    url: "https://www.recipetineats.com/creamy-tuscan-chicken-spinach-tomatoes/",
    sourceDomain: "recipetineats.com",
    snippet:
      "Golden pan-seared chicken breasts in a garlicky parmesan cream sauce with wilted spinach and cherry tomatoes. 30 minutes. 4.9/5 (1,240 reviews).",
    mockMeta: {
      ingredients: ["chicken", "spinach", "tomatoes", "garlic", "heavy cream", "parmesan"],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_KETO, DIET_HIGH_PROTEIN],
      rating: 4.9,
      reviewCount: 1240,
      cookTime: COOK_30_MINS,
    },
  },
  {
    title: "Low-FODMAP Herb Chicken, Spinach & Rice Bowl",
    url: "https://www.monashfodmap.com/recipe/herb-chicken-spinach-rice-bowl/",
    sourceDomain: "monashfodmap.com",
    snippet:
      "Gentle, gut-friendly skillet with chicken breast, baby spinach, tomatoes, jasmine rice, lemon, and garlic-infused olive oil. 25 mins. 4.6/5 (142 reviews).",
    mockMeta: {
      ingredients: ["chicken", "spinach", "tomatoes", "rice", "lemon", "olive oil"],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_DAIRY_FREE, DIET_LOW_FODMAP, DIET_HIGH_PROTEIN],
      rating: 4.6,
      reviewCount: 142,
      cookTime: COOK_25_MINS,
    },
  },
  {
    title: "Sizzling Lemon Butter Salmon with Garlic Spinach",
    url: "https://www.seriouseats.com/pan-seared-salmon-lemon-garlic-spinach",
    sourceDomain: SERIOUS_EATS_DOMAIN,
    snippet:
      "Crisp-skinned salmon fillets finished with browned butter, lemon zest, and quickly sautéed spinach. 18 mins. 4.9/5 (640 reviews).",
    mockMeta: {
      ingredients: ["salmon", "spinach", "lemon", "butter", "garlic"],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_KETO, DIET_HIGH_PROTEIN, DIET_LOW_FODMAP],
      rating: 4.9,
      reviewCount: 640,
      cookTime: "18 mins",
    },
  },
  {
    title: "5-Ingredient Egg & Spinach Cheese Frittata",
    url: "https://smittenkitchen.com/2020/04/spinach-tomato-feta-frittata/",
    sourceDomain: "smittenkitchen.com",
    snippet:
      "Fluffy oven-finished frittata packed with eggs, baby spinach, sweet tomatoes, and tangy cheese. Great for breakfast or dinner. 22 mins. 4.8/5 (315 reviews).",
    mockMeta: {
      ingredients: ["eggs", "spinach", "tomatoes", "cheese", "olive oil"],
      dietaryTags: [DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_KETO, DIET_LOW_FODMAP, DIET_HIGH_PROTEIN],
      rating: 4.8,
      reviewCount: 315,
      cookTime: "22 mins",
    },
  },
  {
    title: "Spicy Garlic Fried Rice with Eggs & Scallions",
    url: "https://www.seriouseats.com/easy-vegetable-fried-rice-recipe",
    sourceDomain: SERIOUS_EATS_DOMAIN,
    snippet:
      "High-heat wok fried rice with leftover rice, scrambled eggs, garlic, soy sauce, and crisp greens. 15 mins. 4.8/5 (890 reviews).",
    mockMeta: {
      ingredients: ["rice", "eggs", "garlic", "soy sauce", "scallions", "carrots"],
      dietaryTags: [DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 890,
      cookTime: COOK_15_MINS,
    },
  },
  {
    title: "Crispy Roasted Chickpea & Avocado Grain Bowl",
    url: "https://www.bonappetit.com/recipe/crispy-chickpea-avocado-tomato-bowl",
    sourceDomain: "bonappetit.com",
    snippet:
      "Spiced roasted chickpeas layered over greens, tomatoes, ripe avocado, and a bright lemon-tahini drizzle. 25 mins. 4.7/5 (224 reviews).",
    mockMeta: {
      ingredients: ["chickpeas", "avocado", "tomatoes", "spinach", "lemon", "tahini"],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_DAIRY_FREE],
      rating: 4.7,
      reviewCount: 224,
      cookTime: COOK_25_MINS,
    },
  },
  {
    title: "One-Pot Coconut Tomato Chickpea Curry",
    url: "https://rainbowplantlife.com/chickpea-spinach-coconut-curry/",
    sourceDomain: "rainbowplantlife.com",
    snippet:
      "Rich, aromatic curry with chickpeas, crushed tomatoes, baby spinach, garlic, ginger, and coconut milk. 30 mins. 4.9/5 (910 reviews).",
    mockMeta: {
      ingredients: ["chickpeas", "tomatoes", "spinach", "coconut milk", "garlic", "ginger"],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_DAIRY_FREE],
      rating: 4.9,
      reviewCount: 910,
      cookTime: COOK_30_MINS,
    },
  },
  {
    title: "Low-FODMAP Lemon Olive Oil Pasta with Tomatoes & Spinach",
    url: "https://funwithoutfodmaps.com/low-fodmap-tomato-spinach-pasta/",
    sourceDomain: "funwithoutfodmaps.com",
    snippet:
      "Gluten-free pasta tossed with cherry tomatoes, fresh spinach, olive oil, lemon zest, and basil — zero onion or garlic bulbs. 20 mins. 4.7/5 (112 reviews).",
    mockMeta: {
      ingredients: ["pasta", "tomatoes", "spinach", "olive oil", "lemon", "basil"],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_DAIRY_FREE, DIET_LOW_FODMAP],
      rating: 4.7,
      reviewCount: 112,
      cookTime: COOK_20_MINS,
    },
  },
  {
    title: "Black Bean, Corn & Tomato Skillet Tacos",
    url: "https://cookieandkate.com/quick-black-bean-tomato-tacos/",
    sourceDomain: "cookieandkate.com",
    snippet:
      "Fast weeknight tacos loaded with black beans, diced tomatoes, avocado, lime, and cilantro. 20 mins. 4.8/5 (340 reviews).",
    mockMeta: {
      ingredients: ["black beans", "tomatoes", "avocado", "lime", "tortillas", "onion"],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 340,
      cookTime: COOK_20_MINS,
    },
  },
  {
    title: "Garlic Herb Roasted Potatoes, Chicken & Broccoli Sheet Pan",
    url: "https://www.budgetbytes.com/sheet-pan-garlic-chicken-potatoes-broccoli/",
    sourceDomain: "budgetbytes.com",
    snippet:
      "One-pan roasted chicken thighs with crispy baby potatoes, broccoli florets, garlic, and olive oil. 35 mins. 4.8/5 (620 reviews).",
    mockMeta: {
      ingredients: ["chicken", "potatoes", "broccoli", "garlic", "olive oil"],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_DAIRY_FREE, DIET_HIGH_PROTEIN],
      rating: 4.8,
      reviewCount: 620,
      cookTime: "35 mins",
    },
  },
];

function buildEnglishFallbackSnippets(
  primary: string[],
  dietaryFilters: DietaryFilter[]
): WebSearchSnippet[] {
  const titleIngredients = primary
    .map((i) => i.charAt(0).toUpperCase() + i.slice(1))
    .join(", ");
  const slug = primary.join("-").replace(/\s+/g, "-");

  return [
    {
      title: `20-Minute Skillet with ${titleIngredients}`,
      url: `https://www.seriouseats.com/quick-skillet-${slug}`,
      sourceDomain: SERIOUS_EATS_DOMAIN,
      snippet: `A flexible weeknight sauté featuring ${primary.join(", ")} finished with olive oil, sea salt, and cracked black pepper. 20 mins. 4.8/5.`,
      mockMeta: {
        ingredients: [...primary, "olive oil", "salt"],
        dietaryTags: dietaryFilters,
        rating: 4.8,
        reviewCount: 184,
        cookTime: COOK_20_MINS,
      },
    },
    {
      title: `Sheet-Pan Roasted ${titleIngredients} Bowl`,
      url: `https://www.loveandlemons.com/roasted-${slug}-bowl`,
      sourceDomain: "loveandlemons.com",
      snippet: `Caramelized oven-roasted ${primary.join(", ")} served warm with herbs and a bright citrus drizzle. 30 mins. 4.7/5.`,
      mockMeta: {
        ingredients: [...primary, "olive oil", "lemon", "herbs"],
        dietaryTags: dietaryFilters,
        rating: 4.7,
        reviewCount: 129,
        cookTime: COOK_30_MINS,
      },
    },
  ];
}

function searchMockCatalog(
  ingredients: string[],
  dietaryFilters: DietaryFilter[],
  locale: Locale = "en"
): WebSearchSnippet[] {
  const catalog =
    locale === "es" ? MOCK_RECIPE_CATALOG_ES : MOCK_RECIPE_CATALOG;
  const normalizedUserSet = new Set(ingredients.map((i) => i.toLowerCase()));

  const scored = catalog.map((item) => {
    const meta = item.mockMeta!;
    const matchesDiet = dietaryFilters.every((filter) =>
      meta.dietaryTags.includes(filter)
    );
    const overlap = meta.ingredients.filter((ing) =>
      Array.from(normalizedUserSet).some(
        (u) => ing.includes(u) || u.includes(ing)
      )
    ).length;

    return { item, matchesDiet, overlap };
  });

  const dietFiltered = scored.filter((entry) => entry.matchesDiet);
  const pool = dietFiltered.length >= 3 ? dietFiltered : scored;

  const ranked = pool
    .toSorted((a, b) => {
      if (b.overlap !== a.overlap) {
        return b.overlap - a.overlap;
      }
      return (b.item.mockMeta?.rating ?? 0) - (a.item.mockMeta?.rating ?? 0);
    })
    .slice(0, 8)
    .map((entry) => entry.item);

  const topOverlap = pool[0]?.overlap ?? 0;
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
