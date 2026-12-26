import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getLatestMockMagicLink } from "@/lib/auth";
import {
  GET as getAuthHandler,
  POST as postAuthHandler,
} from "@/app/api/auth/[...all]/route";
import { GET as getMockMagicLink } from "@/app/api/auth/mock-magic-link/route";
import { extractCookieHeader, withEnvOverrides } from "./test-helpers";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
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

  it("POST /api/auth/sign-in/magic-link stores mock preview link (case-insensitive), verifies into a session, and expires after 10 minutes", async () => {
    const email = `Magic-${crypto.randomUUID().slice(0, 8)}@Example.com`;
    const baseNow = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(baseNow);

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

    const storedUrl = getLatestMockMagicLink(email.toLowerCase());
    expect(storedUrl).toContain("/api/auth/magic-link/verify");

    const previewRes = await getMockMagicLink(
      new Request(
        `http://localhost:3000/api/auth/mock-magic-link?email=${encodeURIComponent(email.toUpperCase())}`
      )
    );
    expect(previewRes.status).toBe(200);
    expect(await previewRes.json()).toEqual({ url: storedUrl });

    // Following the magic-link verification URL sets an authenticated session cookie
    const verifyRes = await getAuthHandler(new Request(String(storedUrl)));
    expect(verifyRes.status).toBeGreaterThanOrEqual(300);
    expect(verifyRes.status).toBeLessThan(400);
    const cookieHeader = extractCookieHeader(verifyRes);
    expect(cookieHeader).toBeTruthy();

    const sessionRes = await getAuthHandler(
      new Request("http://localhost:3000/api/auth/get-session", {
        headers: { cookie: cookieHeader },
      })
    );
    expect(sessionRes.status).toBe(200);
    const sessionBody = (await sessionRes.json()) as {
      user: { email: string };
    } | null;
    expect(sessionBody?.user.email).toBe(email.toLowerCase());

    // Advance clock past 10-minute preview TTL -> HTTP preview endpoint purges and returns null
    vi.setSystemTime(baseNow + 10 * 60 * 1000 + 1);
    const expiredRes = await getMockMagicLink(
      new Request(
        `http://localhost:3000/api/auth/mock-magic-link?email=${encodeURIComponent(email)}`
      )
    );
    expect(expiredRes.status).toBe(200);
    expect(await expiredRes.json()).toEqual({ url: null });
  });

  it("GET /api/auth/mock-magic-link returns null when missing/unknown and returns 404 when MOCK_MODE=false", async () => {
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

  it("blocks email+password sign-in until the verification link is followed, and sends localized verification emails via Resend", async () => {
    const mockEmail = `verify-mock-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const password = "TestPassword123!";
    const mockSignUpRes = await postAuthHandler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          email: mockEmail,
          password,
          name: "Mock Verify",
        }),
      })
    );
    expect(mockSignUpRes.status).toBe(200);
    expect(extractCookieHeader(mockSignUpRes)).toBe("");

    // Unverified user cannot sign in yet (403)
    const blockedSignInRes = await postAuthHandler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email: mockEmail, password }),
      })
    );
    expect(blockedSignInRes.status).toBe(403);

    // Following the preview verification link activates the account and allows sign-in
    const previewRes = await getMockMagicLink(
      new Request(
        `http://localhost:3000/api/auth/mock-magic-link?email=${encodeURIComponent(mockEmail)}`
      )
    );
    const verifyUrl = ((await previewRes.json()) as { url: string | null }).url;
    expect(verifyUrl).toContain("/api/auth/verify-email");

    const verifyRes = await getAuthHandler(new Request(String(verifyUrl)));
    expect(verifyRes.status).toBeLessThan(400);

    const verifiedSignInRes = await postAuthHandler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email: mockEmail, password }),
      })
    );
    expect(verifiedSignInRes.status).toBe(200);
    expect(extractCookieHeader(verifiedSignInRes)).toBeTruthy();

    const resendEmail = `verify-es-${crypto.randomUUID().slice(0, 8)}@example.com`;
    await withEnvOverrides(
      { RESEND_API_KEY: "re_test_key", MOCK_MODE: false },
      async () => {
        const fetchMock = vi.fn().mockResolvedValueOnce(
          new Response(JSON.stringify({ id: "email_verify_1" }), {
            status: 200,
          })
        );
        globalThis.fetch = fetchMock;

        const signUpRes = await postAuthHandler(
          new Request("http://localhost:3000/api/auth/sign-up/email", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "accept-language": "es-ES,es;q=0.9",
              origin: "http://localhost:3000",
            },
            body: JSON.stringify({
              email: resendEmail,
              password: "TestPassword123!",
              name: "Resend Verify",
            }),
          })
        );
        expect(signUpRes.status).toBe(200);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [calledUrl, calledInit] = fetchMock.mock.calls[0] ?? [];
        expect(calledUrl).toBe("https://api.resend.com/emails");
        const sentBody = JSON.parse(String(calledInit?.body)) as {
          subject: string;
          text: string;
          to: string[];
        };
        expect(sentBody.to).toEqual([resendEmail]);
        expect(sentBody.subject).toContain("Verifica");
        expect(sentBody.text).toContain("/api/auth/verify-email");
      }
    );
  });

  it("sends localized magic-link emails via Resend and fails cleanly on Resend errors", async () => {
    const emailOk = `resend-ok-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const emailFail = `resend-fail-${crypto.randomUUID().slice(0, 8)}@example.com`;

    await withEnvOverrides(
      { RESEND_API_KEY: "re_test_key", MOCK_MODE: false },
      async () => {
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
          text: string;
          html: string;
          to: string[];
        };
        expect(sentBody.to).toEqual([emailOk]);
        expect(sentBody.subject).toContain("Inicia sesión");
        expect(sentBody.text).toContain("/api/auth/magic-link/verify");
        expect(sentBody.html).toContain("/api/auth/magic-link/verify");

        globalThis.fetch = vi
          .fn()
          .mockResolvedValueOnce(
            new Response("Resend outage", { status: 500 })
          );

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
        expect(failRes.status).toBe(500);
        expect(getLatestMockMagicLink(emailFail)).toBeNull();
      }
    );
  });

  it("fails closed when neither RESEND_API_KEY nor MOCK_MODE is enabled", async () => {
    const email = `no-email-${crypto.randomUUID().slice(0, 8)}@example.com`;
    await withEnvOverrides(
      { RESEND_API_KEY: undefined, MOCK_MODE: false },
      async () => {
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
        expect(res.status).toBe(500);
        expect(getLatestMockMagicLink(email)).toBeNull();
      }
    );
  });
});
