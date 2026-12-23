import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import {
  extractClientIp,
  getAnonymousRateLimitStatus,
} from "@/lib/rate-limit";
import {
  getActiveCreditPack,
  hasUserClaimedTestTopUp,
  isStripeTestOrMockMode,
} from "@/lib/stripe";
import { env, serviceModes } from "@/env";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await getSessionUser(request.headers);
    const rateLimit = user
      ? null
      : await getAnonymousRateLimitStatus(extractClientIp(request));
    const isTestOrMock = isStripeTestOrMockMode();
    const testTopUpClaimed =
      user && isTestOrMock ? await hasUserClaimedTestTopUp(user.id) : false;

    return NextResponse.json({
      user,
      rateLimit,
      mockMode: env.MOCK_MODE,
      stripeTestMode: env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ?? false,
      testTopUpClaimed,
      packCredits: getActiveCreditPack().credits,
      services: serviceModes,
    });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/me" });
  }
}
