import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceModes } from "@/env";
import { UpstreamServiceError } from "@/lib/errors";
import { searchWebRecipes } from "@/lib/search/web-search";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("searchWebRecipes (mock catalog)", () => {
  it("ranks matching catalog recipes and applies dietary filters", async () => {
    const result = await searchWebRecipes(
      ["chickpeas", "spinach", "tomatoes"],
      ["Vegan"]
    );

    expect(result.provider).toBe("mock");
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results.length).toBeLessThanOrEqual(8);
    for (const snippet of result.results) {
      expect(snippet.mockMeta?.dietaryTags).toContain("Vegan");
    }
  });

  it("synthesizes realistic fallback snippets for uncommon ingredients", async () => {
    const result = await searchWebRecipes(["dragonfruit", "kohlrabi"], []);

    expect(result.provider).toBe("mock");
    expect(result.results[0].title).toContain("Dragonfruit");
    expect(result.results[0].title).toContain("Kohlrabi");
    expect(result.results[1].title).toContain("Sheet-Pan Roasted");
  });
});

describe("searchWebRecipes (live providers)", () => {
  it("parses Tavily responses and throws UpstreamServiceError on HTTP errors", async () => {
    const originalMode = serviceModes.search;
    (serviceModes as { search: "tavily" | "serper" | "brave" | "mock" }).search =
      "tavily";

    try {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                title: "Garlic Spinach",
                url: "https://www.example.com/spinach",
                content: "Sauté spinach with garlic.",
              },
              { title: "Incomplete Entry" },
            ],
          }),
          { status: 200 }
        )
      );

      const ok = await searchWebRecipes(["spinach", "garlic"], ["Vegan"]);
      expect(ok.provider).toBe("tavily");
      expect(ok.results).toEqual([
        {
          title: "Garlic Spinach",
          url: "https://www.example.com/spinach",
          sourceDomain: "example.com",
          snippet: "Sauté spinach with garlic.",
        },
      ]);

      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response("rate limited", { status: 429 }));
      await expect(searchWebRecipes(["spinach"], [])).rejects.toBeInstanceOf(
        UpstreamServiceError
      );
    } finally {
      (serviceModes as { search: typeof originalMode }).search = originalMode;
    }
  });

  it("parses Serper responses including ratings and handles failure", async () => {
    const originalMode = serviceModes.search;
    (serviceModes as { search: "tavily" | "serper" | "brave" | "mock" }).search =
      "serper";

    try {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            organic: [
              {
                title: "Tomato Soup",
                link: "https://www.cooking.org/soup",
                snippet: "Creamy tomato soup",
                rating: 4.8,
                ratingCount: 120,
              },
            ],
          }),
          { status: 200 }
        )
      );

      const ok = await searchWebRecipes(["tomatoes"], []);
      expect(ok.provider).toBe("serper");
      expect(ok.results[0].sourceDomain).toBe("cooking.org");
      expect(ok.results[0].snippet).toContain("Rating: 4.8/5 (120 reviews)");

      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response("error", { status: 500 }));
      await expect(searchWebRecipes(["tomatoes"], [])).rejects.toBeInstanceOf(
        UpstreamServiceError
      );
    } finally {
      (serviceModes as { search: typeof originalMode }).search = originalMode;
    }
  });

  it("parses Brave responses and handles failure", async () => {
    const originalMode = serviceModes.search;
    (serviceModes as { search: "tavily" | "serper" | "brave" | "mock" }).search =
      "brave";

    try {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            web: {
              results: [
                {
                  title: "Egg Scramble",
                  url: "https://recipes.test/eggs",
                  description: "Quick 5-minute eggs",
                },
              ],
            },
          }),
          { status: 200 }
        )
      );

      const ok = await searchWebRecipes(["eggs"], []);
      expect(ok.provider).toBe("brave");
      expect(ok.results[0]).toEqual({
        title: "Egg Scramble",
        url: "https://recipes.test/eggs",
        sourceDomain: "recipes.test",
        snippet: "Quick 5-minute eggs",
      });

      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response("error", { status: 503 }));
      await expect(searchWebRecipes(["eggs"], [])).rejects.toBeInstanceOf(
        UpstreamServiceError
      );
    } finally {
      (serviceModes as { search: typeof originalMode }).search = originalMode;
    }
  });
});
