import { describe, expect, it } from "vitest";
import {
  DIETARY_FILTERS,
  extractedRecipesSchema,
  saveRecipeSchema,
  searchRequestSchema,
} from "@/lib/types";

describe("searchRequestSchema", () => {
  it("accepts valid ingredients and defaults dietaryFilters to []", () => {
    const parsed = searchRequestSchema.parse({
      ingredients: ["spinach", "chicken breast", "olive oil"],
    });

    expect(parsed.ingredients).toEqual([
      "spinach",
      "chicken breast",
      "olive oil",
    ]);
    expect(parsed.dietaryFilters).toEqual([]);
  });

  it("rejects empty ingredient lists or >15 ingredients", () => {
    expect(searchRequestSchema.safeParse({ ingredients: [] }).success).toBe(
      false
    );
    const sixteen = Array.from({ length: 16 }, (_, i) => `item${i}`);
    expect(
      searchRequestSchema.safeParse({ ingredients: sixteen }).success
    ).toBe(false);
  });

  it("rejects ingredients with disallowed characters or >40 chars", () => {
    expect(
      searchRequestSchema.safeParse({ ingredients: ["spinach; DROP TABLE"] })
        .success
    ).toBe(false);
    expect(
      searchRequestSchema.safeParse({ ingredients: ["a".repeat(41)] }).success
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
  it("validates a complete recipe payload and defaults arrays", () => {
    const parsed = saveRecipeSchema.parse({
      recipeUrl: "https://example.com/pasta",
      title: "  Garlic Pasta ",
      sourceDomain: " example.com ",
    });

    expect(parsed.title).toBe("Garlic Pasta");
    expect(parsed.sourceDomain).toBe("example.com");
    expect(parsed.matchedIngredients).toEqual([]);
    expect(parsed.missingIngredients).toEqual([]);
  });

  it("rejects invalid recipe URLs or out-of-range ratings", () => {
    expect(
      saveRecipeSchema.safeParse({
        recipeUrl: "not-a-url",
        title: "Test",
        sourceDomain: "example.com",
      }).success
    ).toBe(false);

    expect(
      saveRecipeSchema.safeParse({
        recipeUrl: "https://example.com/r",
        title: "Test",
        sourceDomain: "example.com",
        rating: 5.5,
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
