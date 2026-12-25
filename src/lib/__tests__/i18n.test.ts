import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import {
  extractCookieValue,
  getLocaleFromHeaders,
  normalizeLocale,
  resolveLocaleFromAcceptLanguage,
  resolveRequestLocale,
  toHtmlLang,
  toOpenGraphLocale,
} from "@/lib/i18n/locale";
import { formatTemplate, getMessages } from "@/lib/i18n/messages";
import { getApiMessages } from "@/lib/i18n/api-messages";
import {
  handleApiError,
  PaymentRequiredError,
  RateLimitError,
  UpstreamServiceError,
} from "@/lib/errors";
import { searchRequestSchema } from "@/lib/types";
import { normalizeSearchInput } from "@/lib/search/normalize";
import {
  formatIsoDuration,
  formatStructuredRecipeSnippet,
} from "@/lib/search/recipe-jsonld";
import {
  extractRecipeExcerpt,
  searchWebRecipes,
} from "@/lib/search/web-search";
import { extractAndRankRecipes } from "@/lib/search/extract-recipes";

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (name === "fm_locale" ? { value: "es" } : undefined),
  })),
  headers: vi.fn(
    async () => new Headers({ "accept-language": "en-US,en;q=0.9" })
  ),
}));

import enDictionary from "@/lib/i18n/dictionaries/en.json";
import esDictionary from "@/lib/i18n/dictionaries/es.json";
import { getServerLocale } from "@/lib/i18n/server";

function flattenStrings(obj: unknown, prefix = ""): Map<string, string | null> {
  const result = new Map<string, string | null>();
  if (typeof obj === "string") {
    result.set(prefix, obj);
    return result;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      for (const [k, v] of flattenStrings(item, `${prefix}[${idx}]`)) {
        result.set(k, v);
      }
    });
    return result;
  }
  if (obj && typeof obj === "object") {
    for (const [key, value] of Object.entries(obj)) {
      const nextPrefix = prefix ? `${prefix}.${key}` : key;
      for (const [k, v] of flattenStrings(value, nextPrefix)) {
        result.set(k, v);
      }
    }
    return result;
  }
  result.set(prefix, null);
  return result;
}

function extractPlaceholders(text: string): string[] {
  return [...text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)]
    .map((m) => m[1] ?? "")
    .sort((a, b) => a.localeCompare(b));
}

describe("i18n locale resolution", () => {
  it("normalizes locale tags and parses Accept-Language quality weights", () => {
    expect(normalizeLocale("es-ES")).toBe("es");
    expect(normalizeLocale("es")).toBe("es");
    expect(normalizeLocale("en-GB")).toBe("en");
    expect(normalizeLocale("fr-FR")).toBeNull();
    expect(normalizeLocale(null)).toBeNull();

    expect(
      resolveLocaleFromAcceptLanguage("fr-FR,fr;q=0.9,es-ES;q=0.8,en;q=0.7")
    ).toBe("es");
    expect(resolveLocaleFromAcceptLanguage("es-ES;q=0.5,en-US;q=0.9")).toBe(
      "en"
    );
    expect(resolveLocaleFromAcceptLanguage("de-DE,fr;q=0.8")).toBe("en");
    expect(resolveLocaleFromAcceptLanguage(null)).toBe("en");

    expect(resolveRequestLocale("es", "en-US")).toBe("es");
    expect(resolveRequestLocale(null, "es-ES,es;q=0.9")).toBe("es");

    expect(toHtmlLang("es")).toBe("es-ES");
    expect(toHtmlLang("en")).toBe("en");
    expect(toOpenGraphLocale("es")).toBe("es_ES");
    expect(toOpenGraphLocale("en")).toBe("en_US");
  });

  it("extracts cookie values and resolves locale from Headers and server helpers", async () => {
    expect(extractCookieValue("foo=1; fm_locale=es; bar=2", "fm_locale")).toBe(
      "es"
    );
    expect(extractCookieValue("fm_locale=%E0%A4%A", "fm_locale")).toBeNull();
    expect(extractCookieValue("foo=1", "fm_locale")).toBeNull();
    expect(extractCookieValue(null, "fm_locale")).toBeNull();

    const headersFromCookie = new Headers({
      cookie: "fm_locale=es",
      "accept-language": "en-US",
    });
    expect(getLocaleFromHeaders(headersFromCookie)).toBe("es");

    const headersFromAccept = new Headers({
      "accept-language": "es-ES,es;q=0.9",
    });
    expect(getLocaleFromHeaders(headersFromAccept)).toBe("es");

    expect(await getServerLocale()).toBe("es");
  });
});

describe("Spanish dictionaries and API messages", () => {
  it("keeps en.json and es.json keys and {placeholders} in exact parity", () => {
    const enMap = flattenStrings(enDictionary);
    const esMap = flattenStrings(esDictionary);

    const missingInEs = [...enMap.keys()].filter((k) => !esMap.has(k));
    const missingInEn = [...esMap.keys()].filter((k) => !enMap.has(k));
    expect(missingInEs).toEqual([]);
    expect(missingInEn).toEqual([]);

    for (const [key, enVal] of enMap) {
      const esVal = esMap.get(key);
      if (typeof enVal === "string" && typeof esVal === "string") {
        expect(
          extractPlaceholders(esVal),
          `placeholder mismatch at ${key}`
        ).toEqual(extractPlaceholders(enVal));
      }
    }
  });

  it("uses consistent es-ES vocabulary and formats templates cleanly", () => {
    const en = getMessages("en");
    const es = getMessages("es");

    expect(en.pantry.headingIdle).toContain("fridge");
    expect(es.pantry.headingIdle).toContain("nevera");
    expect(es.quickStaples).toContain("patatas");
    expect(es.quickStaples).toContain("champiñones");
    expect(es.quickStaples).not.toContain("papas");

    expect(
      formatTemplate(es.recipeCard.matchMissingMany, { percent: 80, count: 2 })
    ).toBe("80% coincidencia · faltan 2");
    expect(en.results.includeHerbsAndSpices).toBeTruthy();
    expect(en.results.includeHerbsAndSpicesHint).toBeTruthy();
    expect(es.results.includeHerbsAndSpices).toBeTruthy();
    expect(es.results.includeHerbsAndSpicesHint).toBeTruthy();
    expect(en.recipeCard.herbOrSpiceChipTitle).toContain("{item}");
    expect(en.recipeCard.herbOrSpiceBadgeTitle).toContain("{item}");
    expect(es.recipeCard.herbOrSpiceChipTitle).toContain("{item}");
    expect(es.recipeCard.herbOrSpiceBadgeTitle).toContain("{item}");

    const enApi = getApiMessages("en");
    const esApi = getApiMessages("es");
    expect(enApi.savedRecipeCapReached(200)).toContain("200");
    expect(esApi.savedRecipeCapReached(200)).toContain("200");
    expect(enApi.packName(true, 10)).toContain("Demo");
    expect(enApi.packName(false, 50)).toContain("50");
    expect(esApi.packName(true, 10)).toContain("10 créditos");
    expect(esApi.packName(false, 50)).toContain("50 créditos");
    expect(enApi.packDescription(true, 10)).toContain("10");
    expect(enApi.packDescription(false, 50)).toContain("50");
    expect(esApi.packDescription(true, 10)).toContain("10 búsquedas");
    expect(esApi.packDescription(false, 50)).toContain("50 búsquedas");
    expect(enApi.authEmails.verifyText("https://x.test")).toContain(
      "https://x.test"
    );
    expect(enApi.authEmails.verifyHtml("https://x.test")).toContain(
      "https://x.test"
    );
    expect(enApi.authEmails.magicText("https://x.test")).toContain(
      "https://x.test"
    );
    expect(enApi.authEmails.magicHtml("https://x.test")).toContain(
      "https://x.test"
    );
    expect(esApi.authEmails.verifyText("https://x.test")).toContain("Verifica");
    expect(esApi.authEmails.verifyHtml("https://x.test")).toContain(
      "FridgeMatch"
    );
    expect(esApi.authEmails.magicText("https://x.test")).toContain(
      "Inicia sesión"
    );
    expect(esApi.authEmails.magicHtml("https://x.test")).toContain(
      "FridgeMatch"
    );
  });

  it("localizes API errors in Spanish while preserving error codes", async () => {
    const zodErr = new ZodError([
      {
        code: "custom",
        path: ["ingredients"],
        message: "Enter at least 1 ingredient from your fridge.",
      },
    ]);
    const zodRes = handleApiError(zodErr, {}, "es");
    const zodBody = await zodRes.json();
    expect(zodRes.status).toBe(400);
    expect(zodBody.error.code).toBe("VALIDATION_ERROR");
    expect(zodBody.error.message).toContain("nevera");

    const payRes = handleApiError(new PaymentRequiredError(), {}, "es");
    const payBody = await payRes.json();
    expect(payRes.status).toBe(402);
    expect(payBody.error.message).toContain("créditos");

    const upRes = handleApiError(new UpstreamServiceError("Tavily"), {}, "es");
    const upBody = await upRes.json();
    expect(upRes.status).toBe(502);
    expect(upBody.error.message).toContain("Tavily");

    const rateRes = handleApiError(
      new RateLimitError(new Date(Date.now() + 60_000), 3, "es"),
      {},
      "es"
    );
    const rateBody = await rateRes.json();
    expect(rateRes.status).toBe(429);
    expect(rateBody.error.message).toContain("búsquedas");

    const unknownRes = handleApiError(new Error("boom"), {}, "es");
    const unknownBody = await unknownRes.json();
    expect(unknownRes.status).toBe(500);
    expect(unknownBody.error.message).toContain("inesperado");
  });
});

describe("Spanish search, Unicode ingredients, JSON-LD, and mock catalog", () => {
  it("accepts Spanish accented ingredients and partitions cache keys by locale", () => {
    const parsed = searchRequestSchema.parse({
      ingredients: ["calabacín", "champiñones", "piñón", "judías verdes"],
      dietaryFilters: ["Vegan"],
      locale: "es",
    });
    expect(parsed.locale).toBe("es");

    const enKey = normalizeSearchInput(["tomates", "ajo"], [], "en").cacheKey;
    const esKey = normalizeSearchInput(["tomates", "ajo"], [], "es").cacheKey;
    expect(enKey).not.toBe(esKey);
  });

  it("formats JSON-LD durations and snippets in Spanish", () => {
    expect(formatIsoDuration("PT1H15M", "es")).toBe("1 h 15 min");
    expect(formatIsoDuration("PT2H", "es")).toBe("2 h");
    expect(formatIsoDuration("PT25M", "es")).toBe("25 min");
    expect(formatIsoDuration("PT0M", "es")).toBeNull();

    const snippet = formatStructuredRecipeSnippet(
      {
        ingredients: ["2 patatas", "1 calabacín"],
        rating: 4.8,
        reviewCount: 95,
        cookTime: "25 min",
      },
      "Fallback",
      "es"
    );
    expect(snippet).toContain("Valoración: 4.8/5 (95 reseñas)");
    expect(snippet).toContain("Tiempo de cocción: 25 min");
    expect(snippet).toContain("Ingredientes:");
  });

  it("extracts Spanish recipe sections and searches the Spanish mock catalog", async () => {
    const spanishPage = [
      "Introducción larga del blog culinario. ".repeat(30),
      "## Ingredientes",
      "- 2 cucharadas de aceite de oliva",
      "- 500 gramos de patatas nuevas",
      "- 3 dientes de ajo",
    ].join("\n");
    const excerpt = extractRecipeExcerpt(spanishPage, "Resumen breve");
    expect(excerpt).toContain("patatas nuevas");
    expect(excerpt).toContain("dientes de ajo");

    const catalogRes = await searchWebRecipes(
      ["garbanzos", "espinacas", "tomates"],
      ["Vegan"],
      "es"
    );
    expect(catalogRes.provider).toBe("mock");
    expect(catalogRes.results[0]?.title).toMatch(/garbanzos/i);

    const fallbackRes = await searchWebRecipes(
      ["chirimoya", "caqui"],
      [],
      "es"
    );
    expect(fallbackRes.results[0]?.title).toContain("Salteado rápido");
    expect(fallbackRes.results[1]?.title).toContain("Bandeja al horno");

    const extracted = await extractAndRankRecipes(
      ["garbanzos", "espinacas"],
      [],
      catalogRes.results,
      "es"
    );
    expect(extracted.recipes[0]?.cookTime).toMatch(/min$/);
  });
});
