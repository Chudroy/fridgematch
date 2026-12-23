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
  FridgeMatchApp,
  type InitialAppData,
} from "@/components/fridgematch-app";

export const dynamic = "force-dynamic";

async function loadServerInitialData(): Promise<InitialAppData> {
  const fallback: InitialAppData = {
    user: null,
    rateLimit: null,
    savedRecipes: [],
    mockMode: env.MOCK_MODE,
    stripeTestMode: env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ?? false,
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
    const rows = await db
      .select()
      .from(savedRecipes)
      .where(eq(savedRecipes.userId, user.id))
      .orderBy(desc(savedRecipes.createdAt));

    return {
      ...fallback,
      user,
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
