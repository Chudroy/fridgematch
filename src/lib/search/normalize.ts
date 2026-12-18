import crypto from "crypto";
import type { DietaryFilter } from "@/lib/types";

export interface NormalizedQuery {
  ingredients: string[];
  dietaryFilters: DietaryFilter[];
  cacheKey: string;
}

/**
 * Normalizes fridge ingredients and dietary filters into a deterministic,
 * order-independent SHA-256 cache key.
 *
 * Rules:
 * - Lowercase & trim each ingredient
 * - Collapse consecutive internal whitespace to a single space
 * - Deduplicate & sort alphabetically
 * - Deduplicate & sort dietary filters alphabetically
 */
export function normalizeSearchInput(
  rawIngredients: string[],
  rawDietaryFilters: DietaryFilter[] = []
): NormalizedQuery {
  const ingredientSet = new Set<string>();

  for (const item of rawIngredients) {
    const cleaned = item.trim().toLowerCase().replace(/\s+/g, " ");
    if (cleaned.length > 0) {
      ingredientSet.add(cleaned);
    }
  }

  const ingredients = Array.from(ingredientSet).sort((a, b) =>
    a.localeCompare(b, "en")
  );

  const dietaryFilters = Array.from(new Set(rawDietaryFilters)).sort((a, b) =>
    a.localeCompare(b, "en")
  ) as DietaryFilter[];

  const payload = JSON.stringify({
    v: 1,
    ingredients,
    dietaryFilters,
  });

  const cacheKey = crypto.createHash("sha256").update(payload).digest("hex");

  return {
    ingredients,
    dietaryFilters,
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
