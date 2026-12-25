import { describe, expect, it } from "vitest";
import {
  DIETARY_FILTERS,
  extractedRecipesSchema,
  isSafeHttpUrl,
  saveRecipeSchema,
  searchRequestSchema,
} from "@/lib/types";

describe("isSafeHttpUrl", () => {
  it("accepts only http and https URLs", () => {
    expect(isSafeHttpUrl("https://example.com/recipe")).toBe(true);
    expect(isSafeHttpUrl("http://example.com/recipe")).toBe(true);

    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(
      false
    );
    expect(isSafeHttpUrl("ftp://example.com/file")).toBe(false);
    expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeHttpUrl("not-a-url")).toBe(false);
  });
});

describe("searchRequestSchema", () => {
  it("accepts valid ingredients, Spanish accented ingredients, exact boundaries, and defaults dietaryFilters to []", () => {
    const parsed = searchRequestSchema.parse({
      ingredients: ["spinach", "chicken breast", "olive oil"],
    });
    expect(parsed.ingredients).toEqual([
      "spinach",
      "chicken breast",
      "olive oil",
    ]);
    expect(parsed.dietaryFilters).toEqual([]);

    const spanish = searchRequestSchema.parse({
      ingredients: ["calabacín", "champiñones", "piñón", "judías verdes"],
      dietaryFilters: ["Vegan"],
      locale: "es",
    });
    expect(spanish.locale).toBe("es");

    const fifteen = Array.from({ length: 15 }, (_, i) => `item${i}`);
    expect(
      searchRequestSchema.safeParse({
        ingredients: fifteen,
      }).success
    ).toBe(true);
    expect(
      searchRequestSchema.safeParse({
        ingredients: ["a".repeat(40)],
      }).success
    ).toBe(true);
  });

  it("rejects empty, whitespace-only, or >15 ingredient lists", () => {
    expect(searchRequestSchema.safeParse({ ingredients: [] }).success).toBe(
      false
    );
    expect(
      searchRequestSchema.safeParse({ ingredients: ["   "] }).success
    ).toBe(false);
    const sixteen = Array.from({ length: 16 }, (_, i) => `item${i}`);
    expect(
      searchRequestSchema.safeParse({ ingredients: sixteen }).success
    ).toBe(false);
  });

  it("rejects ingredients with disallowed characters, >40 chars, or invalid locale", () => {
    expect(
      searchRequestSchema.safeParse({ ingredients: ["spinach; DROP TABLE"] })
        .success
    ).toBe(false);
    expect(
      searchRequestSchema.safeParse({ ingredients: ["a".repeat(41)] }).success
    ).toBe(false);
    expect(
      searchRequestSchema.safeParse({ ingredients: ["eggs"], locale: "fr" })
        .success
    ).toBe(false);
  });

  it("rejects unknown dietary filters or more than 5 filters", () => {
    expect(
      searchRequestSchema.safeParse({
        ingredients: ["eggs"],
        dietaryFilters: ["Paleo"],
      }).success
    ).toBe(false);

    expect(
      searchRequestSchema.safeParse({
        ingredients: ["eggs"],
        dietaryFilters: DIETARY_FILTERS.slice(0, 6),
      }).success
    ).toBe(false);
  });
});

describe("saveRecipeSchema", () => {
  it("validates a complete recipe payload, accepts boundary ratings 0 and 5, and defaults arrays", () => {
    const parsed = saveRecipeSchema.parse({
      recipeUrl: "https://example.com/pasta",
      title: "  Garlic Pasta ",
      sourceDomain: " example.com ",
    });

    expect(parsed.title).toBe("Garlic Pasta");
    expect(parsed.sourceDomain).toBe("example.com");
    expect(parsed.matchedIngredients).toEqual([]);
    expect(parsed.missingIngredients).toEqual([]);

    expect(
      saveRecipeSchema.safeParse({
        recipeUrl: "https://example.com/r",
        title: "Zero",
        sourceDomain: "example.com",
        rating: 0,
      }).success
    ).toBe(true);
    expect(
      saveRecipeSchema.safeParse({
        recipeUrl: "https://example.com/r",
        title: "Five",
        sourceDomain: "example.com",
        rating: 5,
      }).success
    ).toBe(true);
  });

  it("rejects invalid/unsafe URLs, out-of-range ratings, and >30 matched ingredients", () => {
    for (const badUrl of [
      "not-a-url",
      "javascript:alert(1)",
      "ftp://example.com/recipe",
    ]) {
      expect(
        saveRecipeSchema.safeParse({
          recipeUrl: badUrl,
          title: "Test",
          sourceDomain: "example.com",
        }).success,
        `expected ${badUrl} rejected`
      ).toBe(false);
    }

    expect(
      saveRecipeSchema.safeParse({
        recipeUrl: "https://example.com/r",
        title: "Test",
        sourceDomain: "example.com",
        rating: 5.5,
      }).success
    ).toBe(false);
    expect(
      saveRecipeSchema.safeParse({
        recipeUrl: "https://example.com/r",
        title: "Test",
        sourceDomain: "example.com",
        rating: -0.1,
      }).success
    ).toBe(false);
    expect(
      saveRecipeSchema.safeParse({
        recipeUrl: "https://example.com/r",
        title: "Test",
        sourceDomain: "example.com",
        matchedIngredients: Array.from({ length: 31 }, (_, i) => `ing${i}`),
      }).success
    ).toBe(false);
  });
});

describe("extractedRecipesSchema", () => {
  it("requires at least one matched ingredient per recipe", () => {
    const result = extractedRecipesSchema.safeParse({
      recipes: [
        {
          title: "Soup",
          url: "https://example.com/soup",
          sourceDomain: "example.com",
          rating: 4.5,
          cookTime: "20 mins",
          matchedIngredients: [],
          missingIngredients: ["broth"],
        },
      ],
    });
    expect(result.success).toBe(false);
  });
});
