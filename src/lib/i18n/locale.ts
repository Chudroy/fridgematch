export const SUPPORTED_LOCALES = ["en", "es"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE_NAME = "fm_locale";

export function normalizeLocale(raw: string | null | undefined): Locale | null {
  if (!raw) {
    return null;
  }
  const primary = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (primary === "es") {
    return "es";
  }
  if (primary === "en") {
    return "en";
  }
  return null;
}

function parseAcceptLanguageEntry(entry: string): {
  locale: Locale | null;
  weight: number;
} {
  const [rawTag, ...params] = entry.split(";").map((part) => part.trim());
  const locale = normalizeLocale(rawTag);
  let weight = 1;

  for (const param of params) {
    if (param.toLowerCase().startsWith("q=")) {
      const parsed = Number.parseFloat(param.slice(2));
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
        weight = parsed;
      }
    }
  }

  return { locale, weight };
}

export function resolveLocaleFromAcceptLanguage(
  headerValue: string | null | undefined
): Locale {
  if (!headerValue) {
    return DEFAULT_LOCALE;
  }

  let bestLocale: Locale | null = null;
  let bestWeight = -1;

  for (const rawEntry of headerValue.split(",")) {
    const { locale, weight } = parseAcceptLanguageEntry(rawEntry);
    if (locale && weight > bestWeight) {
      bestLocale = locale;
      bestWeight = weight;
    }
  }

  return bestLocale ?? DEFAULT_LOCALE;
}

export function resolveRequestLocale(
  cookieValue?: string | null,
  acceptLanguage?: string | null
): Locale {
  return (
    normalizeLocale(cookieValue) ??
    resolveLocaleFromAcceptLanguage(acceptLanguage)
  );
}

export function extractCookieValue(
  cookieHeader: string | null | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader) {
    return null;
  }
  const prefix = `${cookieName}=`;
  for (const chunk of cookieHeader.split(";")) {
    const trimmed = chunk.trim();
    if (trimmed.startsWith(prefix)) {
      const rawValue = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function getLocaleFromHeaders(headers: Headers): Locale {
  const cookieLocale = extractCookieValue(
    headers.get("cookie"),
    LOCALE_COOKIE_NAME
  );
  return resolveRequestLocale(cookieLocale, headers.get("accept-language"));
}

export function toHtmlLang(locale: Locale): string {
  return locale === "es" ? "es-ES" : "en";
}

export function toOpenGraphLocale(locale: Locale): string {
  return locale === "es" ? "es_ES" : "en_US";
}
