import { describe, expect, it } from "vitest";
import type { RecipeResult } from "@/lib/types";
import {
  computeRecipeMatch,
  isHerbOrSpice,
  partitionMissingIngredients,
  rankRecipes,
} from "@/lib/recipe-scoring";

describe("isHerbOrSpice", () => {
  it("matches English and Spanish culinary herbs and spices including modifiers and messy casing/whitespace", () => {
    const positives = [
      "oregano",
      "dried oregano",
      "  DRIED   OREGANO  ",
      "smoked paprika",
      "ground cumin",
      "fresh cilantro",
      "bay leaf",
      "bay leaves",
      "garlic powder",
      "onion powder",
      "red pepper flakes",
      "garam masala",
      "italian seasoning",
      "flat-leaf parsley",
      "black peppercorns",
      "orégano",
      "tomillo",
      "romero fresco",
      "pimentón",
      "PIMENTÓN DE LA VERA",
      "comino molido",
      "hoja de laurel",
      "hojas de laurel",
      "clavo de olor",
      "nuez moscada",
      "hierbas provenzales",
      "ajo en polvo",
      "jengibre en polvo",
    ];

    for (const item of positives) {
      expect(isHerbOrSpice(item), `expected "${item}" to be herb/spice`).toBe(
        true
      );
    }
  });

  it("excludes non-herb/spice ingredients, aromatics, condiments, and blanks", () => {
    const negatives = [
      "",
      "   ",
      "garlic",
      "garlic cloves",
      "ajo",
      "ginger",
      "fresh ginger",
      "jengibre",
      "onion",
      "cebolla",
      "olive oil",
      "aceite de oliva",
      "lemon",
      "limón",
      "soy sauce",
      "salsa de soja",
      "vinegar",
      "vinagre",
      "mustard",
      "mostaza",
      "broth",
      "caldo",
      "pimiento",
      "pimiento verde",
      "bell pepper",
      "sausage",
    ];

    for (const item of negatives) {
      expect(
        isHerbOrSpice(item),
        `expected "${item}" NOT to be herb/spice`
      ).toBe(false);
    }
  });
});

describe("partitionMissingIngredients", () => {
  it("splits core missing ingredients from missing herbs and spices", () => {
    const partitioned = partitionMissingIngredients([
      "onion",
      "cumin",
      "bell pepper",
      "smoked paprika",
      "laurel",
    ]);

    expect(partitioned).toEqual({
      missingIngredients: ["onion", "bell pepper"],
      missingHerbsAndSpices: ["cumin", "smoked paprika", "laurel"],
    });
  });
});

describe("computeRecipeMatch", () => {
  const recipe: Pick<
    RecipeResult,
    "matchedIngredients" | "missingIngredients" | "missingHerbsAndSpices"
  > = {
    matchedIngredients: ["chicken", "potatoes", "garlic"],
    missingIngredients: ["lemon"],
    missingHerbsAndSpices: ["rosemary", "thyme"],
  };

  it("excludes missing herbs and spices by default", () => {
    expect(computeRecipeMatch(recipe)).toEqual({
      matchedCount: 3,
      countedMissingCount: 1,
      herbsAndSpicesCount: 2,
      matchPercent: 75,
      matchRatio: 0.75,
    });
  });

  it("includes missing herbs and spices when toggled on", () => {
    expect(computeRecipeMatch(recipe, true)).toEqual({
      matchedCount: 3,
      countedMissingCount: 3,
      herbsAndSpicesCount: 2,
      matchPercent: 50,
      matchRatio: 0.5,
    });
  });

  it("handles legacy undefined herbs and zero total ingredients safely", () => {
    expect(
      computeRecipeMatch(
        { matchedIngredients: ["eggs"], missingIngredients: [] },
        true
      )
    ).toEqual({
      matchedCount: 1,
      countedMissingCount: 0,
      herbsAndSpicesCount: 0,
      matchPercent: 100,
      matchRatio: 1,
    });

    expect(
      computeRecipeMatch({ matchedIngredients: [], missingIngredients: [] })
    ).toEqual({
      matchedCount: 0,
      countedMissingCount: 0,
      herbsAndSpicesCount: 0,
      matchPercent: 100,
      matchRatio: 1,
    });
  });
});

describe("rankRecipes", () => {
  it("sorts by fewest missing, then highest match ratio, then highest rating without mutating input", () => {
    const input: RecipeResult[] = [
      {
        title: "Zero Missing Low Ratio",
        url: "https://example.com/b",
        sourceDomain: "example.com",
        rating: 4.2,
        cookTime: "15 mins",
        matchedIngredients: ["eggs"],
        missingIngredients: [],
      },
      {
        title: "One Missing Low Ratio",
        url: "https://example.com/c",
        sourceDomain: "example.com",
        rating: 5.0,
        cookTime: "20 mins",
        matchedIngredients: ["eggs"],
        missingIngredients: ["butter"],
      },
      {
        title: "One Missing High Ratio",
        url: "https://example.com/d",
        sourceDomain: "example.com",
        rating: 4.0,
        cookTime: "20 mins",
        matchedIngredients: ["eggs", "spinach", "cheese"],
        missingIngredients: ["butter"],
      },
      {
        title: "Zero Missing Higher Rating",
        url: "https://example.com/a",
        sourceDomain: "example.com",
        rating: 4.9,
        cookTime: "10 mins",
        matchedIngredients: ["eggs"],
        missingIngredients: [],
      },
      {
        title: "Zero Missing Null Rating",
        url: "https://example.com/e",
        sourceDomain: "example.com",
        rating: null,
        cookTime: null,
        matchedIngredients: ["eggs"],
        missingIngredients: [],
      },
    ];

    const originalOrder = input.map((r) => r.title);
    const ranked = rankRecipes(input);

    expect(input.map((r) => r.title)).toEqual(originalOrder);
    expect(ranked.map((r) => r.title)).toEqual([
      "Zero Missing Higher Rating",
      "Zero Missing Low Ratio",
      "Zero Missing Null Rating",
      "One Missing High Ratio",
      "One Missing Low Ratio",
    ]);
  });

  it("excludes herbs from primary ranking by default, breaks ties by fewer herbs, and re-ranks when included", () => {
    const recipes: RecipeResult[] = [
      {
        title: "One Missing Core, Zero Spices",
        url: "https://example.com/one-core",
        sourceDomain: "example.com",
        rating: 4.5,
        cookTime: "20 mins",
        matchedIngredients: ["chicken", "broccoli", "garlic"],
        missingIngredients: ["lemon"],
        missingHerbsAndSpices: [],
      },
      {
        title: "Zero Missing Core, Three Spices",
        url: "https://example.com/three-spices",
        sourceDomain: "example.com",
        rating: 4.9,
        cookTime: "25 mins",
        matchedIngredients: ["chicken", "broccoli", "garlic"],
        missingIngredients: [],
        missingHerbsAndSpices: ["paprika", "rosemary", "thyme"],
      },
      {
        title: "Zero Missing Core, One Spice",
        url: "https://example.com/one-spice",
        sourceDomain: "example.com",
        rating: 4.2,
        cookTime: "20 mins",
        matchedIngredients: ["chicken", "broccoli", "garlic"],
        missingIngredients: [],
        missingHerbsAndSpices: ["paprika"],
      },
    ];

    const defaultRanked = rankRecipes(recipes);
    expect(defaultRanked.map((r) => r.title)).toEqual([
      "Zero Missing Core, One Spice",
      "Zero Missing Core, Three Spices",
      "One Missing Core, Zero Spices",
    ]);

    const includingSpices = rankRecipes(recipes, {
      includeHerbsAndSpices: true,
    });
    expect(includingSpices.map((r) => r.title)).toEqual([
      "One Missing Core, Zero Spices",
      "Zero Missing Core, One Spice",
      "Zero Missing Core, Three Spices",
    ]);
  });
});
