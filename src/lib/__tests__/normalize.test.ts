import { describe, expect, it } from "vitest";
import { extractDomain, normalizeSearchInput } from "@/lib/search/normalize";

describe("normalizeSearchInput", () => {
  it("lowercases, trims, collapses internal spaces, deduplicates, and sorts", () => {
    const result = normalizeSearchInput(
      ["  Olive   Oil ", "CHICKPEAS", "olive oil", "   ", "Spinach"],
      ["Vegan", "Gluten-Free", "Vegan"]
    );

    expect(result.ingredients).toEqual(["chickpeas", "olive oil", "spinach"]);
    expect(result.dietaryFilters).toEqual(["Gluten-Free", "Vegan"]);
    expect(result.cacheKey).toMatch(/^[a-f0-9]{64}$/);
  });

  it("produces identical cache keys regardless of input order", () => {
    const first = normalizeSearchInput(
      ["tomatoes", "garlic", "basil"],
      ["Dairy-Free", "Vegan"]
    );
    const second = normalizeSearchInput(
      ["BASIL", "  Tomatoes", "garlic  "],
      ["Vegan", "Dairy-Free"]
    );

    expect(first.cacheKey).toBe(second.cacheKey);
  });

  it("produces distinct cache keys when dietary filters, ingredients, or locale differ", () => {
    const base = normalizeSearchInput(["spinach", "eggs"], []);
    const withFilter = normalizeSearchInput(["spinach", "eggs"], ["Keto"]);
    const differentIngredient = normalizeSearchInput(["spinach", "tofu"], []);
    const enKey = normalizeSearchInput(["tomates", "ajo"], [], "en").cacheKey;
    const esKey = normalizeSearchInput(["tomates", "ajo"], [], "es").cacheKey;

    expect(base.cacheKey).not.toBe(withFilter.cacheKey);
    expect(base.cacheKey).not.toBe(differentIngredient.cacheKey);
    expect(enKey).not.toBe(esKey);
  });

  it("handles empty inputs safely", () => {
    const result = normalizeSearchInput(["   ", ""], []);

    expect(result.ingredients).toEqual([]);
    expect(result.dietaryFilters).toEqual([]);
    expect(result.cacheKey).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("extractDomain", () => {
  it("strips leading www., lowercases hostnames, and strips default ports", () => {
    expect(extractDomain("https://www.seriouseats.com/recipe/123")).toBe(
      "seriouseats.com"
    );
    expect(extractDomain("https://WWW.Example.COM:443/r")).toBe("example.com");
  });

  it("preserves non-www subdomains", () => {
    expect(extractDomain("https://cooking.nytimes.com/recipes/1")).toBe(
      "cooking.nytimes.com"
    );
  });

  it("returns 'unknown' for malformed URLs", () => {
    expect(extractDomain("not-a-valid-url")).toBe("unknown");
    expect(extractDomain("")).toBe("unknown");
  });
});
