import crypto from "crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { users } from "@/db/schema";
import { normalizeSearchInput } from "@/lib/search/normalize";
import { rankRecipes } from "@/lib/search/extract-recipes";
import { getCachedSearch, setCachedSearch } from "@/lib/search/cache";
import { consumeAnonymousRateLimit } from "@/lib/rate-limit";
import { fulfillCreditPack } from "@/lib/stripe";
import { deductSearchCredit } from "@/lib/credits";
import { PaymentRequiredError, RateLimitError } from "@/lib/errors";

describe("FridgeMatch Core Production Invariants", () => {
  it("normalizes ingredients and produces identical SHA-256 cache keys regardless of order or casing", () => {
    const a = normalizeSearchInput(
      ["  Tomatoes", "Spinach ", "CHICKPEAS", "spinach"],
      ["Vegan", "Gluten-Free"]
    );
    const b = normalizeSearchInput(
      ["chickpeas", "tomatoes", "spinach"],
      ["Gluten-Free", "Vegan"]
    );
    const c = normalizeSearchInput(["chickpeas", "tomatoes", "spinach"], []);

    expect(a.ingredients).toEqual(["chickpeas", "spinach", "tomatoes"]);
    expect(a.dietaryFilters).toEqual(["Gluten-Free", "Vegan"]);
    expect(a.cacheKey).toBe(b.cacheKey);
    expect(a.cacheKey).toMatch(/^[a-f0-9]{64}$/);
    expect(a.cacheKey).not.toBe(c.cacheKey);
  });

  it("ranks recipes with fewest missing ingredients first, then highest match ratio and rating", () => {
    const ranked = rankRecipes([
      {
        title: "Missing Three",
        url: "https://example.com/3",
        sourceDomain: "example.com",
        rating: 5.0,
        cookTime: "20 mins",
        matchedIngredients: ["spinach"],
        missingIngredients: ["a", "b", "c"],
      },
      {
        title: "Missing One Lower Rating",
        url: "https://example.com/1-low",
        sourceDomain: "example.com",
        rating: 4.5,
        cookTime: "20 mins",
        matchedIngredients: ["spinach", "tomatoes"],
        missingIngredients: ["garlic"],
      },
      {
        title: "Missing One Higher Rating",
        url: "https://example.com/1-high",
        sourceDomain: "example.com",
        rating: 4.9,
        cookTime: "20 mins",
        matchedIngredients: ["spinach", "tomatoes"],
        missingIngredients: ["garlic"],
      },
    ]);

    expect(ranked.map((r) => r.title)).toEqual([
      "Missing One Higher Rating",
      "Missing One Lower Rating",
      "Missing Three",
    ]);
  });

  it("writes through and hits Postgres search_cache with hitCount increment", async () => {
    const norm = normalizeSearchInput(["spinach", "chickpeas", "tomatoes"], ["Vegan"]);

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
    expect(hit1!.hitCount).toBe(1);
    expect(hit1!.results[0].title).toBe("Cached Skillet");

    const hit2 = await getCachedSearch(norm.cacheKey);
    expect(hit2!.hitCount).toBe(2);
  });

  it("enforces anonymous sliding-window rate limiting (3 / 24h) and throws 429 with resetAt", async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;

    const r1 = await consumeAnonymousRateLimit(ip);
    expect(r1.remaining).toBe(2);
    const r2 = await consumeAnonymousRateLimit(ip);
    expect(r2.remaining).toBe(1);
    const r3 = await consumeAnonymousRateLimit(ip);
    expect(r3.remaining).toBe(0);

    await expect(consumeAnonymousRateLimit(ip)).rejects.toBeInstanceOf(
      RateLimitError
    );
  });

  it("fulfills Stripe credits transactionally and ignores duplicate event IDs", async () => {
    await ensureDbReady();
    const userId = `test-user-${crypto.randomUUID()}`;
    await db.insert(users).values({
      id: userId,
      name: "Stripe Tester",
      email: `${userId}@example.com`,
      credits: 5,
    });

    const eventId = `evt_test_${crypto.randomUUID()}`;

    const first = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId,
      creditsToAdd: 50,
    });
    expect(first.alreadyProcessed).toBe(false);
    expect(first.creditsAdded).toBe(50);
    expect(first.creditsRemaining).toBe(55);

    // Replay same Stripe webhook event -> idempotency guard prevents double-crediting
    const duplicate = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId,
      creditsToAdd: 50,
    });
    expect(duplicate.alreadyProcessed).toBe(true);
    expect(duplicate.creditsAdded).toBe(0);

    const [row] = await db
      .select({ credits: users.credits })
      .from(users)
      .where(eq(users.id, userId));
    expect(row.credits).toBe(55);
  });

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
});
