import { describe, expect, it, vi, afterEach } from "vitest";
import type { RecipeResult } from "@/lib/types";
import type { WebSearchSnippet } from "@/lib/search/web-search";
import { UpstreamServiceError } from "@/lib/errors";

vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: {
    object: vi.fn((opts: unknown) => opts),
  },
}));

import { generateText } from "ai";
import { serviceModes } from "@/env";
import {
  extractAndRankRecipes,
  rankRecipes,
} from "@/lib/search/extract-recipes";

afterEach(() => {
  vi.clearAllMocks();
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
});

describe("extractAndRankRecipes", () => {
  it("returns empty array when given no snippets", async () => {
    const output = await extractAndRankRecipes(["eggs"], [], []);
    expect(output.recipes).toEqual([]);
  });

  it("extracts and ranks snippets deterministically in mock mode, splitting herbs and spices", async () => {
    const snippets: WebSearchSnippet[] = [
      {
        title: "No Overlap Fallback",
        url: "https://example.com/fallback",
        sourceDomain: "example.com",
        snippet: "A fallback snippet without mockMeta",
        mockMeta: {
          ingredients: ["tofu", "miso", "cumin", "rosemary"],
          dietaryTags: ["Vegan"],
          rating: 4.5,
          reviewCount: 20,
          cookTime: "15 mins",
        },
      },
      {
        title: "Exact Match Skillet",
        url: "https://example.com/exact",
        sourceDomain: "example.com",
        snippet: "Uses spinach and chickpeas",
        mockMeta: {
          ingredients: ["spinach", "chickpeas", "paprika"],
          dietaryTags: ["Vegan"],
          rating: 4.9,
          reviewCount: 100,
          cookTime: "20 mins",
        },
      },
    ];

    const output = await extractAndRankRecipes(
      ["spinach", "chickpeas", "rosemary"],
      ["Vegan"],
      snippets
    );

    expect(output.aiProvider).toBe("mock");
    expect(output.recipes[0]?.title).toBe("Exact Match Skillet");
    expect(output.recipes[0]?.missingIngredients).toEqual([]);
    expect(output.recipes[0]?.missingHerbsAndSpices).toEqual(["paprika"]);
    expect(output.recipes[1]?.matchedIngredients).toEqual(["rosemary"]);
    expect(output.recipes[1]?.missingIngredients).toEqual(["tofu", "miso"]);
    expect(output.recipes[1]?.missingHerbsAndSpices).toEqual(["cumin"]);
  });

  it("filters hallucinated URLs in OpenAI mode and throws UpstreamServiceError on failure", async () => {
    const originalMode = serviceModes.ai;
    (serviceModes as { ai: "openai" | "mock" }).ai = "openai";

    const snippets: WebSearchSnippet[] = [
      {
        title: "Real Recipe",
        url: "https://www.seriouseats.com/real-recipe",
        sourceDomain: "seriouseats.com",
        snippet: "Real recipe snippet",
      },
    ];

    try {
      vi.mocked(generateText).mockResolvedValueOnce({
        output: {
          recipes: [
            {
              title: "Real Recipe",
              url: "https://www.seriouseats.com/real-recipe",
              sourceDomain: "wrong-domain.com",
              rating: 4.8,
              reviewCount: null,
              cookTime: "20 mins",
              matchedIngredients: ["eggs"],
              missingIngredients: [],
              missingHerbsAndSpices: [],
              summary: null,
            },
            {
              title: "Hallucinated Recipe",
              url: "https://invented.example.com/fake",
              sourceDomain: "invented.example.com",
              rating: 5.0,
              reviewCount: null,
              cookTime: "10 mins",
              matchedIngredients: ["eggs"],
              missingIngredients: [],
              missingHerbsAndSpices: [],
              summary: null,
            },
          ],
        },
      } as unknown as Awaited<ReturnType<typeof generateText>>);

      const result = await extractAndRankRecipes(["eggs"], ["Keto"], snippets);
      expect(result.aiProvider).toBe("openai");
      expect(result.recipes).toHaveLength(1);
      expect(result.recipes[0]?.url).toBe(
        "https://www.seriouseats.com/real-recipe"
      );
      expect(result.recipes[0]?.sourceDomain).toBe("seriouseats.com");

      vi.mocked(generateText).mockRejectedValueOnce(new Error("API timeout"));
      await expect(
        extractAndRankRecipes(["eggs"], [], snippets)
      ).rejects.toBeInstanceOf(UpstreamServiceError);
    } finally {
      (serviceModes as { ai: "openai" | "mock" }).ai = originalMode;
    }
  });

  it("prefers verified JSON-LD structuredMeta rating, reviewCount, and cookTime over null LLM fields", async () => {
    const originalMode = serviceModes.ai;
    (serviceModes as { ai: "openai" | "mock" }).ai = "openai";

    const snippets: WebSearchSnippet[] = [
      {
        title: "Greek Braised Potatoes",
        url: "https://smittenkitchen.com/braised-potatoes",
        sourceDomain: "smittenkitchen.com",
        snippet: "Rating: 4.9/5 (210 reviews)\nCook Time: 55 mins",
        structuredMeta: {
          ingredients: ["olive oil", "new potatoes", "black olives"],
          rating: 4.9,
          reviewCount: 210,
          cookTime: "55 mins",
        },
      },
    ];

    try {
      vi.mocked(generateText).mockResolvedValueOnce({
        output: {
          recipes: [
            {
              title: "Greek Braised Potatoes",
              url: "https://smittenkitchen.com/braised-potatoes",
              sourceDomain: "smittenkitchen.com",
              rating: null,
              reviewCount: null,
              cookTime: null,
              matchedIngredients: ["olive oil", "potatoes"],
              missingIngredients: ["black olives"],
              missingHerbsAndSpices: [
                "oregano",
                "Oregano",
                "black olives",
                "potatoes",
              ],
              summary: "Braised new potatoes with olives.",
            },
          ],
        },
      } as unknown as Awaited<ReturnType<typeof generateText>>);

      const result = await extractAndRankRecipes(
        ["olive oil", "potatoes"],
        [],
        snippets
      );
      expect(result.recipes).toHaveLength(1);
      expect(result.recipes[0]?.rating).toBe(4.9);
      expect(result.recipes[0]?.reviewCount).toBe(210);
      expect(result.recipes[0]?.cookTime).toBe("55 mins");
      expect(result.recipes[0]?.missingHerbsAndSpices).toEqual(["oregano"]);
    } finally {
      (serviceModes as { ai: "openai" | "mock" }).ai = originalMode;
    }
  });

  it("reconciles unentered staples mistakenly placed in matchedIngredients by the LLM", async () => {
    const originalMode = serviceModes.ai;
    (serviceModes as { ai: "openai" | "mock" }).ai = "openai";

    const snippets: WebSearchSnippet[] = [
      {
        title: "Salteado de garbanzos con espinacas y tomate",
        url: "https://www.directoalpaladar.com/garbanzos-espinacas-tomate",
        sourceDomain: "directoalpaladar.com",
        snippet: "Garbanzos, espinacas, tomate, aceite de oliva y comino.",
      },
    ];

    try {
      vi.mocked(generateText).mockResolvedValueOnce({
        output: {
          recipes: [
            {
              title: "Salteado de garbanzos con espinacas y tomate",
              url: "https://www.directoalpaladar.com/garbanzos-espinacas-tomate",
              sourceDomain: "directoalpaladar.com",
              rating: 4.8,
              reviewCount: 40,
              cookTime: "20 min",
              matchedIngredients: [
                "garbanzos",
                "espinacas",
                "tomate",
                "aceite de oliva",
                "comino",
              ],
              missingIngredients: ["ajo"],
              missingHerbsAndSpices: ["pimentón"],
              summary: "Salteado rápido.",
            },
          ],
        },
      } as unknown as Awaited<ReturnType<typeof generateText>>);

      const result = await extractAndRankRecipes(
        ["espinacas", "garbanzos", "tomates"],
        [],
        snippets,
        "es"
      );
      expect(result.recipes).toHaveLength(1);
      expect(result.recipes[0]?.matchedIngredients).toEqual([
        "garbanzos",
        "espinacas",
        "tomate",
      ]);
      expect(result.recipes[0]?.missingIngredients).toEqual([
        "ajo",
        "aceite de oliva",
      ]);
      expect(result.recipes[0]?.missingHerbsAndSpices).toEqual([
        "pimentón",
        "comino",
      ]);
    } finally {
      (serviceModes as { ai: "openai" | "mock" }).ai = originalMode;
    }
  });
});
