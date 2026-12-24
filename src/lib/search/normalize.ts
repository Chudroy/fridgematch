import crypto from "crypto";
import type { Locale } from "@/lib/i18n/locale";
import type { DietaryFilter } from "@/lib/types";

export interface NormalizedQuery {
  ingredients: string[];
  dietaryFilters: DietaryFilter[];
  locale: Locale;
  cacheKey: string;
}

/**
 * Normalizes fridge ingredients, dietary filters, and search locale into a
 * deterministic, order-independent SHA-256 cache key.
 */
export function normalizeSearchInput(
  rawIngredients: string[],
  rawDietaryFilters: DietaryFilter[] = [],
  locale: Locale = "en"
): NormalizedQuery {
  const ingredientSet = new Set<string>();

  for (const item of rawIngredients) {
    const cleaned = item.trim().toLowerCase().replace(/\s+/g, " ");
    if (cleaned.length > 0) {
      ingredientSet.add(cleaned);
    }
  }

  const ingredients = Array.from(ingredientSet).sort((a, b) =>
    a.localeCompare(b, locale)
  );

  const dietaryFilters = Array.from(new Set(rawDietaryFilters)).sort((a, b) =>
    a.localeCompare(b, "en")
  ) as DietaryFilter[];

  const payload = JSON.stringify({
    v: 6,
    locale,
    ingredients,
    dietaryFilters,
  });

  const cacheKey = crypto.createHash("sha256").update(payload).digest("hex");

  return {
    ingredients,
    dietaryFilters,
    locale,
    cacheKey,
  };
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}
