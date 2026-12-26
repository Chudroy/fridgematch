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
  it("blocks private, loopback, link-local, metadata, CIDR boundaries, and invalid IPs", () => {
    const blocked = [
      "0.0.0.0",
      "127.0.0.1",
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "100.127.255.255",
      "224.0.0.1",
      "::",
      "::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
      "fc00::1",
      "fe80::1",
      "not-an-ip",
    ];
    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip), `expected ${ip} blocked`).toBe(true);
    }

    const allowed = [
      "93.184.216.34",
      "172.32.0.1",
      "100.128.0.1",
      "2606:2800:220:1:248:1893:25c8:1946",
    ];
    for (const ip of allowed) {
      expect(isPrivateOrReservedIp(ip), `expected ${ip} allowed`).toBe(false);
    }
  });

  it("rejects non-HTTPS, credentialed, non-443, reserved hostnames, and unsafe/empty/failing DNS URLs", async () => {
    const rejectedUrls = [
      "http://example.com/r",
      "https://user:pass@example.com/r",
      "https://example.com:8443/r",
      "https://localhost/recipe",
      "https://localhost./recipe",
      "https://127.0.0.1/recipe",
      "https://169.254.169.254/latest/meta-data",
      "https://0.0.0.0/recipe",
      "https://[::1]/recipe",
      "https://intranet/recipe",
      "https://app.local/recipe",
      "https://service.internal/recipe",
      "https://sub.localhost/recipe",
      "https://metadata.google.internal/v1",
      "not-a-url",
    ];
    for (const rawUrl of rejectedUrls) {
      expect(
        await assertSafePublicRecipeUrl(rawUrl),
        `expected ${rawUrl} rejected`
      ).toBeNull();
    }

    // Single private record
    vi.mocked(lookup).mockResolvedValueOnce([
      { address: "169.254.169.254", family: 4 },
    ] as never);
    expect(
      await assertSafePublicRecipeUrl("https://sneaky.example.com/recipe")
    ).toBeNull();

    // Mixed public + private records must reject
    vi.mocked(lookup).mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ] as never);
    expect(
      await assertSafePublicRecipeUrl("https://dual.example.com/recipe")
    ).toBeNull();

    // Empty DNS result
    vi.mocked(lookup).mockResolvedValueOnce([] as never);
    expect(
      await assertSafePublicRecipeUrl("https://empty.example.com/recipe")
    ).toBeNull();

    // DNS lookup error
    vi.mocked(lookup).mockRejectedValueOnce(new Error("ENOTFOUND"));
    expect(
      await assertSafePublicRecipeUrl("https://missing.example.com/recipe")
    ).toBeNull();

    // Public DNS record succeeds
    vi.mocked(lookup).mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
    ] as never);
    const ok = await assertSafePublicRecipeUrl("https://smittenkitchen.com/r");
    expect(ok?.hostname).toBe("smittenkitchen.com");
  });
});

describe("formatIsoDuration and formatStructuredRecipeSnippet", () => {
  it("formats ISO-8601 recipe durations in English and Spanish", () => {
    expect(formatIsoDuration("PT25M")).toBe("25 mins");
    expect(formatIsoDuration("PT1M")).toBe("1 min");
    expect(formatIsoDuration("PT1H")).toBe("1 hr");
    expect(formatIsoDuration("PT2H")).toBe("2 hrs");
    expect(formatIsoDuration("P0DT1H15M")).toBe("1 hr 15 mins");
    expect(formatIsoDuration("30 mins")).toBe("30 mins");
    expect(formatIsoDuration("PT0M")).toBeNull();
    expect(formatIsoDuration(null)).toBeNull();

    expect(formatIsoDuration("PT1H15M", "es")).toBe("1 h 15 min");
    expect(formatIsoDuration("PT2H", "es")).toBe("2 h");
    expect(formatIsoDuration("PT25M", "es")).toBe("25 min");
    expect(formatIsoDuration("PT0M", "es")).toBeNull();
  });

  it("formats structured recipe snippets in English and Spanish", () => {
    expect(
      formatStructuredRecipeSnippet(
        { ingredients: [], rating: 4.5, reviewCount: null, cookTime: null },
        "Existing text"
      )
    ).toBe("Rating: 4.5/5\n\nExisting text");

    const esSnippet = formatStructuredRecipeSnippet(
      {
        ingredients: ["2 patatas", "1 calabacín"],
        rating: 4.8,
        reviewCount: 95,
        cookTime: "25 min",
      },
      "Fallback",
      "es"
    );
    expect(esSnippet).toContain("Valoración: 4.8/5 (95 reseñas)");
    expect(esSnippet).toContain("Tiempo de cocción: 25 min");
    expect(esSnippet).toContain("Ingredientes:");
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

  it("falls back totalTime -> cookTime -> prepTime and drops invalid ratings", () => {
    const makeHtml = (node: Record<string, unknown>) =>
      `<html><head><script type="application/ld+json">${JSON.stringify({
        "@type": "Recipe",
        ...node,
      })}</script></head></html>`;

    expect(
      parseRecipeJsonLd(
        makeHtml({
          cookTime: "PT35M",
          prepTime: "PT10M",
          aggregateRating: { ratingValue: 0, reviewCount: 5 },
        })
      )
    ).toEqual({
      ingredients: [],
      rating: null,
      reviewCount: 5,
      cookTime: "35 mins",
    });

    expect(
      parseRecipeJsonLd(
        makeHtml({
          prepTime: "PT12M",
          aggregateRating: { ratingValue: 6, reviewCount: -2 },
        })
      )
    ).toEqual({
      ingredients: [],
      rating: null,
      reviewCount: null,
      cookTime: "12 mins",
    });

    expect(
      parseRecipeJsonLd(
        makeHtml({
          prepTime: "PT15M",
          aggregateRating: { ratingValue: "not-a-number" },
        })
      )?.rating
    ).toBeNull();
  });

  it("returns null when no Recipe JSON-LD node exists", () => {
    expect(parseRecipeJsonLd("<html><body>Hello</body></html>")).toBeNull();
  });
});

describe("enrichSnippetsWithJsonLd", () => {
  it("enriches snippets from verified JSON-LD and falls back cleanly on HTTP or network errors", async () => {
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
      .mockResolvedValueOnce(new Response("Forbidden", { status: 403 }))
      .mockRejectedValueOnce(new DOMException("Timed out", "AbortError"));

    const enriched = await enrichSnippetsWithJsonLd([
      {
        url: "https://example.com/braised-potatoes",
        snippet: "Short intro blurb",
      },
      {
        url: "https://blocked.example.com/recipe",
        snippet: "Tavily fallback excerpt",
      },
      {
        url: "https://timeout.example.com/recipe",
        snippet: "Timeout fallback",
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

    expect(enriched[2]?.structuredMeta).toBeUndefined();
    expect(enriched[2]?.snippet).toBe("Timeout fallback");

    // Spanish locale propagates localized labels and duration formatting
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(htmlWithLd, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      })
    );
    const enrichedEs = await enrichSnippetsWithJsonLd(
      [{ url: "https://example.com/receta-es", snippet: "Resumen breve" }],
      "es"
    );
    expect(enrichedEs[0]?.structuredMeta?.cookTime).toBe("30 min");
    expect(enrichedEs[0]?.snippet).toContain("Valoración: 4.7/5 (88 reseñas)");
    expect(enrichedEs[0]?.snippet).toContain("Tiempo de cocción: 30 min");
    expect(enrichedEs[0]?.snippet).toContain("Ingredientes:");
  });

  it("handles relative/single redirects, rejects 2-hop chains, missing Location, HTTP downgrade, private DNS/IP redirects, and non-HTML", async () => {
    vi.mocked(lookup).mockImplementation(async (hostname) => {
      if (hostname === "private-target.example.com") {
        return [{ address: "169.254.169.254", family: 4 }] as never;
      }
      return [{ address: "93.184.216.34", family: 4 }] as never;
    });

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

    const fetchedUrls: string[] = [];
    const redirectModes: Array<RequestRedirect | undefined> = [];
    globalThis.fetch = vi.fn().mockImplementation(async (input, init) => {
      const url = String(input);
      fetchedUrls.push(url);
      redirectModes.push(init?.redirect);
      if (url === "https://recipes.example.com/old") {
        return new Response(null, {
          status: 301,
          headers: { location: "/final" },
        });
      }
      if (url === "https://recipes.example.com/final") {
        return new Response(htmlWithLd, {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      if (url === "https://recipes.example.com/hop1") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://recipes.example.com/hop2" },
        });
      }
      if (url === "https://recipes.example.com/hop2") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://recipes.example.com/final" },
        });
      }
      if (url === "https://recipes.example.com/no-loc") {
        return new Response(null, { status: 302 });
      }
      if (url === "https://recipes.example.com/downgrade") {
        return new Response(null, {
          status: 302,
          headers: { location: "http://recipes.example.com/final" },
        });
      }
      if (url === "https://recipes.example.com/evil-dns") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://private-target.example.com/secret" },
        });
      }
      if (url === "https://recipes.example.com/evil-ip") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://169.254.169.254/latest/meta-data" },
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
      { url: "https://recipes.example.com/hop1", snippet: "Fallback 2-hop" },
      { url: "https://recipes.example.com/no-loc", snippet: "Fallback noloc" },
      {
        url: "https://recipes.example.com/downgrade",
        snippet: "Fallback downgrade",
      },
      {
        url: "https://recipes.example.com/evil-dns",
        snippet: "Fallback evil dns",
      },
      {
        url: "https://recipes.example.com/evil-ip",
        snippet: "Fallback evil ip",
      },
      { url: "https://recipes.example.com/doc.pdf", snippet: "Fallback pdf" },
    ]);

    expect(enriched[0]?.structuredMeta?.rating).toBe(4.6);
    expect(enriched[0]?.structuredMeta?.cookTime).toBe("20 mins");
    expect(enriched[1]?.structuredMeta).toBeUndefined();
    expect(enriched[2]?.structuredMeta).toBeUndefined();
    expect(enriched[3]?.structuredMeta).toBeUndefined();
    expect(enriched[4]?.structuredMeta).toBeUndefined();
    expect(enriched[5]?.structuredMeta).toBeUndefined();
    expect(enriched[6]?.structuredMeta).toBeUndefined();
    expect(
      fetchedUrls.filter((u) => u === "https://recipes.example.com/final")
    ).toHaveLength(1);
    expect(fetchedUrls).not.toContain(
      "https://private-target.example.com/secret"
    );
    expect(fetchedUrls).not.toContain(
      "https://169.254.169.254/latest/meta-data"
    );
    expect(redirectModes.length).toBeGreaterThan(0);
    expect(redirectModes.every((mode) => mode === "manual")).toBe(true);
  });

  it("enforces the 512KB HTML byte cap and the 8-URL enrichment cap", async () => {
    vi.mocked(lookup).mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
    ] as never);

    // Stream >1MB in 64KB chunks followed by valid JSON-LD -> cancels stream at 512KB byte cap before reading tail
    const encoder = new TextEncoder();
    const chunk = encoder.encode("a".repeat(64 * 1024));
    const scriptChunk = encoder.encode(
      `<script type="application/ld+json">{"@type":"Recipe","cookTime":"PT10M"}</script></body></html>`
    );
    let sentChunks = 0;
    let scriptChunkSent = false;
    let streamCancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sentChunks === 0) {
          controller.enqueue(encoder.encode("<html><body>"));
        }
        if (sentChunks < 20) {
          sentChunks += 1;
          controller.enqueue(chunk);
          return;
        }
        scriptChunkSent = true;
        controller.enqueue(scriptChunk);
        controller.close();
      },
      cancel() {
        streamCancelled = true;
      },
    });

    globalThis.fetch = vi.fn().mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://recipes.example.com/huge") {
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      return new Response(
        `<html><head><script type="application/ld+json">{"@type":"Recipe","cookTime":"PT15M"}</script></head></html>`,
        { status: 200, headers: { "content-type": "text/html" } }
      );
    });

    const hugeResult = await enrichSnippetsWithJsonLd([
      { url: "https://recipes.example.com/huge", snippet: "Fallback" },
    ]);
    expect(hugeResult[0]?.structuredMeta).toBeUndefined();
    expect(sentChunks).toBeLessThanOrEqual(10);
    expect(scriptChunkSent).toBe(false);
    expect(streamCancelled).toBe(true);

    vi.mocked(globalThis.fetch).mockClear();
    const tenSnippets = Array.from({ length: 10 }, (_, idx) => ({
      url: `https://recipes.example.com/r-${idx}`,
      snippet: `Snippet ${idx}`,
    }));
    const capped = await enrichSnippetsWithJsonLd(tenSnippets);
    expect(globalThis.fetch).toHaveBeenCalledTimes(8);
    expect(capped[7]?.structuredMeta?.cookTime).toBe("15 mins");
    expect(capped[8]?.structuredMeta).toBeUndefined();
    expect(capped[9]?.structuredMeta).toBeUndefined();
  });
});
