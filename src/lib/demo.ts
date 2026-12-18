import crypto from "crypto";
import { eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { savedRecipes, users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { runtimeSecrets } from "@/env";
import type { DietaryFilter } from "@/lib/types";

export const DEMO_USER_EMAIL = "demo@fridgematch.app";
export const DEMO_USER_NAME = "Demo Chef";
export const DEMO_MIN_CREDITS = 15;

export const DEMO_SAMPLE_INGREDIENTS = [
  "spinach",
  "chickpeas",
  "tomatoes",
  "garlic",
  "olive oil",
];

export const DEMO_SAMPLE_FILTERS: DietaryFilter[] = ["Vegan"];

function getDemoPassword(): string {
  return crypto
    .createHmac("sha256", runtimeSecrets.betterAuthSecret)
    .update("fridgematch-demo-user-v1")
    .digest("hex");
}

/**
 * Ensures the reviewer demo user exists in Postgres with `is_demo = true`,
 * at least `DEMO_MIN_CREDITS` credits, and a sample bookmarked recipe.
 */
export async function ensureDemoUser(): Promise<{
  id: string;
  email: string;
  name: string;
  credits: number;
  password: string;
}> {
  await ensureDbReady();
  const password = getDemoPassword();

  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, DEMO_USER_EMAIL))
    .limit(1);

  let userId: string;
  let credits: number;

  if (!existing) {
    const created = await auth.api.signUpEmail({
      body: {
        email: DEMO_USER_EMAIL,
        password,
        name: DEMO_USER_NAME,
      },
    });
    userId = created.user.id;
    credits = DEMO_MIN_CREDITS;

    await db
      .update(users)
      .set({
        isDemo: true,
        credits: DEMO_MIN_CREDITS,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  } else {
    userId = existing.id;
    credits = Math.max(existing.credits, DEMO_MIN_CREDITS);

    if (!existing.isDemo || existing.credits < DEMO_MIN_CREDITS) {
      await db
        .update(users)
        .set({
          isDemo: true,
          credits,
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    }
  }

  // Seed one sample saved recipe for the demo reviewer if their saved list is empty
  const existingSaved = await db
    .select({ id: savedRecipes.id })
    .from(savedRecipes)
    .where(eq(savedRecipes.userId, userId))
    .limit(1);

  if (existingSaved.length === 0) {
    await db
      .insert(savedRecipes)
      .values({
        id: crypto.randomUUID(),
        userId,
        recipeUrl:
          "https://minimalistbaker.com/moroccan-spiced-chickpea-spinach-skillet/",
        title: "Warm Moroccan Chickpea, Spinach & Tomato Skillet",
        sourceDomain: "minimalistbaker.com",
        rating: 4.9,
        cookTime: "25 mins",
        matchedIngredients: [
          "chickpeas",
          "spinach",
          "tomatoes",
          "garlic",
          "olive oil",
        ],
        missingIngredients: ["cumin"],
      })
      .onConflictDoNothing();
  }

  return {
    id: userId,
    email: DEMO_USER_EMAIL,
    name: DEMO_USER_NAME,
    credits,
    password,
  };
}
