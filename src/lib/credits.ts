import { and, eq, gt, sql } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { users } from "@/db/schema";
import { PaymentRequiredError } from "@/lib/errors";

/**
 * Atomically deducts 1 credit from a user only if `credits > 0`.
 * Prevents double-spend races under concurrent requests.
 */
export async function deductSearchCredit(userId: string): Promise<number> {
  await ensureDbReady();

  const [updated] = await db
    .update(users)
    .set({
      credits: sql`${users.credits} - 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, userId), gt(users.credits, 0)))
    .returning({ credits: users.credits });

  if (!updated) {
    throw new PaymentRequiredError();
  }

  return updated.credits;
}

/**
 * Refunds 1 credit if an upstream search/AI call fails after deduction.
 */
export async function refundSearchCredit(
  userId: string
): Promise<number | null> {
  await ensureDbReady();

  const [updated] = await db
    .update(users)
    .set({
      credits: sql`${users.credits} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ credits: users.credits });

  return updated?.credits ?? null;
}
