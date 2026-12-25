import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(),
}));

import { lookup } from "node:dns/promises";
import {
  assertSafePublicRecipeUrl,
  enrichSnippetsWithJsonLd,
  formatIsoDuration,
  formatStructuredRecipeSnippet,
  isPrivateOrReservedIp,
  parseRecipeJsonLd,
} from "@/lib/search/recipe-jsonld";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.clearAllMocks();
});

describe("SSRF URL & IP guards", () => {
  it("blocks private, loopback, link-local, metadata, and invalid IPs", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("224.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("not-an-ip")).toBe(true);

    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(
      false
    );
  });

  it("rejects non-HTTPS, credentialed, non-443, and private-DNS URLs", async () => {
    expect(await assertSafePublicRecipeUrl("http://example.com/r")).toBeNull();
    expect(
      await assertSafePublicRecipeUrl("https://user:pass@example.com/r")
    ).toBeNull();
    expect(
      await assertSafePublicRecipeUrl("https://example.com:8443/r")
    ).toBeNull();
    expect(
      await assertSafePublicRecipeUrl("https://localhost/recipe")
    ).toBeNull();
    expect(
      await assertSafePublicRecipeUrl("https://metadata.google.internal/v1")
    ).toBeNull();
    expect(await assertSafePublicRecipeUrl("not-a-url")).toBeNull();

    vi.mocked(lookup).mockResolvedValueOnce([
      { address: "169.254.169.254", family: 4 },
    ] as never);
    expect(
      await assertSafePublicRecipeUrl("https://sneaky.example.com/recipe")
    ).toBeNull();

    vi.mocked(lookup).mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
    ] as never);
    const ok = await assertSafePublicRecipeUrl("https://smittenkitchen.com/r");
    expect(ok?.hostname).toBe("smittenkitchen.com");
  });
});

describe("formatIsoDuration", () => {
  it("formats ISO-8601 recipe durations cleanly", () => {
    expect(formatIsoDuration("PT25M")).toBe("25 mins");
    expect(formatIsoDuration("PT1M")).toBe("1 min");
    expect(formatIsoDuration("PT1H")).toBe("1 hr");
    expect(formatIsoDuration("PT2H")).toBe("2 hrs");
    expect(formatIsoDuration("P0DT1H15M")).toBe("1 hr 15 mins");
    expect(formatIsoDuration("30 mins")).toBe("30 mins");
    expect(formatIsoDuration("PT0M")).toBeNull();
    expect(formatIsoDuration(null)).toBeNull();
  });
});

describe("parseRecipeJsonLd", () => {
  it("extracts ingredients, aggregateRating, and totalTime from @graph JSON-LD", () => {
    const html = `<!doctype html><html><head>
      <script type="application/ld+json">{ invalid json</script>
      <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "WebPage", "name": "Blog" },
            {
              "@type": ["Recipe"],
              "name": "Greek Braised Potatoes",
              "totalTime": "PT55M",
              "aggregateRating": {
                "@type": "AggregateRating",
                "ratingValue": "4.86",
                "ratingCount": "142"
              },
              "recipeIngredient": [
                "1/2 cup olive oil",
                "2 pounds new potatoes",
                "1/2 cup dry white wine",
                "1 cup black olives &amp; parsley"
              ]
            }
          ]
        }
      </script>
    </head><body></body></html>`;

    const meta = parseRecipeJsonLd(html);
    expect(meta).toEqual({
      ingredients: [
        "1/2 cup olive oil",
        "2 pounds new potatoes",
        "1/2 cup dry white wine",
        "1 cup black olives & parsley",
      ],
      rating: 4.9,
      reviewCount: 142,
      cookTime: "55 mins",
    });
  });

  it("returns null when no Recipe JSON-LD node exists", () => {
    expect(parseRecipeJsonLd("<html><body>Hello</body></html>")).toBeNull();
  });
});

describe("enrichSnippetsWithJsonLd", () => {
  it("enriches snippets from verified JSON-LD and falls back cleanly on errors", async () => {
    vi.mocked(lookup).mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
    ] as never);

    const htmlWithLd = `<html><head><script type="application/ld+json">${JSON.stringify(
      {
        "@type": "Recipe",
        totalTime: "PT30M",
        aggregateRating: { ratingValue: 4.7, reviewCount: 88 },
        recipeIngredient: [
          "2 cups tomatoes",
          "3 cloves garlic",
          "1 cup olives",
        ],
      }
    )}</script></head></html>`;

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(htmlWithLd, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        })
      )
      .mockResolvedValueOnce(new Response("Forbidden", { status: 403 }));

    const enriched = await enrichSnippetsWithJsonLd([
      {
        url: "https://example.com/braised-potatoes",
        snippet: "Short intro blurb",
      },
      {
        url: "https://blocked.example.com/recipe",
        snippet: "Tavily fallback excerpt",
      },
    ]);

    expect(enriched[0]?.structuredMeta).toEqual({
      ingredients: ["2 cups tomatoes", "3 cloves garlic", "1 cup olives"],
      rating: 4.7,
      reviewCount: 88,
      cookTime: "30 mins",
    });
    expect(enriched[0]?.snippet).toContain("Rating: 4.7/5 (88 reviews)");
    expect(enriched[0]?.snippet).toContain("1 cup olives");

    expect(enriched[1]?.structuredMeta).toBeUndefined();
    expect(enriched[1]?.snippet).toBe("Tavily fallback excerpt");

    expect(
      formatStructuredRecipeSnippet(
        { ingredients: [], rating: 4.5, reviewCount: null, cookTime: null },
        "Existing text"
      )
    ).toBe("Rating: 4.5/5\n\nExisting text");
  });

  it("follows a single safe HTTPS redirect, blocks redirects to private targets, and skips non-HTML responses", async () => {
    vi.mocked(lookup).mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
    ] as never);

    const htmlWithLd = `<html><head><script type="application/ld+json">${JSON.stringify(
      [
        {
          "@type": "https://schema.org/Recipe",
          cookTime: "PT20M",
          aggregateRating: { ratingValue: 4.6, ratingCount: 15 },
          ingredients: ["eggs", "butter"],
        },
      ]
    )}</script></head></html>`;

    globalThis.fetch = vi.fn().mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://recipes.example.com/old") {
        return new Response(null, {
          status: 301,
          headers: { location: "https://recipes.example.com/final" },
        });
      }
      if (url === "https://recipes.example.com/final") {
        return new Response(htmlWithLd, {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      if (url === "https://recipes.example.com/evil") {
        return new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data" },
        });
      }
      if (url === "https://recipes.example.com/doc.pdf") {
        return new Response("%PDF-1.7", {
          status: 200,
          headers: { "content-type": "application/pdf" },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const enriched = await enrichSnippetsWithJsonLd([
      { url: "https://recipes.example.com/old", snippet: "Fallback 1" },
      { url: "https://recipes.example.com/evil", snippet: "Fallback 2" },
      { url: "https://recipes.example.com/doc.pdf", snippet: "Fallback 3" },
    ]);

    expect(enriched[0]?.structuredMeta?.rating).toBe(4.6);
    expect(enriched[0]?.structuredMeta?.cookTime).toBe("20 mins");
    expect(enriched[1]?.structuredMeta).toBeUndefined();
    expect(enriched[2]?.structuredMeta).toBeUndefined();
  });
});
