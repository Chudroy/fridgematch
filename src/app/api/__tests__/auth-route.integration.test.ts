import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "@/env";
import { getLatestMockMagicLink } from "@/lib/auth";
import {
  GET as getAuthHandler,
  POST as postAuthHandler,
} from "@/app/api/auth/[...all]/route";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("Auth catch-all route and email delivery", () => {
  it("GET /api/auth/get-session returns 200 null when unauthenticated", async () => {
    const res = await getAuthHandler(
      new Request("http://localhost:3000/api/auth/get-session")
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });

  it("POST /api/auth/sign-in/magic-link stores mock preview link and expires it after 10 minutes", async () => {
    const email = `magic-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const baseNow = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(baseNow);

    const res = await postAuthHandler(
      new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email, callbackURL: "/" }),
      })
    );
    expect(res.status).toBe(200);

    const storedUrl = getLatestMockMagicLink(email);
    expect(storedUrl).toContain("/api/auth/magic-link/verify");

    // Advance clock past 10-minute preview TTL -> link purged and returns null
    vi.spyOn(Date, "now").mockReturnValue(baseNow + 10 * 60 * 1000 + 1);
    expect(getLatestMockMagicLink(email)).toBeNull();
  });

  it("sends localized magic-link emails via Resend and fails cleanly on Resend errors", async () => {
    const originalResendKey = env.RESEND_API_KEY;
    const originalMockMode = env.MOCK_MODE;
    (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = "re_test_key";
    (env as { MOCK_MODE: boolean }).MOCK_MODE = false;

    const emailOk = `resend-ok-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const emailFail = `resend-fail-${crypto.randomUUID().slice(0, 8)}@example.com`;

    try {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ id: "email_1" }), { status: 200 })
        );
      globalThis.fetch = fetchMock;

      const okRes = await postAuthHandler(
        new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "accept-language": "es-ES,es;q=0.9",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({ email: emailOk, callbackURL: "/" }),
        })
      );
      expect(okRes.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0] ?? [];
      expect(calledUrl).toBe("https://api.resend.com/emails");
      const reqHeaders = calledInit?.headers as Record<string, string>;
      expect(reqHeaders.Authorization).toBe("Bearer re_test_key");
      const sentBody = JSON.parse(String(calledInit?.body)) as {
        subject: string;
        to: string[];
      };
      expect(sentBody.to).toEqual([emailOk]);
      expect(sentBody.subject).toContain("Inicia sesión");

      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response("Resend outage", { status: 500 }));

      const failRes = await postAuthHandler(
        new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({ email: emailFail, callbackURL: "/" }),
        })
      );
      expect(failRes.status).toBeGreaterThanOrEqual(500);
    } finally {
      (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = originalResendKey;
      (env as { MOCK_MODE: boolean }).MOCK_MODE = originalMockMode;
    }
  });

  it("fails closed when neither RESEND_API_KEY nor MOCK_MODE is enabled", async () => {
    const originalResendKey = env.RESEND_API_KEY;
    const originalMockMode = env.MOCK_MODE;
    (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = undefined;
    (env as { MOCK_MODE: boolean }).MOCK_MODE = false;

    const email = `no-email-${crypto.randomUUID().slice(0, 8)}@example.com`;
    try {
      const res = await postAuthHandler(
        new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({ email, callbackURL: "/" }),
        })
      );
      expect(res.status).toBeGreaterThanOrEqual(500);
      expect(getLatestMockMagicLink(email)).toBeNull();
    } finally {
      (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = originalResendKey;
      (env as { MOCK_MODE: boolean }).MOCK_MODE = originalMockMode;
    }
  });
});
