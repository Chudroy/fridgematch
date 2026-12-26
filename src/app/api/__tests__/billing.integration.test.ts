import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { db, ensureDbReady } from "@/db";
import { stripeEvents, users } from "@/db/schema";
import * as stripeLib from "@/lib/stripe";
import { POST as postCheckout } from "@/app/api/checkout/route";
import { POST as postWebhook } from "@/app/api/webhooks/stripe/route";
import {
  createAuthenticatedTestUser,
  withEnvOverrides,
  withServiceModes,
} from "./test-helpers";

const TEST_WEBHOOK_SECRET = "whsec_test_hmac_secret";

function createTestStripeInstance(): Stripe {
  return new Stripe("sk_test_fake_key_for_hmac");
}

function buildSignedWebhookRequest(
  realStripe: Stripe,
  payload: string,
  secret = TEST_WEBHOOK_SECRET
): Request {
  const signature = realStripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  });
  return new Request("http://localhost:3000/api/webhooks/stripe", {
    method: "POST",
    headers: { "stripe-signature": signature },
    body: payload,
  });
}

async function createWebhookUser(initialCredits = 3): Promise<string> {
  await ensureDbReady();
  const userId = `webhook-user-${crypto.randomUUID()}`;
  await db.insert(users).values({
    id: userId,
    name: "Webhook Tester",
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Billing, Checkout, and Stripe Webhook API integration", () => {
  it("POST /api/checkout requires authentication (401)", async () => {
    const unauth = await postCheckout(
      new Request("http://localhost:3000/api/checkout", { method: "POST" })
    );
    expect(unauth.status).toBe(401);
    expect((await unauth.json()).error.code).toBe("UNAUTHORIZED");
  });

  it("POST /api/checkout fulfills mock credits transactionally once and blocks repeat demo top-up (409)", async () => {
    const user = await createAuthenticatedTestUser("billing-mock");

    const checkoutRes = await postCheckout(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { cookie: user.cookieHeader },
      })
    );
    const checkoutBody = await checkoutRes.json();
    const expectedCredits = user.credits + stripeLib.TEST_CHEF_PACK.credits;

    expect(checkoutRes.status).toBe(200);
    expect(checkoutBody.mode).toBe("mock");
    expect(checkoutBody.fulfilled).toBe(true);
    expect(checkoutBody.creditsAdded).toBe(stripeLib.TEST_CHEF_PACK.credits);
    expect(checkoutBody.creditsRemaining).toBe(expectedCredits);
    expect(await getDbCredits(user.userId)).toBe(expectedCredits);

    // Second demo top-up on the same account is blocked (409 Conflict)
    const secondDemoRes = await postCheckout(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { cookie: user.cookieHeader },
      })
    );
    expect(secondDemoRes.status).toBe(409);
    expect(await getDbCredits(user.userId)).toBe(expectedCredits);
  });

  it("POST /api/checkout fails closed with 503 BILLING_UNAVAILABLE when MOCK_MODE=false and Stripe is unconfigured", async () => {
    const freshUser = await createAuthenticatedTestUser("billing-prod");

    await withEnvOverrides({ MOCK_MODE: false }, async () => {
      const blockedRes = await postCheckout(
        new Request("http://localhost:3000/api/checkout", {
          method: "POST",
          headers: { cookie: freshUser.cookieHeader },
        })
      );
      expect(blockedRes.status).toBe(503);
      expect((await blockedRes.json()).error.code).toBe("BILLING_UNAVAILABLE");
    });

    expect(await getDbCredits(freshUser.userId)).toBe(freshUser.credits);
  });

  it("POST /api/checkout creates a real Stripe session with user metadata and localized copy, and maps upstream failures to 502", async () => {
    const user = await createAuthenticatedTestUser("checkout-stripe");
    const createSession = vi.fn().mockResolvedValueOnce({
      id: "cs_test_123",
      url: "https://checkout.stripe.com/pay/cs_test_123",
    });

    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue({
      checkout: { sessions: { create: createSession } },
    } as unknown as Stripe);

    await withServiceModes({ stripe: "stripe" }, async () => {
      await withEnvOverrides({ STRIPE_SECRET_KEY: "sk_test_123" }, async () => {
        const okRes = await postCheckout(
          new Request("http://localhost:3000/api/checkout", {
            method: "POST",
            headers: {
              cookie: user.cookieHeader,
              "accept-language": "es-ES,es;q=0.9",
            },
          })
        );
        expect(okRes.status).toBe(200);
        expect(await okRes.json()).toEqual({
          mode: "stripe",
          sessionId: "cs_test_123",
          url: "https://checkout.stripe.com/pay/cs_test_123",
        });

        expect(createSession).toHaveBeenCalledTimes(1);
        const payload = createSession.mock.calls[0]?.[0] as Record<
          string,
          unknown
        >;
        expect(payload).toMatchObject({
          mode: "payment",
          locale: "es",
          customer_email: user.email,
          metadata: {
            userId: user.userId,
            packId: stripeLib.TEST_CHEF_PACK.id,
            credits: String(stripeLib.TEST_CHEF_PACK.credits),
          },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: 500,
              },
            },
          ],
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
      });
    });
  });

  it("POST /api/webhooks/stripe returns 503 when Stripe or webhook secret is not configured", async () => {
    const res = await postWebhook(
      new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        body: "{}",
      })
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("STRIPE_NOT_CONFIGURED");

    const realStripe = createTestStripeInstance();
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue(realStripe);
    await withEnvOverrides({ STRIPE_WEBHOOK_SECRET: undefined }, async () => {
      const noSecretRes = await postWebhook(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          body: "{}",
        })
      );
      expect(noSecretRes.status).toBe(503);
      expect((await noSecretRes.json()).error.code).toBe(
        "STRIPE_NOT_CONFIGURED"
      );
    });
  });

  it("POST /api/checkout blocks repeat Stripe sk_test_ checkout with 409 without creating a session", async () => {
    const user = await createAuthenticatedTestUser("checkout-test-repeat");
    await stripeLib.fulfillCreditPack({
      eventId: `evt_prior_test_${crypto.randomUUID()}`,
      eventType: "checkout.session.completed",
      userId: user.userId,
      creditsToAdd: stripeLib.TEST_CHEF_PACK.credits,
      enforceSingleTestTopUp: true,
    });

    const createSession = vi.fn();
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue({
      checkout: { sessions: { create: createSession } },
    } as unknown as Stripe);

    await withServiceModes({ stripe: "stripe" }, async () => {
      await withEnvOverrides({ STRIPE_SECRET_KEY: "sk_test_123" }, async () => {
        const res = await postCheckout(
          new Request("http://localhost:3000/api/checkout", {
            method: "POST",
            headers: { cookie: user.cookieHeader },
          })
        );
        expect(res.status).toBe(409);
        expect((await res.json()).error.code).toBe("CONFLICT");
        expect(createSession).toHaveBeenCalledTimes(0);
      });
    });
  });

  it("sk_live_ checkout and webhooks fulfill the 50-credit Chef Pack and allow repeat purchases", async () => {
    const user = await createAuthenticatedTestUser("checkout-live");
    const realStripe = createTestStripeInstance();
    const createSession = vi
      .fn()
      .mockResolvedValueOnce({
        id: "cs_live_1",
        url: "https://checkout.stripe.com/pay/cs_live_1",
      })
      .mockResolvedValueOnce({
        id: "cs_live_2",
        url: "https://checkout.stripe.com/pay/cs_live_2",
      });

    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue({
      checkout: { sessions: { create: createSession } },
      webhooks: realStripe.webhooks,
    } as unknown as Stripe);

    await withServiceModes({ stripe: "stripe" }, async () => {
      await withEnvOverrides(
        {
          STRIPE_SECRET_KEY: "sk_live_123",
          STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
        },
        async () => {
          const checkout1 = await postCheckout(
            new Request("http://localhost:3000/api/checkout", {
              method: "POST",
              headers: { cookie: user.cookieHeader },
            })
          );
          expect(checkout1.status).toBe(200);
          expect(createSession.mock.calls[0]?.[0]).toMatchObject({
            metadata: {
              userId: user.userId,
              packId: "chef_pack_50",
              credits: "50",
            },
            line_items: [{ quantity: 1, price_data: { unit_amount: 500 } }],
          });

          const evt1 = JSON.stringify({
            id: `evt_live_1_${crypto.randomUUID()}`,
            type: "checkout.session.completed",
            data: {
              object: {
                id: "cs_live_1",
                payment_status: "paid",
                metadata: { userId: user.userId, credits: "50" },
              },
            },
          });
          const hook1 = await postWebhook(
            buildSignedWebhookRequest(realStripe, evt1)
          );
          expect(hook1.status).toBe(200);
          expect(await hook1.json()).toMatchObject({
            alreadyProcessed: false,
            creditsAdded: 50,
          });

          // Repeat purchase allowed in live mode (not blocked by 409)
          const checkout2 = await postCheckout(
            new Request("http://localhost:3000/api/checkout", {
              method: "POST",
              headers: { cookie: user.cookieHeader },
            })
          );
          expect(checkout2.status).toBe(200);

          const evt2 = JSON.stringify({
            id: `evt_live_2_${crypto.randomUUID()}`,
            type: "checkout.session.completed",
            data: {
              object: {
                id: "cs_live_2",
                payment_status: "paid",
                metadata: { userId: user.userId, credits: "50" },
              },
            },
          });
          const hook2 = await postWebhook(
            buildSignedWebhookRequest(realStripe, evt2)
          );
          expect(hook2.status).toBe(200);
          expect(await hook2.json()).toMatchObject({
            alreadyProcessed: false,
            creditsAdded: 50,
          });
          expect(await getDbCredits(user.userId)).toBe(user.credits + 100);
        }
      );
    });
  });

  it("POST /api/webhooks/stripe verifies real raw-body HMAC signatures and rejects missing or tampered signatures with 400", async () => {
    const realStripe = createTestStripeInstance();
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue(realStripe);

    await withEnvOverrides(
      { STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET },
      async () => {
        const noSig = await postWebhook(
          new Request("http://localhost:3000/api/webhooks/stripe", {
            method: "POST",
            body: "{}",
          })
        );
        expect(noSig.status).toBe(400);

        const rawPayload = JSON.stringify(
          {
            id: `evt_sig_${crypto.randomUUID()}`,
            type: "payment_intent.created",
            data: { object: {} },
          },
          null,
          2
        );
        const badSigHeader = realStripe.webhooks.generateTestHeaderString({
          payload: rawPayload,
          secret: "whsec_wrong_secret",
        });
        const wrongSecretRes = await postWebhook(
          new Request("http://localhost:3000/api/webhooks/stripe", {
            method: "POST",
            headers: { "stripe-signature": badSigHeader },
            body: rawPayload,
          })
        );
        expect(wrongSecretRes.status).toBe(400);

        const tamperedSigHeader = realStripe.webhooks.generateTestHeaderString({
          payload: JSON.stringify(JSON.parse(rawPayload)),
          secret: TEST_WEBHOOK_SECRET,
        });
        const tamperedRes = await postWebhook(
          new Request("http://localhost:3000/api/webhooks/stripe", {
            method: "POST",
            headers: { "stripe-signature": tamperedSigHeader },
            body: rawPayload,
          })
        );
        expect(tamperedRes.status).toBe(400);

        // Exact raw body with pretty-printed whitespace verifies cleanly
        const okRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, rawPayload)
        );
        expect(okRes.status).toBe(200);
        expect(await okRes.json()).toEqual({ received: true, ignored: true });
      }
    );
  });

  it("POST /api/webhooks/stripe fulfills server-catalog credits idempotently, ignores tampered metadata.credits, and enforces single test-mode top-up", async () => {
    const userId = await createWebhookUser(3);
    const realStripe = createTestStripeInstance();
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue(realStripe);

    await withEnvOverrides(
      { STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET },
      async () => {
        const eventId = `evt_int_${crypto.randomUUID()}`;
        const completedPayload = JSON.stringify({
          id: eventId,
          type: "checkout.session.completed",
          data: {
            object: {
              id: "cs_test_1",
              payment_status: "paid",
              metadata: { userId, credits: "9999" },
            },
          },
        });

        const okRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, completedPayload)
        );
        expect(okRes.status).toBe(200);
        expect(await okRes.json()).toMatchObject({
          received: true,
          eventId,
          alreadyProcessed: false,
          creditsAdded: stripeLib.TEST_CHEF_PACK.credits,
        });
        expect(await getDbCredits(userId)).toBe(
          3 + stripeLib.TEST_CHEF_PACK.credits
        );

        // Replay same eventId -> idempotent 0 credits added
        const replayRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, completedPayload)
        );
        expect(replayRes.status).toBe(200);
        expect(await replayRes.json()).toMatchObject({
          alreadyProcessed: true,
          creditsAdded: 0,
        });
        expect(await getDbCredits(userId)).toBe(
          3 + stripeLib.TEST_CHEF_PACK.credits
        );

        // Distinct eventId for the same user in test/mock mode -> blocked by single test top-up guard
        const secondEventPayload = JSON.stringify({
          id: `evt_second_${crypto.randomUUID()}`,
          type: "checkout.session.completed",
          data: {
            object: {
              id: "cs_test_2",
              payment_status: "paid",
              metadata: { userId, credits: "10" },
            },
          },
        });
        const secondRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, secondEventPayload)
        );
        expect(secondRes.status).toBe(200);
        expect(await secondRes.json()).toMatchObject({
          alreadyProcessed: true,
          creditsAdded: 0,
        });
        expect(await getDbCredits(userId)).toBe(
          3 + stripeLib.TEST_CHEF_PACK.credits
        );
      }
    );
  });

  it("POST /api/webhooks/stripe defers unpaid async checkout until checkout.session.async_payment_succeeded settles", async () => {
    const userId = await createWebhookUser(3);
    const realStripe = createTestStripeInstance();
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue(realStripe);

    await withEnvOverrides(
      { STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET },
      async () => {
        const unpaidEventId = `evt_unpaid_${crypto.randomUUID()}`;
        const unpaidPayload = JSON.stringify({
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
          buildSignedWebhookRequest(realStripe, unpaidPayload)
        );
        expect(unpaidRes.status).toBe(200);
        expect(await unpaidRes.json()).toMatchObject({
          received: true,
          eventId: unpaidEventId,
          deferred: true,
        });
        expect(await getDbCredits(userId)).toBe(3);

        const settledEventId = `evt_settled_${crypto.randomUUID()}`;
        const settledPayload = JSON.stringify({
          id: settledEventId,
          type: "checkout.session.async_payment_succeeded",
          data: {
            object: {
              id: "cs_test_unpaid",
              payment_status: "paid",
              metadata: { userId, credits: "50" },
            },
          },
        });

        const settledRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, settledPayload)
        );
        expect(settledRes.status).toBe(200);
        expect(await settledRes.json()).toMatchObject({
          received: true,
          eventId: settledEventId,
          alreadyProcessed: false,
          creditsAdded: stripeLib.TEST_CHEF_PACK.credits,
        });
        expect(await getDbCredits(userId)).toBe(
          3 + stripeLib.TEST_CHEF_PACK.credits
        );
      }
    );
  });

  it("POST /api/webhooks/stripe rejects missing userId metadata (400) and records unknown-user events idempotently with 0 credits", async () => {
    const realStripe = createTestStripeInstance();
    vi.spyOn(stripeLib, "getStripeClient").mockReturnValue(realStripe);

    await withEnvOverrides(
      { STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET },
      async () => {
        const missingEventId = `evt_missing_${crypto.randomUUID()}`;
        const missingMetaPayload = JSON.stringify({
          id: missingEventId,
          type: "checkout.session.completed",
          data: { object: { id: "cs_test_missing", metadata: {} } },
        });
        const missingMetaRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, missingMetaPayload)
        );
        expect(missingMetaRes.status).toBe(400);
        expect((await missingMetaRes.json()).error.code).toBe("BAD_REQUEST");

        const missingEventRows = await db
          .select({ eventId: stripeEvents.eventId })
          .from(stripeEvents)
          .where(eq(stripeEvents.eventId, missingEventId));
        expect(missingEventRows).toEqual([]);

        const orphanEventId = `evt_orphan_${crypto.randomUUID()}`;
        const orphanPayload = JSON.stringify({
          id: orphanEventId,
          type: "checkout.session.completed",
          data: {
            object: {
              id: "cs_test_orphan",
              payment_status: "paid",
              metadata: { userId: "deleted-user-id" },
            },
          },
        });
        const orphanRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, orphanPayload)
        );
        expect(orphanRes.status).toBe(200);
        expect(await orphanRes.json()).toEqual({
          received: true,
          eventId: orphanEventId,
          alreadyProcessed: false,
          creditsAdded: 0,
        });

        const [recorded] = await db
          .select({
            userId: stripeEvents.userId,
            creditsAdded: stripeEvents.creditsAdded,
          })
          .from(stripeEvents)
          .where(eq(stripeEvents.eventId, orphanEventId));
        expect(recorded).toEqual({ userId: null, creditsAdded: 0 });

        const replayOrphanRes = await postWebhook(
          buildSignedWebhookRequest(realStripe, orphanPayload)
        );
        expect(replayOrphanRes.status).toBe(200);
        expect(await replayOrphanRes.json()).toEqual({
          received: true,
          eventId: orphanEventId,
          alreadyProcessed: true,
          creditsAdded: 0,
        });
      }
    );
  });
});
