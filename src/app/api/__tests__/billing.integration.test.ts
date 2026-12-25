import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { db, ensureDbReady } from "@/db";
import { users } from "@/db/schema";
import { env, serviceModes } from "@/env";
import * as stripeLib from "@/lib/stripe";
import { POST as postCheckout } from "@/app/api/checkout/route";
import { POST as postWebhook } from "@/app/api/webhooks/stripe/route";
import { createAuthenticatedTestUser } from "./test-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Billing, Checkout, and Stripe Webhook API integration", () => {
  it("POST /api/checkout requires authentication and fulfills mock credits transactionally", async () => {
    const unauth = await postCheckout(
      new Request("http://localhost:3000/api/checkout", { method: "POST" })
    );
    expect(unauth.status).toBe(401);

    const user = await createAuthenticatedTestUser("billing");

    const checkoutRes = await postCheckout(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { cookie: user.cookieHeader },
      })
    );
    const checkoutBody = await checkoutRes.json();

    expect(checkoutRes.status).toBe(200);
    expect(checkoutBody.mode).toBe("mock");
    expect(checkoutBody.fulfilled).toBe(true);
    expect(checkoutBody.creditsAdded).toBe(stripeLib.TEST_CHEF_PACK.credits);
    expect(checkoutBody.creditsRemaining).toBe(
      user.credits + stripeLib.TEST_CHEF_PACK.credits
    );

    // Second demo top-up on the same account is blocked (409 Conflict)
    const secondDemoRes = await postCheckout(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { cookie: user.cookieHeader },
      })
    );
    expect(secondDemoRes.status).toBe(409);

    // Defense-in-depth: never grant mock credits when MOCK_MODE is false
    const freshUser = await createAuthenticatedTestUser("billing-prod");
    const originalMockMode = env.MOCK_MODE;
    (env as { MOCK_MODE: boolean }).MOCK_MODE = false;
    try {
      const blockedRes = await postCheckout(
        new Request("http://localhost:3000/api/checkout", {
          method: "POST",
          headers: { cookie: freshUser.cookieHeader },
        })
      );
      expect(blockedRes.status).toBe(503);
      expect((await blockedRes.json()).error.code).toBe("BILLING_UNAVAILABLE");
    } finally {
      (env as { MOCK_MODE: boolean }).MOCK_MODE = originalMockMode;
    }
  });

  it("POST /api/webhooks/stripe returns 503 when Stripe is not configured", async () => {
    const res = await postWebhook(
      new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        body: "{}",
      })
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("STRIPE_NOT_CONFIGURED");
  });

  it("POST /api/webhooks/stripe verifies signatures, fulfills credits idempotently, and ignores unhandled events", async () => {
    await ensureDbReady();
    const userId = `webhook-user-${crypto.randomUUID()}`;
    await db.insert(users).values({
      id: userId,
      name: "Webhook Tester",
      email: `${userId}@example.com`,
      credits: 3,
    });

    const originalWebhookSecret = env.STRIPE_WEBHOOK_SECRET;
    (env as { STRIPE_WEBHOOK_SECRET?: string }).STRIPE_WEBHOOK_SECRET =
      "whsec_test_secret";

    const constructEvent = vi.fn();
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue({
      webhooks: { constructEvent },
    } as unknown as Stripe);

    try {
      // Missing signature -> 400
      const noSig = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          body: "{}",
        })
      );
      expect(noSig.status).toBe(400);

      // Invalid signature -> 400
      constructEvent.mockImplementationOnce(() => {
        throw new Error("Bad signature");
      });
      const badSig = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": "t=1,v1=invalid" },
          body: "{}",
        })
      );
      expect(badSig.status).toBe(400);

      // Valid checkout.session.completed -> fulfills credits once
      const eventId = `evt_int_${crypto.randomUUID()}`;
      const completedEvent = {
        id: eventId,
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_test_1",
            metadata: { userId, credits: "50" },
          },
        },
      };
      constructEvent.mockReturnValue(completedEvent);

      const okRes = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": "t=1,v1=valid" },
          body: JSON.stringify(completedEvent),
        })
      );
      const okBody = await okRes.json();
      expect(okRes.status).toBe(200);
      expect(okBody).toMatchObject({
        received: true,
        eventId,
        alreadyProcessed: false,
        creditsAdded: stripeLib.TEST_CHEF_PACK.credits,
      });

      // Replay same event -> idempotent 0 credits added
      const replayRes = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": "t=1,v1=valid" },
          body: JSON.stringify(completedEvent),
        })
      );
      const replayBody = await replayRes.json();
      expect(replayRes.status).toBe(200);
      expect(replayBody.alreadyProcessed).toBe(true);
      expect(replayBody.creditsAdded).toBe(0);

      const [updatedUser] = await db
        .select({ credits: users.credits })
        .from(users)
        .where(eq(users.id, userId));
      expect(updatedUser?.credits).toBe(3 + stripeLib.TEST_CHEF_PACK.credits);

      // Unpaid async checkout session -> deferred without granting credits
      const unpaidEventId = `evt_unpaid_${crypto.randomUUID()}`;
      constructEvent.mockReturnValueOnce({
        id: unpaidEventId,
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_test_unpaid",
            payment_status: "unpaid",
            metadata: { userId, credits: "50" },
          },
        },
      });
      const unpaidRes = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": "t=1,v1=valid" },
          body: "{}",
        })
      );
      expect(unpaidRes.status).toBe(200);
      expect(await unpaidRes.json()).toMatchObject({
        received: true,
        eventId: unpaidEventId,
        deferred: true,
      });

      // Missing userId metadata -> 400
      constructEvent.mockReturnValueOnce({
        id: `evt_missing_${crypto.randomUUID()}`,
        type: "checkout.session.completed",
        data: { object: { id: "cs_test_2", metadata: {} } },
      });
      const missingMeta = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": "t=1,v1=valid" },
          body: "{}",
        })
      );
      expect(missingMeta.status).toBe(400);

      // Unhandled event type -> ignored
      constructEvent.mockReturnValueOnce({
        id: `evt_other_${crypto.randomUUID()}`,
        type: "payment_intent.created",
        data: { object: {} },
      });
      const ignored = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": "t=1,v1=valid" },
          body: "{}",
        })
      );
      expect(ignored.status).toBe(200);
      expect(await ignored.json()).toEqual({ received: true, ignored: true });
    } finally {
      (env as { STRIPE_WEBHOOK_SECRET?: string }).STRIPE_WEBHOOK_SECRET =
        originalWebhookSecret;
    }
  });

  it("POST /api/checkout creates a real Stripe session and maps upstream failures to 502", async () => {
    const user = await createAuthenticatedTestUser("checkout-stripe");
    const originalStripeMode = serviceModes.stripe;
    const createSession = vi.fn().mockResolvedValueOnce({
      id: "cs_test_123",
      url: "https://checkout.stripe.com/pay/cs_test_123",
    });

    (serviceModes as { stripe: "stripe" | "mock" }).stripe = "stripe";
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue({
      checkout: { sessions: { create: createSession } },
    } as unknown as Stripe);

    try {
      const okRes = await postCheckout(
        new Request("http://localhost:3000/api/checkout", {
          method: "POST",
          headers: { cookie: user.cookieHeader },
        })
      );
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toEqual({
        mode: "stripe",
        sessionId: "cs_test_123",
        url: "https://checkout.stripe.com/pay/cs_test_123",
      });

      createSession.mockRejectedValueOnce(new Error("Stripe unavailable"));
      const errRes = await postCheckout(
        new Request("http://localhost:3000/api/checkout", {
          method: "POST",
          headers: { cookie: user.cookieHeader },
        })
      );
      expect(errRes.status).toBe(502);
      expect((await errRes.json()).error.code).toBe("UPSTREAM_ERROR");
    } finally {
      (serviceModes as { stripe: "stripe" | "mock" }).stripe =
        originalStripeMode;
    }
  });
});
