import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { searchCache, users } from "@/db/schema";
import { deductSearchCredit, refundSearchCredit } from "@/lib/credits";
import { PaymentRequiredError } from "@/lib/errors";
import {
  countRecentLiveSearches,
  getCachedSearch,
  setCachedSearch,
} from "@/lib/search/cache";
import { normalizeSearchInput } from "@/lib/search/normalize";

async function insertCreditUser(credits: number): Promise<string> {
  await ensureDbReady();
  const userId = `credit-user-${crypto.randomUUID()}`;
  await db.insert(users).values({
    id: userId,
    name: "Credit Tester",
    email: `${userId}@example.com`,
    credits,
  });
  return userId;
}

describe("credits and cache", () => {
  it("deducts search credits atomically and rejects when credits reach 0", async () => {
    const userId = await insertCreditUser(1);

    const remaining = await deductSearchCredit(userId);
    expect(remaining).toBe(0);

    await expect(deductSearchCredit(userId)).rejects.toBeInstanceOf(
      PaymentRequiredError
    );
  });

  it("prevents concurrent double-spend when only 1 credit remains", async () => {
    const userId = await insertCreditUser(1);

    const results = await Promise.allSettled([
      deductSearchCredit(userId),
      deductSearchCredit(userId),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(fulfilled[0]?.value).toBe(0);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(PaymentRequiredError);

    const [row] = await db
      .select({ credits: users.credits })
      .from(users)
      .where(eq(users.id, userId));
    expect(row?.credits).toBe(0);
  });

  it("refunds search credit for an existing user and returns null for unknown user", async () => {
    const userId = await insertCreditUser(2);

    const refunded = await refundSearchCredit(userId);
    expect(refunded).toBe(3);

    const missing = await refundSearchCredit("nonexistent-user-id");
    expect(missing).toBeNull();
  });

  it("writes through and hits Postgres search_cache with hitCount increment", async () => {
    const uniqueIng = `cache-hit-${crypto.randomUUID().slice(0, 8)}`;
    const norm = normalizeSearchInput(
      [uniqueIng, "chickpeas", "tomatoes"],
      ["Vegan"]
    );

    await setCachedSearch({
      cacheKey: norm.cacheKey,
      normalizedIngredients: norm.ingredients,
      dietaryFilters: norm.dietaryFilters,
      sourceProvider: "mock",
      aiProvider: "mock",
      results: [
        {
          title: "Cached Skillet",
          url: "https://minimalistbaker.com/test",
          sourceDomain: "minimalistbaker.com",
          rating: 4.9,
          cookTime: "25 mins",
          matchedIngredients: [uniqueIng, "chickpeas", "tomatoes"],
          missingIngredients: ["cumin"],
        },
      ],
    });

    const hit1 = await getCachedSearch(norm.cacheKey);
    expect(hit1).not.toBeNull();
    expect(hit1?.hitCount).toBe(1);
    expect(hit1?.results[0]?.title).toBe("Cached Skillet");

    const hit2 = await getCachedSearch(norm.cacheKey);
    expect(hit2?.hitCount).toBe(2);
  });

  it("treats expired search_cache rows as cache misses and supports upsert overwrite", async () => {
    await ensureDbReady();
    const uniqueIng = `expired-${crypto.randomUUID().slice(0, 8)}`;
    const norm = normalizeSearchInput([uniqueIng], []);

    await db.insert(searchCache).values({
      cacheKey: norm.cacheKey,
      normalizedIngredients: norm.ingredients,
      dietaryFilters: norm.dietaryFilters,
      results: [],
      sourceProvider: "mock",
      aiProvider: "mock",
      hitCount: 0,
      createdAt: new Date(Date.now() - 86_400_000 * 10),
      expiresAt: new Date(Date.now() - 1_000),
    });

    const miss = await getCachedSearch(norm.cacheKey);
    expect(miss).toBeNull();

    await setCachedSearch({
      cacheKey: norm.cacheKey,
      normalizedIngredients: norm.ingredients,
      dietaryFilters: norm.dietaryFilters,
      sourceProvider: "tavily",
      aiProvider: "openai",
      results: [
        {
          title: "Fresh Recipe",
          url: "https://example.com/fresh",
          sourceDomain: "example.com",
          rating: 4.8,
          cookTime: "15 mins",
          matchedIngredients: [uniqueIng],
          missingIngredients: [],
        },
      ],
    });

    const hit = await getCachedSearch(norm.cacheKey);
    expect(hit).not.toBeNull();
    expect(hit?.sourceProvider).toBe("tavily");
    expect(hit?.results[0]?.title).toBe("Fresh Recipe");
  });

  it("countRecentLiveSearches counts only non-mock rows inside the requested time window", async () => {
    await ensureDbReady();
    const before = await countRecentLiveSearches();
    const prefix = crypto.randomUUID().slice(0, 8);
    const now = Date.now();

    const liveRecent = normalizeSearchInput([`live-recent-${prefix}`], []);
    const mockRecent = normalizeSearchInput([`mock-recent-${prefix}`], []);
    const liveExpired = normalizeSearchInput([`live-old-${prefix}`], []);

    const insertedKeys = [
      liveRecent.cacheKey,
      mockRecent.cacheKey,
      liveExpired.cacheKey,
    ];

    await db.insert(searchCache).values([
      {
        cacheKey: liveRecent.cacheKey,
        normalizedIngredients: liveRecent.ingredients,
        dietaryFilters: [],
        results: [],
        sourceProvider: "tavily",
        aiProvider: "openai",
        hitCount: 0,
        createdAt: new Date(now - 60_000),
        expiresAt: new Date(now + 86_400_000),
      },
      {
        cacheKey: mockRecent.cacheKey,
        normalizedIngredients: mockRecent.ingredients,
        dietaryFilters: [],
        results: [],
        sourceProvider: "mock",
        aiProvider: "mock",
        hitCount: 0,
        createdAt: new Date(now - 60_000),
        expiresAt: new Date(now + 86_400_000),
      },
      {
        cacheKey: liveExpired.cacheKey,
        normalizedIngredients: liveExpired.ingredients,
        dietaryFilters: [],
        results: [],
        sourceProvider: "tavily",
        aiProvider: "openai",
        hitCount: 0,
        createdAt: new Date(now - 48 * 60 * 60 * 1000),
        expiresAt: new Date(now + 86_400_000),
      },
    ]);

    try {
      const after = await countRecentLiveSearches();
      expect(after - before).toBe(1);
    } finally {
      await db
        .delete(searchCache)
        .where(inArray(searchCache.cacheKey, insertedKeys));
    }
  });
});
