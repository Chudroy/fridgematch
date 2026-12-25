import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as dbModule from "@/db";
import { auth, getLatestMockMagicLink } from "@/lib/auth";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getMe } from "@/app/api/me/route";
import { GET as getMockMagicLink } from "@/app/api/auth/mock-magic-link/route";
import { POST as postAuthHandler } from "@/app/api/auth/[...all]/route";
import {
  createAuthenticatedTestUser,
  createUniqueTestIp,
  extractCookieHeader,
  withEnvOverrides,
} from "./test-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Health, Me, and Auth utility API integration", () => {
  it("GET /api/health returns 200 with connected database metadata and trims internals in production", async () => {
    const res = await getHealth();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database.connected).toBe(true);
    expect(body.database.driver).toBe("pglite-test");
    expect(typeof body.database.latencyMs).toBe("number");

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

  it("blocks email+password sign-in until the user verifies their email address", async () => {
    await dbModule.ensureDbReady();
    const email = `unverified-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const password = "TestPassword123!";

    const signUpRes = await auth.api.signUpEmail({
      body: { email, password, name: "Unverified User" },
      asResponse: true,
    });
    expect(signUpRes.ok).toBe(true);
    expect(extractCookieHeader(signUpRes)).toBe("");

    const signInRes = await auth.api.signInEmail({
      body: { email, password },
      asResponse: true,
    });
    expect(signInRes.status).toBe(403);
  });

  it("GET /api/me returns anonymous rate limit when unauthenticated and user profile when signed in", async () => {
    const anonRes = await getMe(
      new Request("http://localhost:3000/api/me", {
        headers: { "x-forwarded-for": createUniqueTestIp() },
      })
    );
    const anonBody = await anonRes.json();

    expect(anonRes.status).toBe(200);
    expect(anonBody.user).toBeNull();
    expect(anonBody.rateLimit).toMatchObject({
      limit: 3,
      remaining: 3,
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
    expect(authBody.user).toMatchObject({
      id: user.userId,
      email: user.email,
      credits: 5,
    });
    expect(authBody.rateLimit).toBeNull();
  });

  it("GET /api/auth/mock-magic-link returns null when missing/unknown, returns stored link in mock mode, and returns 404 when MOCK_MODE=false", async () => {
    const noEmail = await getMockMagicLink(
      new Request("http://localhost:3000/api/auth/mock-magic-link")
    );
    expect(noEmail.status).toBe(200);
    expect(await noEmail.json()).toEqual({ url: null });

    const unknown = await getMockMagicLink(
      new Request(
        "http://localhost:3000/api/auth/mock-magic-link?email=nobody@example.com"
      )
    );
    expect(unknown.status).toBe(200);
    expect(await unknown.json()).toEqual({ url: null });

    const email = `preview-${crypto.randomUUID().slice(0, 8)}@example.com`;
    await postAuthHandler(
      new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email, callbackURL: "/" }),
      })
    );
    const storedRes = await getMockMagicLink(
      new Request(
        `http://localhost:3000/api/auth/mock-magic-link?email=${encodeURIComponent(email)}`
      )
    );
    expect(storedRes.status).toBe(200);
    expect(((await storedRes.json()) as { url: string | null }).url).toContain(
      "/api/auth/magic-link/verify"
    );

    await withEnvOverrides({ MOCK_MODE: false }, async () => {
      expect(getLatestMockMagicLink(email)).toBeNull();
      const prodRes = await getMockMagicLink(
        new Request(
          `http://localhost:3000/api/auth/mock-magic-link?email=${encodeURIComponent(email)}`
        )
      );
      expect(prodRes.status).toBe(404);
    });
  });

  it("GET /api/health returns 503 degraded in dev and production when DB check fails", async () => {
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
    });
  });
});
