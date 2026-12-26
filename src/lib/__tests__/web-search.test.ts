import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import { UpstreamServiceError } from "@/lib/errors";
import * as recipeJsonLdModule from "@/lib/search/recipe-jsonld";
import {
  extractRecipeExcerpt,
  searchWebRecipes,
} from "@/lib/search/web-search";
import {
  withEnvOverrides,
  withServiceModes,
} from "@/app/api/__tests__/test-helpers";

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

  it("ranks non-index-0 catalog matches first without prepending synthetic fallback recipes (EN & ES)", async () => {
    const enSalmon = await searchWebRecipes(["salmon", "lemon"], []);
    expect(enSalmon.provider).toBe("mock");
    expect(enSalmon.results[0]?.title).toMatch(/salmon/i);
    expect(enSalmon.results[0]?.title).not.toMatch(/quick 20-minute/i);

    const esSalmon = await searchWebRecipes(["salmón", "limón"], [], "es");
    expect(esSalmon.provider).toBe("mock");
    expect(esSalmon.results[0]?.title).toMatch(/salmón/i);
    expect(esSalmon.results[0]?.title).not.toMatch(/salteado rápido/i);
  });

  it("falls back to full mock catalog when fewer than 3 recipes match strict combined dietary filters", async () => {
    const result = await searchWebRecipes(
      ["spinach", "tofu"],
      ["Vegan", "Keto", "Low-FODMAP", "High-Protein"]
    );
    expect(result.provider).toBe("mock");
    expect(result.results.length).toBeGreaterThanOrEqual(3);
    expect(result.results.length).toBeLessThanOrEqual(8);
  });

  it("synthesizes realistic fallback snippets for uncommon ingredients (EN & ES)", async () => {
    const enResult = await searchWebRecipes(["dragonfruit", "kohlrabi"], []);
    expect(enResult.provider).toBe("mock");
    expect(enResult.results[0]?.title).toContain("Dragonfruit");
    expect(enResult.results[0]?.title).toContain("Kohlrabi");
    expect(enResult.results[1]?.title).toContain("Sheet-Pan Roasted");

    const esCatalog = await searchWebRecipes(
      ["garbanzos", "espinacas", "tomates"],
      ["Vegan"],
      "es"
    );
    expect(esCatalog.provider).toBe("mock");
    expect(esCatalog.results[0]?.title).toMatch(/garbanzos/i);

    const esFallback = await searchWebRecipes(["chirimoya", "caqui"], [], "es");
    expect(esFallback.results[0]?.title).toContain("Salteado rápido");
    expect(esFallback.results[1]?.title).toContain("Bandeja al horno");
  });
});

describe("extractRecipeExcerpt", () => {
  it("locates the actual Ingredients recipe card section in EN and ES instead of returning blog intro prose", () => {
    const longIntro =
      "My grandmother made these potatoes every summer. ".repeat(40);
    const rawPage = [
      longIntro,
      "## Ingredients overview",
      "You only need pantry staples for this cozy dish.",
      "Prep Time: 15 mins | Cook Time: 45 mins | Rating: 4.9/5",
      "## Ingredients",
      "- 1/2 cup olive oil",
      "- 2 pounds new potatoes, quartered",
      "- 3 medium onions, sliced",
      "- 5 cloves garlic, sliced",
      "- 1/2 cup dry white wine",
      "- 1 teaspoon dried oregano",
      "- 2 cups chopped tomatoes",
      "- 1 cup black olives",
      "- 1/2 cup fresh flat-leaf parsley",
    ].join("\n");

    const excerpt = extractRecipeExcerpt(
      rawPage,
      "Short intro blurb mentioning only potatoes and onions."
    );

    expect(excerpt).toContain("Prep Time: 15 mins");
    expect(excerpt).toContain("dry white wine");
    expect(excerpt).toContain("black olives");
    expect(excerpt).toContain("flat-leaf parsley");
    expect(excerpt.length).toBeLessThanOrEqual(2_200);

    const spanishPage = [
      "Introducción larga del blog culinario. ".repeat(30),
      "## Ingredientes",
      "- 2 cucharadas de aceite de oliva",
      "- 500 gramos de patatas nuevas",
      "- 3 dientes de ajo",
    ].join("\n");
    const esExcerpt = extractRecipeExcerpt(spanishPage, "Resumen breve");
    expect(esExcerpt).toContain("patatas nuevas");
    expect(esExcerpt).toContain("dientes de ajo");
  });

  it("falls back safely when raw_content lacks an Ingredients heading or is missing, and truncates long fallbacks", () => {
    expect(extractRecipeExcerpt(null, "Sauté spinach with garlic.")).toBe(
      "Sauté spinach with garlic."
    );
    expect(extractRecipeExcerpt(null, "x".repeat(2_000))).toHaveLength(1_200);
    expect(
      extractRecipeExcerpt(
        "Just a story with no recipe heading.",
        "Fallback snippet text"
      )
    ).toBe("Fallback snippet text");
    expect(extractRecipeExcerpt("a".repeat(2_000), "")).toHaveLength(1_400);
  });
});

describe("searchWebRecipes (live providers)", () => {
  const ENRICHED_MARKER = {
    ingredients: ["enriched ingredient"],
    rating: 4.9,
    reviewCount: 42,
    cookTime: "22 mins",
  };
  let enrichSpy: MockInstance<
    typeof recipeJsonLdModule.enrichSnippetsWithJsonLd
  >;

  beforeEach(() => {
    enrichSpy = vi
      .spyOn(recipeJsonLdModule, "enrichSnippetsWithJsonLd")
      .mockImplementation(async (items) =>
        items.map((item) => ({ ...item, structuredMeta: ENRICHED_MARKER }))
      );
  });

  it("sends the expected Tavily payload, extracts raw_content excerpts, forwards locale to JSON-LD enrichment, and maps HTTP/network/JSON errors", async () => {
    await withServiceModes({ search: "tavily" }, async () => {
      await withEnvOverrides({ TAVILY_API_KEY: undefined }, async () => {
        await expect(searchWebRecipes(["spinach"], [])).rejects.toBeInstanceOf(
          UpstreamServiceError
        );
      });

      await withEnvOverrides(
        { TAVILY_API_KEY: "test-tavily-key" },
        async () => {
          const fetchMock = vi.fn().mockResolvedValueOnce(
            new Response(
              JSON.stringify({
                results: [
                  {
                    title: "Garlic Spinach",
                    url: "https://www.example.com/spinach",
                    content: "Short blurb",
                    raw_content: [
                      "Blog story. ".repeat(30),
                      "## Ingredientes",
                      "- 200 gramos de espinacas",
                      "- 2 dientes de ajo",
                    ].join("\n"),
                  },
                  { title: "Incomplete Entry" },
                ],
              }),
              { status: 200 }
            )
          );
          globalThis.fetch = fetchMock;

          const ok = await searchWebRecipes(
            ["espinacas", "ajo"],
            ["Vegan"],
            "es"
          );
          expect(ok.provider).toBe("tavily");
          expect(ok.results).toHaveLength(1);
          expect(ok.results[0]?.sourceDomain).toBe("example.com");
          expect(ok.results[0]?.snippet).toContain("200 gramos de espinacas");
          expect(ok.results[0]?.structuredMeta).toEqual(ENRICHED_MARKER);
          expect(enrichSpy).toHaveBeenCalledWith(expect.any(Array), "es");

          const [calledUrl, calledInit] = fetchMock.mock.calls[0] ?? [];
          expect(calledUrl).toBe("https://api.tavily.com/search");
          expect(calledInit?.method).toBe("POST");
          const sentBody = JSON.parse(String(calledInit?.body)) as {
            api_key: string;
            query: string;
            include_raw_content: boolean;
            exclude_domains: string[];
          };
          expect(sentBody.api_key).toBe("test-tavily-key");
          expect(sentBody.include_raw_content).toBe(true);
          expect(sentBody.exclude_domains).toContain("pinterest.com");
          expect(sentBody.query).toContain("receta");
          expect(sentBody.query).toContain("espinacas, ajo");

          globalThis.fetch = vi
            .fn()
            .mockResolvedValueOnce(
              new Response("rate limited", { status: 429 })
            );
          await expect(
            searchWebRecipes(["spinach"], [])
          ).rejects.toBeInstanceOf(UpstreamServiceError);

          globalThis.fetch = vi
            .fn()
            .mockRejectedValueOnce(new DOMException("Timed out", "AbortError"));
          await expect(
            searchWebRecipes(["spinach"], [])
          ).rejects.toBeInstanceOf(UpstreamServiceError);

          globalThis.fetch = vi
            .fn()
            .mockResolvedValueOnce(
              new Response("{invalid json", { status: 200 })
            );
          await expect(
            searchWebRecipes(["spinach"], [])
          ).rejects.toBeInstanceOf(UpstreamServiceError);
        }
      );
    });
  });

  it("sends Serper auth/locale params, parses ratings, and handles missing key, HTTP, and timeout failures", async () => {
    await withServiceModes({ search: "serper" }, async () => {
      await withEnvOverrides({ SERPER_API_KEY: undefined }, async () => {
        await expect(searchWebRecipes(["tomatoes"], [])).rejects.toBeInstanceOf(
          UpstreamServiceError
        );
      });

      await withEnvOverrides(
        { SERPER_API_KEY: "test-serper-key" },
        async () => {
          const fetchMock = vi.fn().mockResolvedValueOnce(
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
          globalThis.fetch = fetchMock;

          const ok = await searchWebRecipes(["tomates"], [], "es");
          expect(ok.provider).toBe("serper");
          expect(ok.results[0]?.sourceDomain).toBe("cooking.org");
          expect(ok.results[0]?.snippet).toContain(
            "Rating: 4.8/5 (120 reviews)"
          );
          expect(ok.results[0]?.structuredMeta).toEqual(ENRICHED_MARKER);
          expect(enrichSpy).toHaveBeenCalledWith(expect.any(Array), "es");

          const [calledUrl, calledInit] = fetchMock.mock.calls[0] ?? [];
          expect(calledUrl).toBe("https://google.serper.dev/search");
          expect(
            (calledInit?.headers as Record<string, string>)["X-API-KEY"]
          ).toBe("test-serper-key");
          expect(JSON.parse(String(calledInit?.body))).toMatchObject({
            hl: "es",
            gl: "es",
            num: 10,
          });

          globalThis.fetch = vi
            .fn()
            .mockResolvedValueOnce(new Response("error", { status: 500 }));
          await expect(
            searchWebRecipes(["tomatoes"], [])
          ).rejects.toBeInstanceOf(UpstreamServiceError);

          globalThis.fetch = vi
            .fn()
            .mockRejectedValueOnce(new TypeError("fetch failed"));
          await expect(
            searchWebRecipes(["tomatoes"], [])
          ).rejects.toBeInstanceOf(UpstreamServiceError);
        }
      );
    });
  });

  it("sends Brave auth/locale query params, parses results, and handles missing key, HTTP, and timeout failures", async () => {
    await withServiceModes({ search: "brave" }, async () => {
      await withEnvOverrides({ BRAVE_SEARCH_API_KEY: undefined }, async () => {
        await expect(searchWebRecipes(["eggs"], [])).rejects.toBeInstanceOf(
          UpstreamServiceError
        );
      });

      await withEnvOverrides(
        { BRAVE_SEARCH_API_KEY: "test-brave-key" },
        async () => {
          const fetchMock = vi.fn().mockResolvedValueOnce(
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
          globalThis.fetch = fetchMock;

          const ok = await searchWebRecipes(["huevos"], [], "es");
          expect(ok.provider).toBe("brave");
          expect(ok.results[0]).toEqual({
            title: "Egg Scramble",
            url: "https://recipes.test/eggs",
            sourceDomain: "recipes.test",
            snippet: "Quick 5-minute eggs",
            structuredMeta: ENRICHED_MARKER,
          });
          expect(enrichSpy).toHaveBeenCalledWith(expect.any(Array), "es");

          const [calledUrl, calledInit] = fetchMock.mock.calls[0] ?? [];
          const parsedUrl = new URL(String(calledUrl));
          expect(parsedUrl.origin + parsedUrl.pathname).toBe(
            "https://api.search.brave.com/res/v1/web/search"
          );
          expect(parsedUrl.searchParams.get("count")).toBe("10");
          expect(parsedUrl.searchParams.get("search_lang")).toBe("es");
          expect(parsedUrl.searchParams.get("country")).toBe("ES");
          expect(
            (calledInit?.headers as Record<string, string>)[
              "X-Subscription-Token"
            ]
          ).toBe("test-brave-key");

          globalThis.fetch = vi
            .fn()
            .mockResolvedValueOnce(new Response("error", { status: 503 }));
          await expect(searchWebRecipes(["eggs"], [])).rejects.toBeInstanceOf(
            UpstreamServiceError
          );

          globalThis.fetch = vi
            .fn()
            .mockRejectedValueOnce(new DOMException("Timed out", "AbortError"));
          await expect(searchWebRecipes(["eggs"], [])).rejects.toBeInstanceOf(
            UpstreamServiceError
          );
        }
      );
    });
  });
});
