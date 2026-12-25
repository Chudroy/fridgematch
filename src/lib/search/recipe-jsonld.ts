import { lookup } from "node:dns/promises";
import net from "node:net";
import type { Locale } from "@/lib/i18n/locale";
import { logger } from "@/lib/logger";

export interface StructuredRecipeMeta {
  ingredients: string[];
  rating: number | null;
  reviewCount: number | null;
  cookTime: string | null;
}

const FETCH_TIMEOUT_MS = 3_000;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECT_HOPS = 1;
const MAX_ENRICHED_URLS = 8;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata",
]);

const PRIVATE_IPV4_RANGES: ReadonlyArray<
  readonly [number, number, number, number]
> = [
  [0, 0, 0, 255],
  [10, 10, 0, 255],
  [100, 100, 64, 127],
  [127, 127, 0, 255],
  [169, 169, 254, 254],
  [172, 172, 16, 31],
  [192, 192, 168, 168],
  [224, 255, 0, 255],
];

const PRIVATE_IPV6_PREFIXES = ["fc", "fd", "fe8", "fe9", "fea", "feb"];

function isValidOctet(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n <= 255;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || !parts.every(isValidOctet)) {
    return true;
  }
  const [a, b] = parts;
  if (a === undefined || b === undefined) {
    return true;
  }
  return PRIVATE_IPV4_RANGES.some(
    ([minA, maxA, minB, maxB]) =>
      a >= minA && a <= maxA && b >= minB && b <= maxB
  );
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIpv4(ip);
  }
  if (version !== 6) {
    return true;
  }
  if (ip === "::" || ip === "::1") {
    return true;
  }
  if (ip.startsWith("::ffff:")) {
    return isPrivateIpv4(ip.slice(7));
  }
  return PRIVATE_IPV6_PREFIXES.some((prefix) => ip.startsWith(prefix));
}

function isAllowedPublicHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, "");
  if (!lower || BLOCKED_HOSTNAMES.has(lower)) {
    return false;
  }
  if (
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".localhost")
  ) {
    return false;
  }
  if (net.isIP(lower) !== 0) {
    return !isPrivateOrReservedIp(lower);
  }
  return lower.includes(".");
}

export async function assertSafePublicRecipeUrl(
  rawUrl: string
): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  if (parsed.port && parsed.port !== "443") {
    return null;
  }
  if (!isAllowedPublicHostname(parsed.hostname)) {
    return null;
  }

  try {
    const records = await lookup(parsed.hostname, { all: true });
    if (records.length === 0) {
      return null;
    }
    if (records.some((r) => isPrivateOrReservedIp(r.address))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function formatSpanishDuration(hours: number, mins: number): string | null {
  if (hours > 0 && mins > 0) {
    return `${hours} h ${mins} min`;
  }
  if (hours > 0) {
    return `${hours} h`;
  }
  if (mins > 0) {
    return `${mins} min`;
  }
  return null;
}

function formatEnglishDuration(hours: number, mins: number): string | null {
  if (hours > 0 && mins > 0) {
    return `${hours} hr ${mins} mins`;
  }
  if (hours > 0) {
    return hours === 1 ? "1 hr" : `${hours} hrs`;
  }
  if (mins > 0) {
    return mins === 1 ? "1 min" : `${mins} mins`;
  }
  return null;
}

function extractIsoUnit(timePart: string, unit: "H" | "M"): number {
  const unitIdx = timePart.indexOf(unit);
  if (unitIdx <= 0) {
    return 0;
  }
  let start = unitIdx - 1;
  while (start > 0) {
    const ch = timePart[start - 1];
    if (ch === undefined || ch < "0" || ch > "9") {
      break;
    }
    start -= 1;
  }
  const digits = timePart.slice(start, unitIdx);
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatIsoDuration(
  raw: unknown,
  locale: Locale = "en"
): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const upper = trimmed.toUpperCase();
  if (!upper.startsWith("P")) {
    return trimmed.slice(0, 60);
  }

  const timeIndex = upper.indexOf("T");
  const timePart = timeIndex >= 0 ? upper.slice(timeIndex + 1) : "";
  const hours = extractIsoUnit(timePart, "H");
  const mins = extractIsoUnit(timePart, "M");

  return locale === "es"
    ? formatSpanishDuration(hours, mins)
    : formatEnglishDuration(hours, mins);
}

function decodeBasicEntities(text: string): string {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replaceAll("&nbsp;", " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRecipeNode(node: Record<string, unknown>): boolean {
  const typeVal = node["@type"];
  if (typeof typeVal === "string") {
    return typeVal === "Recipe" || typeVal.endsWith("/Recipe");
  }
  if (Array.isArray(typeVal)) {
    return typeVal.some(
      (entry) =>
        typeof entry === "string" &&
        (entry === "Recipe" || entry.endsWith("/Recipe"))
    );
  }
  return false;
}

function findRecipeNode(
  value: unknown,
  depth = 0
): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || depth > 5) {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipeNode(item, depth + 1);
      if (found) {
        return found;
      }
    }
    return null;
  }

  const record = value as Record<string, unknown>;
  if (isRecipeNode(record)) {
    return record;
  }
  if (Array.isArray(record["@graph"])) {
    return findRecipeNode(record["@graph"], depth + 1);
  }
  return null;
}

function extractRatingFields(node: Record<string, unknown>): {
  rating: number | null;
  reviewCount: number | null;
} {
  const agg = node.aggregateRating;
  if (!agg || typeof agg !== "object") {
    return { rating: null, reviewCount: null };
  }
  const aggRec = agg as Record<string, unknown>;
  const rawVal = Number(aggRec.ratingValue);
  const rating =
    Number.isFinite(rawVal) && rawVal > 0 && rawVal <= 5
      ? Math.round(rawVal * 10) / 10
      : null;

  const rawCount = Number(aggRec.ratingCount ?? aggRec.reviewCount);
  const reviewCount =
    Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : null;

  return { rating, reviewCount };
}

function extractIngredientList(node: Record<string, unknown>): string[] {
  const rawList = node.recipeIngredient ?? node.ingredients;
  if (!Array.isArray(rawList)) {
    return [];
  }
  return rawList
    .filter((item): item is string => typeof item === "string")
    .map((item) => decodeBasicEntities(item).slice(0, 120))
    .filter(Boolean)
    .slice(0, 35);
}

function readNextScriptBlock(
  lower: string,
  html: string,
  cursor: number
): { content: string | null; nextCursor: number } | null {
  const scriptStart = lower.indexOf("<script", cursor);
  if (scriptStart === -1) {
    return null;
  }
  const tagEnd = lower.indexOf(">", scriptStart);
  const closeStart = tagEnd === -1 ? -1 : lower.indexOf("</script", tagEnd + 1);
  if (tagEnd === -1 || closeStart === -1) {
    return null;
  }

  const openTag = lower.slice(scriptStart, tagEnd + 1);
  const content = openTag.includes("application/ld+json")
    ? html.slice(tagEnd + 1, closeStart).trim() || null
    : null;
  return { content, nextCursor: closeStart + 9 };
}

function extractJsonLdBlocks(html: string): string[] {
  const blocks: string[] = [];
  const lower = html.toLowerCase();
  let cursor = 0;

  while (cursor < lower.length && blocks.length < 12) {
    const next = readNextScriptBlock(lower, html, cursor);
    if (!next) {
      break;
    }
    if (next.content) {
      blocks.push(next.content);
    }
    cursor = next.nextCursor;
  }

  return blocks;
}

export function parseRecipeJsonLd(
  html: string,
  locale: Locale = "en"
): StructuredRecipeMeta | null {
  const blocks = extractJsonLdBlocks(html);

  for (const block of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(block);
    } catch {
      continue;
    }

    const recipeNode = findRecipeNode(parsed);
    if (!recipeNode) {
      continue;
    }

    const ingredients = extractIngredientList(recipeNode);
    const { rating, reviewCount } = extractRatingFields(recipeNode);
    const cookTime =
      formatIsoDuration(recipeNode.totalTime, locale) ??
      formatIsoDuration(recipeNode.cookTime, locale) ??
      formatIsoDuration(recipeNode.prepTime, locale);

    if (ingredients.length > 0 || rating !== null || cookTime !== null) {
      return { ingredients, rating, reviewCount, cookTime };
    }
  }

  return null;
}

async function readHtmlWithByteCap(response: Response): Promise<string> {
  if (!response.body) {
    return (await response.text()).slice(0, MAX_HTML_BYTES);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let result = "";

  try {
    while (received < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) {
        break;
      }
      received += value.byteLength;
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  result += decoder.decode();
  return result;
}

async function fetchPublicHtml(
  rawUrl: string,
  hopsRemaining = MAX_REDIRECT_HOPS
): Promise<string | null> {
  const safeUrl = await assertSafePublicRecipeUrl(rawUrl);
  if (!safeUrl) {
    return null;
  }

  const response = await fetch(safeUrl.toString(), {
    method: "GET",
    redirect: "manual",
    headers: {
      Accept: "text/html,application/xhtml+xml;q=0.9",
      "User-Agent":
        "FridgeMatchBot/1.0 (+https://fridgematch.ngaritagoitia.com)",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (response.status >= 300 && response.status < 400 && hopsRemaining > 0) {
    const location = response.headers.get("location");
    if (!location) {
      return null;
    }
    const nextUrl = new URL(location, safeUrl).toString();
    return fetchPublicHtml(nextUrl, hopsRemaining - 1);
  }

  if (!response.ok) {
    return null;
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (
    !contentType.includes("text/html") &&
    !contentType.includes("application/xhtml")
  ) {
    return null;
  }

  return readHtmlWithByteCap(response);
}

const SNIPPET_LABELS: Record<
  Locale,
  { rating: string; reviews: string; cookTime: string; ingredients: string }
> = {
  en: {
    rating: "Rating",
    reviews: "reviews",
    cookTime: "Cook Time",
    ingredients: "Ingredients",
  },
  es: {
    rating: "Valoración",
    reviews: "reseñas",
    cookTime: "Tiempo de cocción",
    ingredients: "Ingredientes",
  },
};

async function fetchRecipeJsonLd(
  url: string,
  locale: Locale = "en"
): Promise<StructuredRecipeMeta | null> {
  try {
    const html = await fetchPublicHtml(url);
    if (!html) {
      return null;
    }
    return parseRecipeJsonLd(html, locale);
  } catch {
    return null;
  }
}

export function formatStructuredRecipeSnippet(
  meta: StructuredRecipeMeta,
  fallbackSnippet: string,
  locale: Locale = "en"
): string {
  const labels = SNIPPET_LABELS[locale];
  const headerLines: string[] = [];
  if (meta.rating !== null) {
    const countSuffix =
      meta.reviewCount !== null
        ? ` (${meta.reviewCount} ${labels.reviews})`
        : "";
    headerLines.push(`${labels.rating}: ${meta.rating}/5${countSuffix}`);
  }
  if (meta.cookTime) {
    headerLines.push(`${labels.cookTime}: ${meta.cookTime}`);
  }
  if (meta.ingredients.length > 0) {
    const bullets = meta.ingredients.map((i) => `- ${i}`).join("\n");
    headerLines.push(`${labels.ingredients}:\n${bullets}`);
  }

  if (headerLines.length === 0) {
    return fallbackSnippet;
  }

  const structuredBlock = headerLines.join("\n");
  if (meta.ingredients.length > 0) {
    return structuredBlock.slice(0, 2_400);
  }
  return `${structuredBlock}\n\n${fallbackSnippet}`.slice(0, 2_400);
}

export async function enrichSnippetsWithJsonLd<
  T extends {
    url: string;
    snippet: string;
    structuredMeta?: StructuredRecipeMeta;
  },
>(
  snippets: T[],
  locale: Locale = "en"
): Promise<Array<T & { structuredMeta?: StructuredRecipeMeta }>> {
  const targets = snippets.slice(0, MAX_ENRICHED_URLS);
  const settled = await Promise.allSettled(
    targets.map((s) => fetchRecipeJsonLd(s.url, locale))
  );

  let enrichedCount = 0;
  const output = snippets.map((item, idx) => {
    if (idx >= settled.length) {
      return item;
    }
    const outcome = settled[idx];
    if (!outcome || outcome.status !== "fulfilled" || !outcome.value) {
      return item;
    }
    enrichedCount += 1;
    const meta = outcome.value;
    return {
      ...item,
      structuredMeta: meta,
      snippet: formatStructuredRecipeSnippet(meta, item.snippet, locale),
    };
  });

  logger.info(
    { candidateCount: targets.length, enrichedCount, locale },
    "Completed Schema.org JSON-LD recipe enrichment"
  );

  return output;
}
