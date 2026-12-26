import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebSearchSnippet } from "@/lib/search/web-search";
import { UpstreamServiceError } from "@/lib/errors";

vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: {
    object: vi.fn((opts: unknown) => opts),
  },
}));

import { generateText } from "ai";
import { extractAndRankRecipes } from "@/lib/search/extract-recipes";
import { searchWebRecipes } from "@/lib/search/web-search";
import { withServiceModes } from "@/app/api/__tests__/test-helpers";

afterEach(() => {
  vi.clearAllMocks();
});

describe("extractAndRankRecipes", () => {
  it("returns empty array when given no snippets", async () => {
    const output = await extractAndRankRecipes(["eggs"], [], []);
    expect(output.recipes).toEqual([]);
  });

  it("extracts and ranks snippets deterministically in mock mode, splitting herbs and spices and handling missing mockMeta", async () => {
    const snippets: WebSearchSnippet[] = [
      {
        title: "Zero Overlap Fallback",
        url: "https://example.com/fallback",
        sourceDomain: "example.com",
        snippet: "A fallback snippet with zero ingredient overlap",
        mockMeta: {
          ingredients: ["tofu", "miso", "cumin"],
          dietaryTags: ["Vegan"],
          rating: 4.5,
          reviewCount: 20,
          cookTime: "15 mins",
        },
      },
      {
        title: "No MockMeta Snippet",
        url: "https://example.com/no-meta",
        sourceDomain: "example.com",
        snippet: "A plain snippet without mockMeta",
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
      ["spinach", "chickpeas"],
      ["Vegan"],
      snippets
    );

    expect(output.aiProvider).toBe("mock");
    expect(output.recipes.map((r) => r.title)).toEqual([
      "No MockMeta Snippet",
      "Exact Match Skillet",
      "Zero Overlap Fallback",
    ]);
    expect(output.recipes[0]).toMatchObject({
      matchedIngredients: ["spinach", "chickpeas"],
      missingIngredients: [],
      missingHerbsAndSpices: [],
      rating: null,
      cookTime: "25 mins",
    });
    expect(output.recipes[1]).toMatchObject({
      matchedIngredients: ["spinach", "chickpeas"],
      missingIngredients: [],
      missingHerbsAndSpices: ["paprika"],
    });
    expect(output.recipes[2]).toMatchObject({
      matchedIngredients: ["spinach"],
      missingIngredients: ["tofu", "miso"],
      missingHerbsAndSpices: ["cumin"],
    });

    const esFallbackSnippet: WebSearchSnippet = {
      title: "Receta sin mockMeta",
      url: "https://example.com/sin-meta",
      sourceDomain: "example.com",
      snippet: "Garbanzos con espinacas",
    };
    const esFallback = await extractAndRankRecipes(
      ["garbanzos", "espinacas"],
      [],
      [esFallbackSnippet],
      "es"
    );
    expect(esFallback.recipes).toHaveLength(1);
    expect(esFallback.recipes[0]?.cookTime).toBe("25 min");

    const esCatalog = await searchWebRecipes(
      ["garbanzos", "espinacas"],
      [],
      "es"
    );
    const esExtracted = await extractAndRankRecipes(
      ["garbanzos", "espinacas"],
      [],
      esCatalog.results,
      "es"
    );
    expect(esExtracted.recipes.length).toBeGreaterThan(0);
    expect(esExtracted.recipes[0]?.cookTime).toMatch(/min$/);
  });

  it("filters hallucinated and non-HTTP(S) URLs in OpenAI mode and throws UpstreamServiceError on failure", async () => {
    const snippets: WebSearchSnippet[] = [
      {
        title: "Real Recipe",
        url: "https://www.seriouseats.com/real-recipe",
        sourceDomain: "seriouseats.com",
        snippet: "Real recipe snippet",
      },
      {
        title: "Unsafe Scheme",
        url: "javascript:alert(1)",
        sourceDomain: "evil.example",
        snippet: "Should never be sent or accepted",
      },
      {
        title: "Data Scheme",
        url: "data:text/html,<script>alert(1)</script>",
        sourceDomain: "evil.example",
        snippet: "Should never be accepted",
      },
    ];

    await withServiceModes({ ai: "openai" }, async () => {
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
            {
              title: "XSS Recipe",
              url: "javascript:alert(1)",
              sourceDomain: "evil.example",
              rating: 5.0,
              reviewCount: null,
              cookTime: "1 min",
              matchedIngredients: ["eggs"],
              missingIngredients: [],
              missingHerbsAndSpices: [],
              summary: null,
            },
            {
              title: "Data Recipe",
              url: "data:text/html,<script>alert(1)</script>",
              sourceDomain: "evil.example",
              rating: 5.0,
              reviewCount: null,
              cookTime: "1 min",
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

      const promptArg = vi.mocked(generateText).mock.calls[0]?.[0];
      expect(promptArg?.prompt).toContain("<untrusted_web_snippets>");
      expect(promptArg?.prompt).not.toContain("javascript:alert(1)");

      vi.mocked(generateText).mockRejectedValueOnce(new Error("API timeout"));
      await expect(
        extractAndRankRecipes(["eggs"], [], snippets)
      ).rejects.toBeInstanceOf(UpstreamServiceError);
    });
  });

  it("prefers verified JSON-LD structuredMeta rating, reviewCount, and cookTime over null LLM fields", async () => {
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

    await withServiceModes({ ai: "openai" }, async () => {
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
    });
  });

  it("reconciles unentered staples, drops zero-match recipes, clamps metrics, caps at 10, and sends Spanish instructions", async () => {
    const snippets: WebSearchSnippet[] = Array.from({ length: 12 }, (_, i) => ({
      title: `Receta ${i}`,
      url: `https://www.directoalpaladar.com/receta-${i}`,
      sourceDomain: "directoalpaladar.com",
      snippet: "Garbanzos, espinacas, tomate, aceite de oliva y comino.",
    }));

    await withServiceModes({ ai: "openai" }, async () => {
      vi.mocked(generateText).mockResolvedValueOnce({
        output: {
          recipes: [
            {
              title: "Salteado de garbanzos",
              url: "https://www.directoalpaladar.com/receta-0",
              sourceDomain: "directoalpaladar.com",
              rating: 7.5,
              reviewCount: -3,
              cookTime: "20 min",
              matchedIngredients: [
                "garbanzos",
                "espinacas",
                "tomate",
                "aceite de oliva",
                "comino",
              ],
              missingIngredients: ["ajo", "Garbanzos"],
              missingHerbsAndSpices: ["pimentón"],
              summary: "Salteado rápido.",
            },
            {
              title: "Solo básicos no indicados",
              url: "https://www.directoalpaladar.com/receta-1",
              sourceDomain: "directoalpaladar.com",
              rating: -1,
              reviewCount: 10,
              cookTime: "10 min",
              matchedIngredients: ["aceite de oliva", "comino"],
              missingIngredients: ["patatas"],
              missingHerbsAndSpices: [],
              summary: "Debe descartarse.",
            },
            ...Array.from({ length: 10 }, (_, idx) => ({
              title: `Extra ${idx + 2}`,
              url: `https://www.directoalpaladar.com/receta-${idx + 2}`,
              sourceDomain: "directoalpaladar.com",
              rating: 4.0,
              reviewCount: 5,
              cookTime: "15 min",
              matchedIngredients: ["garbanzos"],
              missingIngredients: [],
              missingHerbsAndSpices: [],
              summary: null,
            })),
          ],
        },
      } as unknown as Awaited<ReturnType<typeof generateText>>);

      const result = await extractAndRankRecipes(
        ["espinacas", "garbanzos", "tomates"],
        [],
        snippets,
        "es"
      );

      const callArgs = vi.mocked(generateText).mock.calls[0]?.[0];
      expect(callArgs?.instructions).toContain("es-ES");
      expect(callArgs?.prompt).toContain("Target Locale: es-ES");

      // First 10 verified LLM entries are kept, then zero-match receta-1 is dropped -> exactly 9
      expect(result.recipes).toHaveLength(9);
      expect(
        result.recipes.find((r) => r.title === "Solo básicos no indicados")
      ).toBeUndefined();
      expect(result.recipes[0]?.title).toMatch(/^Extra /);
      expect(result.recipes[result.recipes.length - 1]?.title).toBe(
        "Salteado de garbanzos"
      );

      const reconciled = result.recipes.find(
        (r) => r.title === "Salteado de garbanzos"
      );
      expect(reconciled).toMatchObject({
        rating: null,
        reviewCount: null,
        matchedIngredients: ["garbanzos", "espinacas", "tomate"],
        missingIngredients: ["ajo", "aceite de oliva"],
        missingHerbsAndSpices: ["pimentón", "comino"],
      });

      // Blank/whitespace titles are dropped
      vi.mocked(generateText).mockResolvedValueOnce({
        output: {
          recipes: [
            {
              title: "   ",
              url: "https://www.directoalpaladar.com/receta-0",
              sourceDomain: "directoalpaladar.com",
              rating: 4.5,
              reviewCount: 10,
              cookTime: "15 min",
              matchedIngredients: ["garbanzos"],
              missingIngredients: [],
              missingHerbsAndSpices: [],
              summary: null,
            },
          ],
        },
      } as unknown as Awaited<ReturnType<typeof generateText>>);

      const blankTitleResult = await extractAndRankRecipes(
        ["garbanzos"],
        [],
        snippets.slice(0, 1),
        "es"
      );
      expect(blankTitleResult.recipes).toEqual([]);
    });
  });
});
