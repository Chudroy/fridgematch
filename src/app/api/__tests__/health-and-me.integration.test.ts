import { afterEach, describe, expect, it, vi } from "vitest";
import * as dbModule from "@/db";
import * as bootstrapModule from "@/lib/bootstrap";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getMe } from "@/app/api/me/route";
import {
  createAuthenticatedTestUser,
  createUniqueTestIp,
  withEnvOverrides,
} from "./test-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Health and Me API integration", () => {
  it("GET /api/health returns 200 with connected database metadata and trims internals in production", async () => {
    const res = await getHealth();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database.connected).toBe(true);
    expect(body.database.driver).toBe("pglite-test");
    expect(typeof body.database.latencyMs).toBe("number");
    expect(body.mockMode).toBe(true);
    expect(body.services).toBeDefined();

    // ensureDbReady() refuses PGlite when NODE_ENV === "production" without DATABASE_URL,
    // so stub checkDbHealth strictly to verify production response redaction.
    await withEnvOverrides({ NODE_ENV: "production" }, async () => {
      vi.spyOn(dbModule, "checkDbHealth").mockResolvedValueOnce({
        ok: true,
        driver: "postgres",
        latencyMs: 4,
      });
      const prodRes = await getHealth();
      const prodBody = await prodRes.json();
      expect(prodRes.status).toBe(200);
      expect(prodBody).toMatchObject({
        status: "ok",
        database: { connected: true },
      });
      expect(prodBody.services).toBeUndefined();
      expect(prodBody.mockMode).toBeUndefined();
      expect(prodBody.database.driver).toBeUndefined();
    });
  });

  it("GET /api/me returns full anonymous/authenticated MeResponse contract and maps load failures to 500", async () => {
    const anonRes = await getMe(
      new Request("http://localhost:3000/api/me", {
        headers: { "x-forwarded-for": createUniqueTestIp() },
      })
    );
    const anonBody = await anonRes.json();

    expect(anonRes.status).toBe(200);
    expect(anonBody).toMatchObject({
      user: null,
      rateLimit: { limit: 3, remaining: 3, resetAt: null },
      mockMode: true,
      stripeTestMode: false,
      testTopUpClaimed: false,
      packCredits: 10,
      services: {
        database: "pglite-test",
        search: "mock",
        ai: "mock",
        stripe: "mock",
      },
    });

    const user = await createAuthenticatedTestUser("me");
    expect(user.cookieHeader).toBeTruthy();

    const authRes = await getMe(
      new Request("http://localhost:3000/api/me", {
        headers: { cookie: user.cookieHeader },
      })
    );
    const authBody = await authRes.json();

    expect(authRes.status).toBe(200);
    expect(authBody).toMatchObject({
      user: {
        id: user.userId,
        email: user.email,
        credits: 5,
      },
      rateLimit: null,
      mockMode: true,
      stripeTestMode: false,
      testTopUpClaimed: false,
      packCredits: 10,
    });

    vi.spyOn(bootstrapModule, "loadMePayload").mockRejectedValueOnce(
      new Error("DB connection lost")
    );
    const errRes = await getMe(new Request("http://localhost:3000/api/me"));
    const errBody = await errRes.json();
    expect(errRes.status).toBe(500);
    expect(errBody.error.code).toBe("INTERNAL_ERROR");
    expect(errBody.error.message).not.toContain("DB connection lost");
  });

  it("GET /api/health returns 503 degraded in dev and production when DB check fails or reports ok: false", async () => {
    vi.spyOn(dbModule, "checkDbHealth").mockRejectedValueOnce(
      new Error("DB offline")
    );
    const devRes = await getHealth();
    expect(devRes.status).toBe(503);
    const devBody = await devRes.json();
    expect(devBody.status).toBe("degraded");
    expect(devBody.database.connected).toBe(false);

    await withEnvOverrides({ NODE_ENV: "production" }, async () => {
      vi.spyOn(dbModule, "checkDbHealth").mockRejectedValueOnce(
        new Error("DB offline")
      );
      const prodRes = await getHealth();
      expect(prodRes.status).toBe(503);
      const prodBody = await prodRes.json();
      expect(prodBody).toMatchObject({
        status: "degraded",
        database: { connected: false },
      });
      expect(prodBody.services).toBeUndefined();

      vi.spyOn(dbModule, "checkDbHealth").mockResolvedValueOnce({
        ok: false,
        driver: "postgres",
        latencyMs: 5,
      });
      const unhealthyRes = await getHealth();
      expect(unhealthyRes.status).toBe(503);
      const unhealthyBody = await unhealthyRes.json();
      expect(unhealthyBody).toMatchObject({
        status: "degraded",
        database: { connected: false },
      });
      expect(unhealthyBody.services).toBeUndefined();
    });
  });
});
