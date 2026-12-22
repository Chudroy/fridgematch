import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { db, ensureDbReady } from "@/db";
import { searchCache, users } from "@/db/schema";
import { refundSearchCredit } from "@/lib/credits";
import { getCachedSearch, setCachedSearch } from "@/lib/search/cache";
import { normalizeSearchInput } from "@/lib/search/normalize";

describe("credits and cache edge cases", () => {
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
    expect(hit?.results[0].title).toBe("Fresh Recipe");
  });
});
