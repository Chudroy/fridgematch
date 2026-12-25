import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { env, serviceModes } from "@/env";
import { getApiMessages } from "@/lib/i18n/api-messages";
import { getLocaleFromHeaders } from "@/lib/i18n/locale";
import { getSessionUser } from "@/lib/session";
import {
  fulfillCreditPack,
  getActiveCreditPack,
  getStripeClient,
  hasUserClaimedTestTopUp,
  isStripeTestOrMockMode,
} from "@/lib/stripe";
import {
  AppError,
  ConflictError,
  UnauthorizedError,
  UpstreamServiceError,
  handleApiError,
} from "@/lib/errors";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const locale = getLocaleFromHeaders(request.headers);
  const apiMsg = getApiMessages(locale);

  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError(apiMsg.signInToBuyPack);
    }

    const isTestOrMock = isStripeTestOrMockMode();
    if (isTestOrMock && (await hasUserClaimedTestTopUp(user.id))) {
      throw new ConflictError(apiMsg.demoTopUpAlreadyClaimed);
    }

    const pack = getActiveCreditPack();
    const stripe = getStripeClient();

    // Real Stripe Checkout Session (Test or Live Mode depending on STRIPE_SECRET_KEY)
    if (stripe && serviceModes.stripe === "stripe") {
      try {
        const session = await stripe.checkout.sessions.create({
          mode: "payment",
          locale: locale === "es" ? "es" : "en",
          customer_email: user.email,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: pack.currency,
                unit_amount: pack.priceCents,
                product_data: {
                  name: apiMsg.packName(isTestOrMock, pack.credits),
                  description: apiMsg.packDescription(
                    isTestOrMock,
                    pack.credits
                  ),
                },
              },
            },
          ],
          metadata: {
            userId: user.id,
            packId: pack.id,
            credits: String(pack.credits),
          },
          success_url: `${env.NEXT_PUBLIC_APP_URL}/?checkout=success`,
          cancel_url: `${env.NEXT_PUBLIC_APP_URL}/?checkout=cancelled`,
        });

        logger.info(
          { userId: user.id, sessionId: session.id, packId: pack.id, locale },
          "Created Stripe Checkout session"
        );

        return NextResponse.json({
          mode: "stripe",
          sessionId: session.id,
          url: session.url,
        });
      } catch (err) {
        logger.error(
          { err, userId: user.id },
          "Stripe checkout creation failed"
        );
        throw new UpstreamServiceError("Stripe Checkout");
      }
    }

    if (!env.MOCK_MODE) {
      throw new AppError(apiMsg.billingUnavailable, 503, "BILLING_UNAVAILABLE");
    }

    // Mock Stripe Checkout fallback when STRIPE_SECRET_KEY is not configured in MOCK_MODE.
    // Still exercises the real transactional idempotency & credit top-up path in Postgres!
    const mockEventId = `evt_mock_${crypto.randomUUID()}`;
    const result = await fulfillCreditPack({
      eventId: mockEventId,
      eventType: "checkout.session.completed",
      userId: user.id,
      creditsToAdd: pack.credits,
      enforceSingleTestTopUp: true,
    });

    return NextResponse.json({
      mode: "mock",
      fulfilled: !result.alreadyProcessed,
      eventId: mockEventId,
      creditsAdded: result.creditsAdded,
      creditsRemaining: result.creditsRemaining,
    });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/checkout" }, locale);
  }
}
