import crypto from "crypto";
import { NextResponse } from "next/server";
import { env, serviceModes } from "@/env";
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
  try {
    const user = await getSessionUser(request.headers);
    if (!user) {
      throw new UnauthorizedError("Sign in to purchase the Chef Pack.");
    }

    const isTestOrMock = isStripeTestOrMockMode();
    if (isTestOrMock && (await hasUserClaimedTestTopUp(user.id))) {
      throw new ConflictError(
        "You have already claimed the one-time demo top-up for this account."
      );
    }

    const pack = getActiveCreditPack();
    const stripe = getStripeClient();

    // Real Stripe Checkout Session (Test or Live Mode depending on STRIPE_SECRET_KEY)
    if (stripe && serviceModes.stripe === "stripe") {
      try {
        const session = await stripe.checkout.sessions.create({
          mode: "payment",
          customer_email: user.email,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: pack.currency,
                unit_amount: pack.priceCents,
                product_data: {
                  name: `${pack.name} (${pack.credits} Credits)`,
                  description: pack.description,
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
          { userId: user.id, sessionId: session.id, packId: pack.id },
          "Created Stripe Checkout session"
        );

        return NextResponse.json({
          mode: "stripe",
          sessionId: session.id,
          url: session.url,
        });
      } catch (err) {
        logger.error({ err, userId: user.id }, "Stripe checkout creation failed");
        throw new UpstreamServiceError("Stripe Checkout");
      }
    }

    if (!env.MOCK_MODE) {
      throw new AppError(
        "Billing is temporarily unavailable.",
        503,
        "BILLING_UNAVAILABLE"
      );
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
    return handleApiError(err, { route: "POST /api/checkout" });
  }
}
