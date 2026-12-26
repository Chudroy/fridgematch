import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { stripeEvents, users } from "@/db/schema";
import {
  fulfillCreditPack,
  getActiveCreditPack,
  isStripeTestOrMockMode,
} from "@/lib/stripe";
import {
  withEnvOverrides,
  withServiceModes,
} from "@/app/api/__tests__/test-helpers";

async function insertStripeUser(initialCredits = 5): Promise<string> {
  await ensureDbReady();
  const userId = `stripe-unit-${crypto.randomUUID()}`;
  await db.insert(users).values({
    id: userId,
    name: "Stripe Tester",
    email: `${userId}@example.com`,
    credits: initialCredits,
  });
  return userId;
}

async function getDbCredits(userId: string): Promise<number | undefined> {
  const [row] = await db
    .select({ credits: users.credits })
    .from(users)
    .where(eq(users.id, userId));
  return row?.credits;
}

describe("Stripe credit fulfillment and pack selection", () => {
  it("fulfills credits transactionally and ignores duplicate event IDs", async () => {
    const userId = await insertStripeUser(5);
    const eventId = `evt_test_${crypto.randomUUID()}`;

    const first = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId,
      creditsToAdd: 50,
    });
    expect(first).toEqual({
      alreadyProcessed: false,
      creditsAdded: 50,
      creditsRemaining: 55,
    });

    const duplicate = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId,
      creditsToAdd: 50,
    });
    expect(duplicate).toEqual({
      alreadyProcessed: true,
      creditsAdded: 0,
      creditsRemaining: null,
    });
    expect(await getDbCredits(userId)).toBe(55);
  });

  it("handles concurrent duplicate webhook deliveries idempotently", async () => {
    const userId = await insertStripeUser(5);
    const eventId = `evt_race_${crypto.randomUUID()}`;

    const [a, b] = await Promise.all([
      fulfillCreditPack({
        eventId,
        eventType: "checkout.session.completed",
        userId,
        creditsToAdd: 25,
      }),
      fulfillCreditPack({
        eventId,
        eventType: "checkout.session.completed",
        userId,
        creditsToAdd: 25,
      }),
    ]);

    const processed = [a, b].filter((r) => !r.alreadyProcessed);
    const skipped = [a, b].filter((r) => r.alreadyProcessed);
    expect(processed).toHaveLength(1);
    expect(skipped).toHaveLength(1);
    expect(processed[0]?.creditsAdded).toBe(25);
    expect(skipped[0]?.creditsAdded).toBe(0);
    expect(await getDbCredits(userId)).toBe(30);
  });

  it("enforces single top-up per user when enforceSingleTestTopUp is true and allows repeat purchases when false", async () => {
    const testUserId = await insertStripeUser(5);
    const firstTest = await fulfillCreditPack({
      eventId: `evt_demo_1_${crypto.randomUUID()}`,
      eventType: "checkout.session.completed",
      userId: testUserId,
      creditsToAdd: 10,
      enforceSingleTestTopUp: true,
    });
    expect(firstTest.alreadyProcessed).toBe(false);

    const secondTest = await fulfillCreditPack({
      eventId: `evt_demo_2_${crypto.randomUUID()}`,
      eventType: "checkout.session.completed",
      userId: testUserId,
      creditsToAdd: 10,
      enforceSingleTestTopUp: true,
    });
    expect(secondTest).toEqual({
      alreadyProcessed: true,
      creditsAdded: 0,
      creditsRemaining: null,
    });
    expect(await getDbCredits(testUserId)).toBe(15);

    const liveUserId = await insertStripeUser(5);
    await fulfillCreditPack({
      eventId: `evt_live_1_${crypto.randomUUID()}`,
      eventType: "checkout.session.completed",
      userId: liveUserId,
      creditsToAdd: 50,
      enforceSingleTestTopUp: false,
    });
    const secondLive = await fulfillCreditPack({
      eventId: `evt_live_2_${crypto.randomUUID()}`,
      eventType: "checkout.session.completed",
      userId: liveUserId,
      creditsToAdd: 50,
      enforceSingleTestTopUp: false,
    });
    expect(secondLive.alreadyProcessed).toBe(false);
    expect(await getDbCredits(liveUserId)).toBe(105);

    // Concurrent distinct-eventId test top-ups serialize and grant credits only once
    const raceTestUserId = await insertStripeUser(5);
    const [raceA, raceB] = await Promise.all([
      fulfillCreditPack({
        eventId: `evt_demo_race_a_${crypto.randomUUID()}`,
        eventType: "checkout.session.completed",
        userId: raceTestUserId,
        creditsToAdd: 10,
        enforceSingleTestTopUp: true,
      }),
      fulfillCreditPack({
        eventId: `evt_demo_race_b_${crypto.randomUUID()}`,
        eventType: "checkout.session.completed",
        userId: raceTestUserId,
        creditsToAdd: 10,
        enforceSingleTestTopUp: true,
      }),
    ]);
    expect([raceA, raceB].filter((r) => !r.alreadyProcessed)).toHaveLength(1);
    expect([raceA, raceB].filter((r) => r.alreadyProcessed)).toHaveLength(1);
    expect(await getDbCredits(raceTestUserId)).toBe(15);
  });

  it("records unknown-user fulfillment events idempotently with 0 credits and null userId", async () => {
    await ensureDbReady();
    const eventId = `evt_unknown_${crypto.randomUUID()}`;

    const first = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId: "nonexistent-user-id",
      creditsToAdd: 50,
    });
    expect(first).toEqual({
      alreadyProcessed: false,
      creditsAdded: 0,
      creditsRemaining: null,
    });

    const [row] = await db
      .select({
        userId: stripeEvents.userId,
        creditsAdded: stripeEvents.creditsAdded,
      })
      .from(stripeEvents)
      .where(eq(stripeEvents.eventId, eventId));
    expect(row).toEqual({ userId: null, creditsAdded: 0 });

    const replay = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId: "nonexistent-user-id",
      creditsToAdd: 50,
    });
    expect(replay).toEqual({
      alreadyProcessed: true,
      creditsAdded: 0,
      creditsRemaining: null,
    });
  });

  it("selects the 10-credit demo pack in mock or sk_test_ mode and the 50-credit Chef Pack in sk_live_ mode", async () => {
    await withServiceModes({ stripe: "mock" }, () => {
      expect(isStripeTestOrMockMode()).toBe(true);
      expect(getActiveCreditPack().credits).toBe(10);
    });

    await withServiceModes({ stripe: "stripe" }, async () => {
      await withEnvOverrides({ STRIPE_SECRET_KEY: "sk_test_123" }, () => {
        expect(isStripeTestOrMockMode()).toBe(true);
        expect(getActiveCreditPack().credits).toBe(10);
      });

      await withEnvOverrides({ STRIPE_SECRET_KEY: "sk_live_123" }, () => {
        expect(isStripeTestOrMockMode()).toBe(false);
        expect(getActiveCreditPack().credits).toBe(50);
      });
    });
  });
});
