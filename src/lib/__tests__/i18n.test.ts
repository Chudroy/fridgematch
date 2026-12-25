import { describe, expect, it, vi } from "vitest";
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

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (name === "fm_locale" ? { value: "es" } : undefined),
  })),
  headers: vi.fn(
    async () => new Headers({ "accept-language": "en-US,en;q=0.9" })
  ),
}));

import { cookies, headers } from "next/headers";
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
    expect(resolveLocaleFromAcceptLanguage("es-ES;q=abc,en-US;q=0.5")).toBe(
      "es"
    );
    expect(resolveLocaleFromAcceptLanguage("es-ES;q=2.0,en-US;q=0.5")).toBe(
      "es"
    );
    expect(resolveLocaleFromAcceptLanguage(null)).toBe("en");

    expect(resolveRequestLocale("es", "en-US")).toBe("es");
    expect(resolveRequestLocale(null, "es-ES,es;q=0.9")).toBe("es");

    expect(toHtmlLang("es")).toBe("es-ES");
    expect(toHtmlLang("en")).toBe("en");
    expect(toOpenGraphLocale("es")).toBe("es_ES");
    expect(toOpenGraphLocale("en")).toBe("en_US");
  });

  it("extracts cookie values and resolves locale from Headers and server helpers (with Accept-Language fallback)", async () => {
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

    // Cookie takes precedence over Accept-Language
    expect(await getServerLocale()).toBe("es");

    // Missing cookie falls back to Accept-Language header
    vi.mocked(cookies).mockResolvedValueOnce({
      get: () => undefined,
    } as never);
    vi.mocked(headers).mockResolvedValueOnce(
      new Headers({ "accept-language": "es-ES,es;q=0.9" })
    );
    expect(await getServerLocale()).toBe("es");

    vi.mocked(cookies).mockResolvedValueOnce({
      get: () => undefined,
    } as never);
    vi.mocked(headers).mockResolvedValueOnce(
      new Headers({ "accept-language": "fr-FR,fr;q=0.9" })
    );
    expect(await getServerLocale()).toBe("en");
  });
});

describe("Spanish dictionaries and API messages", () => {
  it("keeps en.json and es.json keys, {placeholders}, and non-empty strings in exact parity", () => {
    const enMap = flattenStrings(enDictionary);
    const esMap = flattenStrings(esDictionary);

    const missingInEs = [...enMap.keys()].filter((k) => !esMap.has(k));
    const missingInEn = [...esMap.keys()].filter((k) => !enMap.has(k));
    expect(missingInEs).toEqual([]);
    expect(missingInEn).toEqual([]);

    for (const [key, enVal] of enMap) {
      const esVal = esMap.get(key);
      if (typeof enVal === "string") {
        expect(enVal.trim().length, `empty en key: ${key}`).toBeGreaterThan(0);
      }
      if (typeof esVal === "string") {
        expect(esVal.trim().length, `empty es key: ${key}`).toBeGreaterThan(0);
      }
      if (typeof enVal === "string" && typeof esVal === "string") {
        expect(
          extractPlaceholders(esVal),
          `placeholder mismatch at ${key}`
        ).toEqual(extractPlaceholders(enVal));
      }
    }
  });

  it("uses consistent es-ES vocabulary and formats templates cleanly (including repeated & unknown placeholders)", () => {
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
    expect(formatTemplate("{x} and {x}, plus {y}", { x: "garlic" })).toBe(
      "garlic and garlic, plus {y}"
    );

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
    expect(esApi.authEmails.verifyText("https://x.test")).toContain(
      "https://x.test"
    );
    expect(esApi.authEmails.verifyHtml("https://x.test")).toContain(
      "FridgeMatch"
    );
    expect(esApi.authEmails.verifyHtml("https://x.test")).toContain(
      "https://x.test"
    );
    expect(esApi.authEmails.magicText("https://x.test")).toContain(
      "Inicia sesión"
    );
    expect(esApi.authEmails.magicText("https://x.test")).toContain(
      "https://x.test"
    );
    expect(esApi.authEmails.magicHtml("https://x.test")).toContain(
      "FridgeMatch"
    );
    expect(esApi.authEmails.magicHtml("https://x.test")).toContain(
      "https://x.test"
    );
  });
});
