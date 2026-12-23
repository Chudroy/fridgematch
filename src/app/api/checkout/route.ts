import crypto from "crypto";
import { NextResponse } from "next/server";
import { env, serviceModes } from "@/env";
import { getSessionUser } from "@/lib/session";
import { CHEF_PACK, fulfillCreditPack, getStripeClient } from "@/lib/stripe";
import {
  AppError,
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
                currency: CHEF_PACK.currency,
                unit_amount: CHEF_PACK.priceCents,
                product_data: {
                  name: `${CHEF_PACK.name} (${CHEF_PACK.credits} Credits)`,
                  description: CHEF_PACK.description,
                },
              },
            },
          ],
          metadata: {
            userId: user.id,
            packId: CHEF_PACK.id,
            credits: String(CHEF_PACK.credits),
          },
          success_url: `${env.NEXT_PUBLIC_APP_URL}/?checkout=success`,
          cancel_url: `${env.NEXT_PUBLIC_APP_URL}/?checkout=cancelled`,
        });

        logger.info(
          { userId: user.id, sessionId: session.id },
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
      creditsToAdd: CHEF_PACK.credits,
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
