import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import * as dbModule from "@/db";
import { env } from "@/env";
import { auth, getLatestMockMagicLink } from "@/lib/auth";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getMe } from "@/app/api/me/route";
import { GET as getMockMagicLink } from "@/app/api/auth/mock-magic-link/route";
import {
  createAuthenticatedTestUser,
  extractCookieHeader,
} from "./test-helpers";

describe("Health, Me, and Auth utility API integration", () => {
  it("GET /api/health returns 200 with connected database metadata and trims internals in production", async () => {
    const res = await getHealth();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database.connected).toBe(true);
    expect(body.database.driver).toBe("pglite-test");
    expect(typeof body.database.latencyMs).toBe("number");

    const originalNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: "development" | "test" | "production" }).NODE_ENV =
      "production";
    vi.spyOn(dbModule, "checkDbHealth").mockResolvedValueOnce({
      ok: true,
      driver: "postgres",
      latencyMs: 4,
    });
    try {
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
    } finally {
      vi.restoreAllMocks();
      (env as { NODE_ENV: "development" | "test" | "production" }).NODE_ENV =
        originalNodeEnv;
    }
  });

  it("blocks email+password sign-in until the user verifies their email address", async () => {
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
        headers: { "x-forwarded-for": "198.51.100.77" },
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

  it("GET /api/auth/mock-magic-link returns null when email is missing or unknown", async () => {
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

    const originalMockMode = env.MOCK_MODE;
    (env as { MOCK_MODE: boolean }).MOCK_MODE = false;
    try {
      expect(getLatestMockMagicLink("nobody@example.com")).toBeNull();
      const prodRes = await getMockMagicLink(
        new Request(
          "http://localhost:3000/api/auth/mock-magic-link?email=nobody@example.com"
        )
      );
      expect(prodRes.status).toBe(404);
    } finally {
      (env as { MOCK_MODE: boolean }).MOCK_MODE = originalMockMode;
    }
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

    const originalNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: "development" | "test" | "production" }).NODE_ENV =
      "production";
    vi.spyOn(dbModule, "checkDbHealth").mockRejectedValueOnce(
      new Error("DB offline")
    );
    try {
      const prodRes = await getHealth();
      expect(prodRes.status).toBe(503);
      const prodBody = await prodRes.json();
      expect(prodBody).toMatchObject({
        status: "degraded",
        database: { connected: false },
      });
      expect(prodBody.services).toBeUndefined();
    } finally {
      vi.restoreAllMocks();
      (env as { NODE_ENV: "development" | "test" | "production" }).NODE_ENV =
        originalNodeEnv;
    }
  });
});
