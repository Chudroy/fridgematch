import { desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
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
import {
  FridgeMatchApp,
  type InitialAppData,
} from "@/components/fridgematch-app";

export const dynamic = "force-dynamic";

async function loadServerInitialData(): Promise<InitialAppData> {
  const isTestOrMock = isStripeTestOrMockMode();
  const fallback: InitialAppData = {
    user: null,
    rateLimit: null,
    savedRecipes: [],
    mockMode: env.MOCK_MODE,
    stripeTestMode: env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ?? false,
    testTopUpClaimed: false,
    packCredits: getActiveCreditPack().credits,
    services: serviceModes,
  };

  try {
    const reqHeaders = await headers();
    const user = await getSessionUser(reqHeaders);

    if (!user) {
      const rateLimit = await getAnonymousRateLimitStatus(
        extractClientIpFromHeaders(reqHeaders)
      );
      return { ...fallback, rateLimit };
    }

    await ensureDbReady();
    const [rows, testTopUpClaimed] = await Promise.all([
      db
        .select()
        .from(savedRecipes)
        .where(eq(savedRecipes.userId, user.id))
        .orderBy(desc(savedRecipes.createdAt)),
      isTestOrMock ? hasUserClaimedTestTopUp(user.id) : Promise.resolve(false),
    ]);

    return {
      ...fallback,
      user,
      testTopUpClaimed,
      savedRecipes: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  } catch {
    return fallback;
  }
}

export default async function HomePage() {
  const initialData = await loadServerInitialData();
  return <FridgeMatchApp initialData={initialData} />;
}
