import { desc, eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
import { env, serviceModes } from "@/env";
import {
  extractClientIpFromHeaders,
  getAnonymousRateLimitStatus,
} from "@/lib/rate-limit";
import { getSessionUser } from "@/lib/session";
import {
  getActiveCreditPack,
  hasUserClaimedTestTopUp,
  isStripeTestOrMockMode,
} from "@/lib/stripe";
import type {
  InitialAppData,
  MeResponse,
  SavedRecipeRecord,
} from "@/lib/types";

export async function listSavedRecipesForUser(
  userId: string
): Promise<SavedRecipeRecord[]> {
  await ensureDbReady();
  const rows = await db
    .select()
    .from(savedRecipes)
    .where(eq(savedRecipes.userId, userId))
    .orderBy(desc(savedRecipes.createdAt));

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));
}

function buildBaseBootstrapPayload(): Omit<
  MeResponse,
  "user" | "rateLimit" | "testTopUpClaimed"
> {
  return {
    mockMode: env.MOCK_MODE,
    stripeTestMode: env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ?? false,
    packCredits: getActiveCreditPack().credits,
    services: serviceModes,
  };
}

export async function loadMePayload(
  requestHeaders: Headers
): Promise<MeResponse> {
  const user = await getSessionUser(requestHeaders);
  const rateLimit = user
    ? null
    : await getAnonymousRateLimitStatus(
        extractClientIpFromHeaders(requestHeaders)
      );
  const isTestOrMock = isStripeTestOrMockMode();
  const testTopUpClaimed =
    user && isTestOrMock ? await hasUserClaimedTestTopUp(user.id) : false;

  return {
    ...buildBaseBootstrapPayload(),
    user,
    rateLimit,
    testTopUpClaimed,
  };
}

export async function loadServerInitialData(
  requestHeaders: Headers
): Promise<InitialAppData> {
  const isTestOrMock = isStripeTestOrMockMode();
  const fallback: InitialAppData = {
    ...buildBaseBootstrapPayload(),
    user: null,
    rateLimit: null,
    savedRecipes: [],
    testTopUpClaimed: false,
  };

  try {
    const user = await getSessionUser(requestHeaders);

    if (!user) {
      const rateLimit = await getAnonymousRateLimitStatus(
        extractClientIpFromHeaders(requestHeaders)
      );
      return { ...fallback, rateLimit };
    }

    const [saved, testTopUpClaimed] = await Promise.all([
      listSavedRecipesForUser(user.id),
      isTestOrMock ? hasUserClaimedTestTopUp(user.id) : Promise.resolve(false),
    ]);

    return {
      ...fallback,
      user,
      testTopUpClaimed,
      savedRecipes: saved,
    };
  } catch {
    return fallback;
  }
}
