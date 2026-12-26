import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
import {
  listSavedRecipesForUser,
  loadMePayload,
  loadServerInitialData,
} from "@/lib/bootstrap";
import * as sessionModule from "@/lib/session";
import { fulfillCreditPack } from "@/lib/stripe";
import {
  createAuthenticatedTestUser,
  createUniqueTestIp,
  withEnvOverrides,
  withServiceModes,
} from "@/app/api/__tests__/test-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("bootstrap helpers", () => {
  it("loads anonymous initial data with rate limit and empty saved recipes", async () => {
    const hdrs = new Headers({ "x-forwarded-for": createUniqueTestIp() });
    const data = await loadServerInitialData(hdrs);

    expect(data.user).toBeNull();
    expect(data.savedRecipes).toEqual([]);
    expect(data.testTopUpClaimed).toBe(false);
    expect(data.rateLimit).toMatchObject({ limit: 3, remaining: 3 });

    const me = await loadMePayload(hdrs);
    expect(me.user).toBeNull();
    expect(me.rateLimit).toMatchObject({ limit: 3, remaining: 3 });
  });

  it("loads authenticated initial data with saved recipes sorted newest first, isolated per user, and reflects testTopUpClaimed", async () => {
    await ensureDbReady();
    const user = await createAuthenticatedTestUser("bootstrap-owner");
    const otherUser = await createAuthenticatedTestUser("bootstrap-other");

    const olderId = crypto.randomUUID();
    const newerId = crypto.randomUUID();
    const otherId = crypto.randomUUID();

    await db.insert(savedRecipes).values([
      {
        id: olderId,
        userId: user.userId,
        recipeUrl: `https://example.com/bootstrap-older-${olderId}`,
        title: "Older Pasta",
        sourceDomain: "example.com",
        rating: 4.5,
        cookTime: "20 mins",
        matchedIngredients: ["pasta"],
        missingIngredients: ["basil"],
        createdAt: new Date("2026-01-01T10:00:00.000Z"),
      },
      {
        id: newerId,
        userId: user.userId,
        recipeUrl: `https://example.com/bootstrap-newer-${newerId}`,
        title: "Newer Soup",
        sourceDomain: "example.com",
        rating: 4.9,
        cookTime: "15 mins",
        matchedIngredients: ["tomatoes"],
        missingIngredients: [],
        createdAt: new Date("2026-01-02T10:00:00.000Z"),
      },
      {
        id: otherId,
        userId: otherUser.userId,
        recipeUrl: `https://example.com/bootstrap-other-${otherId}`,
        title: "Other User Recipe",
        sourceDomain: "example.com",
        rating: 5.0,
        cookTime: "10 mins",
        matchedIngredients: ["eggs"],
        missingIngredients: [],
        createdAt: new Date("2026-01-03T10:00:00.000Z"),
      },
    ]);

    const hdrs = new Headers({ cookie: user.cookieHeader });
    const listed = await listSavedRecipesForUser(user.userId);
    expect(listed.map((r) => r.id)).toEqual([newerId, olderId]);

    const initialBeforeTopUp = await loadServerInitialData(hdrs);
    expect(initialBeforeTopUp.user?.id).toBe(user.userId);
    expect(initialBeforeTopUp.rateLimit).toBeNull();
    expect(initialBeforeTopUp.savedRecipes.map((r) => r.id)).toEqual([
      newerId,
      olderId,
    ]);
    expect(initialBeforeTopUp.testTopUpClaimed).toBe(false);

    await fulfillCreditPack({
      eventId: `evt_bootstrap_${crypto.randomUUID()}`,
      eventType: "checkout.session.completed",
      userId: user.userId,
      creditsToAdd: 10,
      enforceSingleTestTopUp: true,
    });

    const initialAfterTopUp = await loadServerInitialData(hdrs);
    expect(initialAfterTopUp.testTopUpClaimed).toBe(true);
    const meAfterTopUp = await loadMePayload(hdrs);
    expect(meAfterTopUp.testTopUpClaimed).toBe(true);
    expect(meAfterTopUp.user?.credits).toBe(user.credits + 10);

    // Live Stripe mode never locks repeat purchases even when stripe_events rows exist
    await withServiceModes({ stripe: "stripe" }, async () => {
      await withEnvOverrides({ STRIPE_SECRET_KEY: "sk_live_123" }, async () => {
        const liveInitial = await loadServerInitialData(hdrs);
        expect(liveInitial.testTopUpClaimed).toBe(false);
        expect(liveInitial.packCredits).toBe(50);

        const liveMe = await loadMePayload(hdrs);
        expect(liveMe.testTopUpClaimed).toBe(false);
        expect(liveMe.packCredits).toBe(50);
      });
    });
  });

  it("falls back safely when session lookup throws during SSR bootstrap", async () => {
    vi.spyOn(sessionModule, "getSessionUser").mockRejectedValueOnce(
      new Error("DB down")
    );
    const data = await loadServerInitialData(new Headers());

    expect(data.user).toBeNull();
    expect(data.rateLimit).toBeNull();
    expect(data.savedRecipes).toEqual([]);
    expect(data.testTopUpClaimed).toBe(false);
  });
});
