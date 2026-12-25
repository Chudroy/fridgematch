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
import { createAuthenticatedTestUser } from "@/app/api/__tests__/test-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("bootstrap helpers", () => {
  it("loads anonymous initial data with rate limit and empty saved recipes", async () => {
    const hdrs = new Headers({ "x-forwarded-for": "198.51.100.201" });
    const data = await loadServerInitialData(hdrs);

    expect(data.user).toBeNull();
    expect(data.savedRecipes).toEqual([]);
    expect(data.testTopUpClaimed).toBe(false);
    expect(data.rateLimit).toMatchObject({ limit: 3, remaining: 3 });

    const me = await loadMePayload(hdrs);
    expect(me.user).toBeNull();
    expect(me.rateLimit).toMatchObject({ limit: 3, remaining: 3 });
  });

  it("loads authenticated initial data including saved recipes sorted newest first", async () => {
    await ensureDbReady();
    const user = await createAuthenticatedTestUser("bootstrap");
    const recipeId = crypto.randomUUID();
    await db.insert(savedRecipes).values({
      id: recipeId,
      userId: user.userId,
      recipeUrl: `https://example.com/bootstrap-${recipeId}`,
      title: "Bootstrap Pasta",
      sourceDomain: "example.com",
      rating: 4.9,
      cookTime: "20 mins",
      matchedIngredients: ["pasta"],
      missingIngredients: ["basil"],
    });

    const hdrs = new Headers({ cookie: user.cookieHeader });
    const listed = await listSavedRecipesForUser(user.userId);
    expect(listed.some((r) => r.id === recipeId)).toBe(true);

    const data = await loadServerInitialData(hdrs);
    expect(data.user?.id).toBe(user.userId);
    expect(data.rateLimit).toBeNull();
    expect(data.savedRecipes.some((r) => r.id === recipeId)).toBe(true);
    expect(data.testTopUpClaimed).toBe(false);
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
