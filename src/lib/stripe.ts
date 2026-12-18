import Stripe from "stripe";
import { eq, sql } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { stripeEvents, users } from "@/db/schema";
import { env, serviceModes } from "@/env";
import { logger } from "@/lib/logger";

export const CHEF_PACK = {
  id: "chef_pack_50",
  name: "Chef Pack",
  description: "50 live FridgeMatch recipe searches (cached repeats are always free)",
  credits: 50,
  priceCents: 500,
  currency: "usd",
} as const;

let stripeClient: Stripe | null = null;

export function getStripeClient(): Stripe | null {
  if (serviceModes.stripe !== "stripe" || !env.STRIPE_SECRET_KEY) {
    return null;
  }
  if (!stripeClient) {
    stripeClient = new Stripe(env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

export interface FulfillCreditPackResult {
  alreadyProcessed: boolean;
  creditsAdded: number;
  creditsRemaining: number | null;
}

/**
 * Atomically records a Stripe event ID in `stripe_events` (idempotency guard)
 * and increments `users.credits` inside a single PostgreSQL transaction.
 */
export async function fulfillCreditPack(params: {
  eventId: string;
  eventType: string;
  userId: string;
  creditsToAdd: number;
}): Promise<FulfillCreditPackResult> {
  await ensureDbReady();

  return await db.transaction(async (tx) => {
    const insertedEvents = await tx
      .insert(stripeEvents)
      .values({
        eventId: params.eventId,
        eventType: params.eventType,
        userId: params.userId,
        creditsAdded: params.creditsToAdd,
      })
      .onConflictDoNothing({ target: stripeEvents.eventId })
      .returning({ eventId: stripeEvents.eventId });

    if (insertedEvents.length === 0) {
      logger.info(
        { eventId: params.eventId, userId: params.userId },
        "Duplicate Stripe event ignored by idempotency guard"
      );
      return {
        alreadyProcessed: true,
        creditsAdded: 0,
        creditsRemaining: null,
      };
    }

    const [updatedUser] = await tx
      .update(users)
      .set({
        credits: sql`${users.credits} + ${params.creditsToAdd}`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, params.userId))
      .returning({ credits: users.credits });

    logger.info(
      {
        eventId: params.eventId,
        userId: params.userId,
        creditsAdded: params.creditsToAdd,
        creditsRemaining: updatedUser?.credits ?? null,
      },
      "Fulfilled Stripe Chef Pack credits inside Postgres transaction"
    );

    return {
      alreadyProcessed: false,
      creditsAdded: params.creditsToAdd,
      creditsRemaining: updatedUser?.credits ?? null,
    };
  });
}
