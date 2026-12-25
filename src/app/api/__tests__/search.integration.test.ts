import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { env, serviceModes } from "@/env";
import { POST as postSearch } from "@/app/api/search/route";
import * as cacheModule from "@/lib/search/cache";
import * as webSearchModule from "@/lib/search/web-search";
import { UpstreamServiceError } from "@/lib/errors";
import { createAuthenticatedTestUser } from "./test-helpers";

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

  it("blocks anonymous users from using dietary filters with 401", async () => {
    const res = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.120",
        },
        body: JSON.stringify({
          ingredients: ["spinach", "tomatoes"],
          dietaryFilters: ["Vegan"],
        }),
      })
    );
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHORIZED");
  });

  it("caches repeat anonymous searches and enforces the 3-search rate limit", async () => {
    const uniqueIp = `203.0.113.${Math.floor(Math.random() * 100) + 101}`;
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

  it("deducts 1 credit on cache miss, charges 0 on cache hit, refunds on upstream failure, and returns 402 at 0 credits", async () => {
    const user = await createAuthenticatedTestUser("search");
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

    // 3. Upstream failure -> refunds deducted credit
    const spy = vi
      .spyOn(webSearchModule, "searchWebRecipes")
      .mockRejectedValueOnce(new UpstreamServiceError("Tavily"));

    const failedRes = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          ingredients: [`artichoke${crypto.randomUUID().slice(0, 6)}`],
        }),
      })
    );
    spy.mockRestore();

    expect(failedRes.status).toBe(502);
    const [afterRefund] = await db
      .select({ credits: users.credits })
      .from(users)
      .where(eq(users.id, user.userId));
    expect(afterRefund?.credits).toBe(user.credits - 1);

    // 4. Zero credits -> 402 Payment Required on cache miss
    await db.update(users).set({ credits: 0 }).where(eq(users.id, user.userId));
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
  });

  it("enforces the global daily live-search circuit breaker without deducting user credits", async () => {
    const user = await createAuthenticatedTestUser("breaker");
    const originalMode = serviceModes.search;
    (
      serviceModes as { search: "tavily" | "serper" | "brave" | "mock" }
    ).search = "tavily";
    const countSpy = vi
      .spyOn(cacheModule, "countRecentLiveSearches")
      .mockResolvedValueOnce(env.DAILY_LIVE_SEARCH_LIMIT);

    try {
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
      expect((await blocked.json()).error.code).toBe("DAILY_CAPACITY_REACHED");

      const [stillFull] = await db
        .select({ credits: users.credits })
        .from(users)
        .where(eq(users.id, user.userId));
      expect(stillFull?.credits).toBe(user.credits);
    } finally {
      countSpy.mockRestore();
      (serviceModes as { search: typeof originalMode }).search = originalMode;
    }
  });

  it("supports Spanish search requests with accented ingredients and localized errors", async () => {
    const blockedDiet = await postSearch(
      new Request("http://localhost:3000/api/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "accept-language": "es-ES,es;q=0.9",
          "x-forwarded-for": "198.51.100.188",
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
          "x-forwarded-for": "198.51.100.189",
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
