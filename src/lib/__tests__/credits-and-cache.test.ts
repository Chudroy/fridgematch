import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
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

describe("credits and cache", () => {
  it("deducts search credits atomically and rejects when credits reach 0", async () => {
    await ensureDbReady();
    const userId = `credit-user-${crypto.randomUUID()}`;
    await db.insert(users).values({
      id: userId,
      name: "Credit Tester",
      email: `${userId}@example.com`,
      credits: 1,
    });

    const remaining = await deductSearchCredit(userId);
    expect(remaining).toBe(0);

    await expect(deductSearchCredit(userId)).rejects.toBeInstanceOf(
      PaymentRequiredError
    );
  });

  it("refunds search credit for an existing user and returns null for unknown user", async () => {
    await ensureDbReady();
    const userId = `refund-user-${crypto.randomUUID()}`;
    await db.insert(users).values({
      id: userId,
      name: "Refund Tester",
      email: `${userId}@example.com`,
      credits: 2,
    });

    const refunded = await refundSearchCredit(userId);
    expect(refunded).toBe(3);

    const missing = await refundSearchCredit("nonexistent-user-id");
    expect(missing).toBeNull();
  });

  it("writes through and hits Postgres search_cache with hitCount increment", async () => {
    const norm = normalizeSearchInput(
      ["spinach", "chickpeas", "tomatoes"],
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
          matchedIngredients: ["spinach", "chickpeas", "tomatoes"],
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
    const norm = normalizeSearchInput(["expired-ingredient"], []);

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
          matchedIngredients: ["expired-ingredient"],
          missingIngredients: [],
        },
      ],
    });

    const hit = await getCachedSearch(norm.cacheKey);
    expect(hit).not.toBeNull();
    expect(hit?.sourceProvider).toBe("tavily");
    expect(hit?.results[0]?.title).toBe("Fresh Recipe");

    // Recent live search counter includes non-mock rows created in the last 24h
    const recentLive = await countRecentLiveSearches();
    expect(recentLive).toBeGreaterThanOrEqual(1);
  });
});
