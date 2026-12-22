import { describe, expect, it } from "vitest";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getMe } from "@/app/api/me/route";
import { POST as postDemo } from "@/app/api/demo/route";
import { GET as getMockMagicLink } from "@/app/api/auth/mock-magic-link/route";
import { extractCookieHeader } from "./test-helpers";

describe("Health, Me, and Auth utility API integration", () => {
  it("GET /api/health returns 200 with connected database metadata", async () => {
    const res = await getHealth();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database.connected).toBe(true);
    expect(body.database.driver).toBe("pglite-test");
    expect(typeof body.database.latencyMs).toBe("number");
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

    const demoRes = await postDemo(
      new Request("http://localhost:3000/api/demo", { method: "POST" })
    );
    expect(demoRes.status).toBe(200);
    const cookieHeader = extractCookieHeader(demoRes);
    expect(cookieHeader).toBeTruthy();

    const authRes = await getMe(
      new Request("http://localhost:3000/api/me", {
        headers: { cookie: cookieHeader },
      })
    );
    const authBody = await authRes.json();

    expect(authRes.status).toBe(200);
    expect(authBody.user).toMatchObject({
      email: "demo@fridgematch.app",
      isDemo: true,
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
  });
});
