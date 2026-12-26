import Stripe from "stripe";
import { eq, sql } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { stripeEvents, users } from "@/db/schema";
import { env, serviceModes } from "@/env";
import { logger } from "@/lib/logger";

const CHEF_PACK = {
  id: "chef_pack_50",
  name: "Chef Pack",
  description:
    "50 live FridgeMatch recipe searches (cached repeats are always free)",
  credits: 50,
  priceCents: 500,
  currency: "usd",
} as const;

export const TEST_CHEF_PACK = {
  id: "chef_pack_demo_10",
  name: "Chef Pack (Demo)",
  description:
    "10 live FridgeMatch recipe searches (one-time test top-up per account)",
  credits: 10,
  priceCents: 500,
  currency: "usd",
} as const;

type CreditPack = typeof CHEF_PACK | typeof TEST_CHEF_PACK;

export function isStripeTestOrMockMode(): boolean {
  if (serviceModes.stripe === "mock") {
    return true;
  }
  return Boolean(env.STRIPE_SECRET_KEY?.startsWith("sk_test_"));
}

export function getActiveCreditPack(): CreditPack {
  return isStripeTestOrMockMode() ? TEST_CHEF_PACK : CHEF_PACK;
}

export async function hasUserClaimedTestTopUp(
  userId: string
): Promise<boolean> {
  await ensureDbReady();
  const [existing] = await db
    .select({ eventId: stripeEvents.eventId })
    .from(stripeEvents)
    .where(eq(stripeEvents.userId, userId))
    .limit(1);

  return Boolean(existing);
}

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

interface FulfillCreditPackResult {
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
  enforceSingleTestTopUp?: boolean;
}): Promise<FulfillCreditPackResult> {
  await ensureDbReady();

  return db.transaction(async (tx) => {
    // Lock the user row (when present) so concurrent top-ups for the same user
    // serialize cleanly, and avoid FK violations if the account was deleted.
    const [existingUser] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, params.userId))
      .for("update")
      .limit(1);

    if (!existingUser) {
      const insertedOrphan = await tx
        .insert(stripeEvents)
        .values({
          eventId: params.eventId,
          eventType: params.eventType,
          userId: null,
          creditsAdded: 0,
        })
        .onConflictDoNothing({ target: stripeEvents.eventId })
        .returning({ eventId: stripeEvents.eventId });

      logger.warn(
        { eventId: params.eventId, userId: params.userId },
        "Stripe fulfillment target user not found; recorded event without granting credits"
      );

      return {
        alreadyProcessed: insertedOrphan.length === 0,
        creditsAdded: 0,
        creditsRemaining: null,
      };
    }

    if (params.enforceSingleTestTopUp) {
      const [priorClaim] = await tx
        .select({ eventId: stripeEvents.eventId })
        .from(stripeEvents)
        .where(eq(stripeEvents.userId, params.userId))
        .limit(1);

      if (priorClaim) {
        logger.info(
          { eventId: params.eventId, userId: params.userId },
          "Ignoring duplicate test-mode top-up for user who already claimed demo credits"
        );
        return {
          alreadyProcessed: true,
          creditsAdded: 0,
          creditsRemaining: null,
        };
      }
    }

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
