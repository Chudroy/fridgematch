import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { searchCache, users } from "@/db/schema";
import { POST as postSearch } from "@/app/api/search/route";
import { getAnonymousRateLimitStatus } from "@/lib/rate-limit";
import * as cacheModule from "@/lib/search/cache";
import * as extractRecipesModule from "@/lib/search/extract-recipes";
import { normalizeSearchInput } from "@/lib/search/normalize";
import * as webSearchModule from "@/lib/search/web-search";
import { UpstreamServiceError } from "@/lib/errors";
import {
  createAuthenticatedTestUser,
  createUniqueTestIp,
  withEnvOverrides,
  withServiceModes,
} from "./test-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

async function getDbCredits(userId: string): Promise<number | undefined> {
  const [row] = await db
    .select({ credits: users.credits })
    .from(users)
    .where(eq(users.id, userId));
  return row?.credits;
}

describe("POST /api/search integration", () => {
  it("rejects malformed JSON and invalid ingredient payloads with 400", async () => {
    const badJson = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad json",
      })
    );
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).error.code).toBe("BAD_REQUEST");

    const emptyIngredients = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ingredients: [] }),
      })
    );
    expect(emptyIngredients.status).toBe(400);
    expect((await emptyIngredients.json()).error.code).toBe("VALIDATION_ERROR");
  });

  it("blocks anonymous users from using dietary filters with 401 without consuming rate-limit quota", async () => {
    const uniqueIp = createUniqueTestIp();
    const res = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": uniqueIp,
        },
        body: JSON.stringify({
          ingredients: ["spinach", "tomatoes"],
          dietaryFilters: ["Vegan"],
        }),
      })
    );
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHORIZED");

    const status = await getAnonymousRateLimitStatus(uniqueIp);
    expect(status.used).toBe(0);
    expect(status.remaining).toBe(3);
  });

  it("caches repeat anonymous searches and enforces the 3-search rate limit", async () => {
    const uniqueIp = createUniqueTestIp();
    const uniqueIngredient = `zucchini${crypto.randomUUID().slice(0, 6)}`;

    const first = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": uniqueIp,
        },
        body: JSON.stringify({
          ingredients: [uniqueIngredient, "garlic"],
        }),
      })
    );
    const firstBody = await first.json();
    expect(first.status).toBe(200);
    expect(firstBody.cacheHit).toBe(false);
    expect(firstBody.recipes.length).toBeGreaterThan(0);
    expect(firstBody.rateLimit.remaining).toBe(2);

    // Same ingredients reversed & capitalized -> deterministic cache hit
    const second = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": uniqueIp,
        },
        body: JSON.stringify({
          ingredients: ["GARLIC", `  ${uniqueIngredient}  `],
        }),
      })
    );
    const secondBody = await second.json();
    expect(second.status).toBe(200);
    expect(secondBody.cacheHit).toBe(true);
    expect(secondBody.cacheKey).toBe(firstBody.cacheKey);
    expect(secondBody.rateLimit.remaining).toBe(1);

    const third = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": uniqueIp,
        },
        body: JSON.stringify({ ingredients: ["garlic", uniqueIngredient] }),
      })
    );
    expect(third.status).toBe(200);

    const fourth = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": uniqueIp,
        },
        body: JSON.stringify({ ingredients: ["garlic", uniqueIngredient] }),
      })
    );
    const fourthBody = await fourth.json();
    expect(fourth.status).toBe(429);
    expect(fourthBody.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(fourth.headers.get("Retry-After")).toBeTruthy();
  });

  it("deducts 1 credit on cache miss, charges 0 on cache hit, and allows 0-credit users to read cache hits while returning 402 on cache miss", async () => {
    const user = await createAuthenticatedTestUser("search-credits");
    const uniqueIng = `fennel${crypto.randomUUID().slice(0, 6)}`;

    // 1. Live search (cache miss) -> deducts 1 credit
    const liveRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          ingredients: [uniqueIng, "lemon"],
          dietaryFilters: ["Vegan"],
        }),
      })
    );
    const liveBody = await liveRes.json();
    expect(liveRes.status).toBe(200);
    expect(liveBody.cacheHit).toBe(false);
    expect(liveBody.creditDeducted).toBe(true);
    expect(liveBody.creditsRemaining).toBe(user.credits - 1);

    // 2. Cached repeat -> 0 credits deducted
    const cachedRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          ingredients: ["lemon", uniqueIng],
          dietaryFilters: ["Vegan"],
        }),
      })
    );
    const cachedBody = await cachedRes.json();
    expect(cachedRes.status).toBe(200);
    expect(cachedBody.cacheHit).toBe(true);
    expect(cachedBody.creditDeducted).toBe(false);
    expect(cachedBody.creditsRemaining).toBe(user.credits - 1);

    // 3. Zero credits -> cached hit still succeeds for free, cache miss returns 402
    await db.update(users).set({ credits: 0 }).where(eq(users.id, user.userId));

    const freeHitRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          ingredients: [uniqueIng, "lemon"],
          dietaryFilters: ["Vegan"],
        }),
      })
    );
    const freeHitBody = await freeHitRes.json();
    expect(freeHitRes.status).toBe(200);
    expect(freeHitBody.cacheHit).toBe(true);
    expect(freeHitBody.creditDeducted).toBe(false);
    expect(freeHitBody.creditsRemaining).toBe(0);

    const webSearchSpy = vi.spyOn(webSearchModule, "searchWebRecipes");
    const extractSpy = vi.spyOn(extractRecipesModule, "extractAndRankRecipes");

    const emptyCreditRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          ingredients: [`turnip${crypto.randomUUID().slice(0, 6)}`],
        }),
      })
    );
    expect(emptyCreditRes.status).toBe(402);
    expect((await emptyCreditRes.json()).error.code).toBe(
      "INSUFFICIENT_CREDITS"
    );
    expect(webSearchSpy).toHaveBeenCalledTimes(0);
    expect(extractSpy).toHaveBeenCalledTimes(0);
  });

  it("deducts credit before paid upstream calls and refunds on web-search or AI-extraction failure without caching", async () => {
    const user = await createAuthenticatedTestUser("search-refund");
    const webFailIng = `artichoke${crypto.randomUUID().slice(0, 6)}`;
    const webFailNorm = normalizeSearchInput([webFailIng], []);

    let creditsDuringWebSearch: number | undefined;
    const webSearchSpy = vi
      .spyOn(webSearchModule, "searchWebRecipes")
      .mockImplementationOnce(async () => {
        creditsDuringWebSearch = await getDbCredits(user.userId);
        throw new UpstreamServiceError("Tavily");
      });
    const webFailRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          ingredients: [webFailIng],
        }),
      })
    );
    expect(webSearchSpy).toHaveBeenCalledTimes(1);
    expect(creditsDuringWebSearch).toBe(user.credits - 1);
    expect(webFailRes.status).toBe(502);
    expect((await webFailRes.json()).error.code).toBe("UPSTREAM_ERROR");
    expect(await getDbCredits(user.userId)).toBe(user.credits);
    expect(await cacheModule.getCachedSearch(webFailNorm.cacheKey)).toBeNull();

    const aiFailIng = `endive${crypto.randomUUID().slice(0, 6)}`;
    const aiFailNorm = normalizeSearchInput([aiFailIng], []);

    let creditsDuringAiExtract: number | undefined;
    const aiExtractSpy = vi
      .spyOn(extractRecipesModule, "extractAndRankRecipes")
      .mockImplementationOnce(async () => {
        creditsDuringAiExtract = await getDbCredits(user.userId);
        throw new UpstreamServiceError("AI Extraction");
      });
    const aiFailRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          ingredients: [aiFailIng],
        }),
      })
    );
    expect(aiExtractSpy).toHaveBeenCalledTimes(1);
    expect(creditsDuringAiExtract).toBe(user.credits - 1);
    expect(aiFailRes.status).toBe(502);
    expect((await aiFailRes.json()).error.code).toBe("UPSTREAM_ERROR");
    expect(await getDbCredits(user.userId)).toBe(user.credits);
    expect(await cacheModule.getCachedSearch(aiFailNorm.cacheKey)).toBeNull();
  });

  it("does not cache empty search results for anonymous or authenticated searches", async () => {
    const uniqueIp = createUniqueTestIp();
    const uniqueIng = `sunchoke${crypto.randomUUID().slice(0, 6)}`;

    vi.spyOn(
      extractRecipesModule,
      "extractAndRankRecipes"
    ).mockResolvedValueOnce({ aiProvider: "mock", recipes: [] });

    const first = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": uniqueIp,
        },
        body: JSON.stringify({ ingredients: [uniqueIng] }),
      })
    );
    const firstBody = await first.json();
    expect(first.status).toBe(200);
    expect(firstBody.cacheHit).toBe(false);
    expect(firstBody.recipes).toEqual([]);
    expect(await cacheModule.getCachedSearch(firstBody.cacheKey)).toBeNull();

    const second = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": uniqueIp,
        },
        body: JSON.stringify({ ingredients: [uniqueIng] }),
      })
    );
    const secondBody = await second.json();
    expect(second.status).toBe(200);
    expect(secondBody.cacheHit).toBe(false);
    expect(secondBody.recipes.length).toBeGreaterThan(0);

    const user = await createAuthenticatedTestUser("empty-auth");
    const authIng = `daikon${crypto.randomUUID().slice(0, 6)}`;
    vi.spyOn(
      extractRecipesModule,
      "extractAndRankRecipes"
    ).mockResolvedValueOnce({ aiProvider: "mock", recipes: [] });

    const authEmpty = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({ ingredients: [authIng] }),
      })
    );
    const authEmptyBody = await authEmpty.json();
    expect(authEmpty.status).toBe(200);
    expect(authEmptyBody).toMatchObject({
      cacheHit: false,
      recipes: [],
      creditDeducted: true,
      creditsRemaining: user.credits - 1,
    });
    expect(
      await cacheModule.getCachedSearch(authEmptyBody.cacheKey)
    ).toBeNull();
  });

  it("enforces the global daily live-search circuit breaker (503) without deducting credits while still serving cached hits", async () => {
    const user = await createAuthenticatedTestUser("breaker");
    const cachedIng = `celeriac${crypto.randomUUID().slice(0, 6)}`;

    // Prime cache while in mock mode
    const primeRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({ ingredients: [cachedIng] }),
      })
    );
    expect(primeRes.status).toBe(200);
    const creditsAfterPrime = await getDbCredits(user.userId);

    // Seed a real non-mock search_cache row so the real PGlite countRecentLiveSearches() triggers
    const liveRowNorm = normalizeSearchInput(
      [`breaker-live-${crypto.randomUUID().slice(0, 6)}`],
      []
    );
    await db.insert(searchCache).values({
      cacheKey: liveRowNorm.cacheKey,
      normalizedIngredients: liveRowNorm.ingredients,
      dietaryFilters: [],
      results: [],
      sourceProvider: "tavily",
      aiProvider: "openai",
      hitCount: 0,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    try {
      await withEnvOverrides({ DAILY_LIVE_SEARCH_LIMIT: 1 }, async () => {
        await withServiceModes({ search: "tavily" }, async () => {
          // Cached hit remains available even when circuit breaker is open
          const cachedHit = await postSearch(
            new Request("http://localhost:3000/api/search", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                cookie: user.cookieHeader,
              },
              body: JSON.stringify({ ingredients: [cachedIng] }),
            })
          );
          expect(cachedHit.status).toBe(200);
          expect((await cachedHit.json()).cacheHit).toBe(true);

          // Uncached live search is blocked without deducting credits
          const blocked = await postSearch(
            new Request("http://localhost:3000/api/search", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                cookie: user.cookieHeader,
              },
              body: JSON.stringify({
                ingredients: [`parsnip${crypto.randomUUID().slice(0, 6)}`],
              }),
            })
          );
          expect(blocked.status).toBe(503);
          expect((await blocked.json()).error.code).toBe(
            "DAILY_CAPACITY_REACHED"
          );
          expect(await getDbCredits(user.userId)).toBe(creditsAfterPrime);
        });
      });
    } finally {
      await db
        .delete(searchCache)
        .where(eq(searchCache.cacheKey, liveRowNorm.cacheKey));
    }
  });

  it("supports Spanish search requests with accented ingredients, body locale precedence, and localized errors", async () => {
    const blockedDiet = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "accept-language": "es-ES,es;q=0.9",
          "x-forwarded-for": createUniqueTestIp(),
        },
        body: JSON.stringify({
          ingredients: ["patatas", "calabacín"],
          dietaryFilters: ["Vegan"],
        }),
      })
    );
    const blockedBody = await blockedDiet.json();
    expect(blockedDiet.status).toBe(401);
    expect(blockedBody.error.message).toContain("filtros de dieta");

    const okEs = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "accept-language": "en-US,en;q=0.9",
          "x-forwarded-for": createUniqueTestIp(),
        },
        body: JSON.stringify({
          ingredients: ["garbanzos", "espinacas", "tomates", "ajo"],
          locale: "es",
        }),
      })
    );
    const okBody = await okEs.json();
    expect(okEs.status).toBe(200);
    expect(okBody.recipes.length).toBeGreaterThan(0);
    expect(okBody.recipes[0].title).toMatch(/garbanzos/i);
  });
});
