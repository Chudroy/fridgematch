import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { env } from "@/env";
import {
  fulfillCreditPack,
  getActiveCreditPack,
  getStripeClient,
  isStripeTestOrMockMode,
} from "@/lib/stripe";
import { BadRequestError, handleApiError } from "@/lib/errors";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const stripe = getStripeClient();
    if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
      return NextResponse.json(
        {
          error: {
            code: "STRIPE_NOT_CONFIGURED",
            message:
              "Stripe webhook secret is not configured. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.",
          },
        },
        { status: 503 }
      );
    }

    // Read raw request body strictly for Stripe signature verification
    const rawBody = await request.text();
    const signature = request.headers.get("stripe-signature");

    if (!signature) {
      throw new BadRequestError("Missing stripe-signature header.");
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      logger.warn({ err }, "Stripe webhook signature verification failed");
      throw new BadRequestError("Invalid Stripe webhook signature.");
    }

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object;

      // Never grant credits on asynchronous payment methods before funds settle
      if (
        event.type === "checkout.session.completed" &&
        session.payment_status === "unpaid"
      ) {
        logger.info(
          { eventId: event.id, sessionId: session.id },
          "Deferring fulfillment for unpaid async checkout session"
        );
        return NextResponse.json({
          received: true,
          eventId: event.id,
          deferred: true,
        });
      }

      const userId = session.metadata?.userId;
      // Derive credit amount from server-side catalog instead of trusting unbounded metadata
      const creditsToAdd = getActiveCreditPack().credits;

      if (!userId) {
        logger.error(
          { eventId: event.id, sessionId: session.id },
          "Stripe checkout.session.completed missing userId metadata"
        );
        throw new BadRequestError(
          "Missing userId in checkout session metadata."
        );
      }

      const result = await fulfillCreditPack({
        eventId: event.id,
        eventType: event.type,
        userId,
        creditsToAdd,
        enforceSingleTestTopUp: isStripeTestOrMockMode(),
      });

      return NextResponse.json({
        received: true,
        eventId: event.id,
        alreadyProcessed: result.alreadyProcessed,
        creditsAdded: result.creditsAdded,
      });
    }

    logger.info(
      { eventId: event.id, type: event.type },
      "Ignored unhandled Stripe event"
    );
    return NextResponse.json({ received: true, ignored: true });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/webhooks/stripe" });
  }
}
