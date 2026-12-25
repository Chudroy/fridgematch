import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { users } from "@/db/schema";
import { fulfillCreditPack } from "@/lib/stripe";

describe("Stripe credit fulfillment", () => {
  it("fulfills credits transactionally and ignores duplicate event IDs", async () => {
    await ensureDbReady();
    const userId = `test-user-${crypto.randomUUID()}`;
    await db.insert(users).values({
      id: userId,
      name: "Stripe Tester",
      email: `${userId}@example.com`,
      credits: 5,
    });

    const eventId = `evt_test_${crypto.randomUUID()}`;

    const first = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId,
      creditsToAdd: 50,
    });
    expect(first.alreadyProcessed).toBe(false);
    expect(first.creditsAdded).toBe(50);
    expect(first.creditsRemaining).toBe(55);

    const duplicate = await fulfillCreditPack({
      eventId,
      eventType: "checkout.session.completed",
      userId,
      creditsToAdd: 50,
    });
    expect(duplicate.alreadyProcessed).toBe(true);
    expect(duplicate.creditsAdded).toBe(0);

    const [row] = await db
      .select({ credits: users.credits })
      .from(users)
      .where(eq(users.id, userId));
    expect(row?.credits).toBe(55);
  });
});
