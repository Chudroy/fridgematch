import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const ORIGINAL_LOCK_PASSWORD = process.env.SITE_LOCK_PASSWORD;
const ORIGINAL_LOCK_USER = process.env.SITE_LOCK_USER;

afterEach(() => {
  if (ORIGINAL_LOCK_PASSWORD === undefined) {
    delete process.env.SITE_LOCK_PASSWORD;
  } else {
    process.env.SITE_LOCK_PASSWORD = ORIGINAL_LOCK_PASSWORD;
  }
  if (ORIGINAL_LOCK_USER === undefined) {
    delete process.env.SITE_LOCK_USER;
  } else {
    process.env.SITE_LOCK_USER = ORIGINAL_LOCK_USER;
  }
});

describe("SITE_LOCK_PASSWORD proxy gate", () => {
  it("allows all requests when SITE_LOCK_PASSWORD is unset or whitespace-only", () => {
    delete process.env.SITE_LOCK_PASSWORD;
    expect(
      proxy(new NextRequest("https://fridgematch.ngaritagoitia.com/")).status
    ).toBe(200);

    process.env.SITE_LOCK_PASSWORD = "   ";
    expect(
      proxy(new NextRequest("https://fridgematch.ngaritagoitia.com/")).status
    ).toBe(200);
  });

  it("blocks unauthenticated, non-Basic, malformed, or invalid credentials with 401 Basic Auth challenge", () => {
    process.env.SITE_LOCK_PASSWORD = "secret-preview-pass";
    const unauth = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/")
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("www-authenticate")).toContain("Basic");

    const bearer = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/", {
        headers: { authorization: "Bearer some-token" },
      })
    );
    expect(bearer.status).toBe(401);

    const noColon = Buffer.from("just-a-token").toString("base64");
    const malformed = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/", {
        headers: { authorization: `Basic ${noColon}` },
      })
    );
    expect(malformed.status).toBe(401);

    const badCreds = Buffer.from("admin:wrong-pass").toString("base64");
    const bad = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/", {
        headers: { authorization: `Basic ${badCreds}` },
      })
    );
    expect(bad.status).toBe(401);

    const wrongUserCreds = Buffer.from(
      "wronguser:secret-preview-pass"
    ).toString("base64");
    const wrongUser = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/", {
        headers: { authorization: `Basic ${wrongUserCreds}` },
      })
    );
    expect(wrongUser.status).toBe(401);
  });

  it("allows valid Basic Auth credentials including default admin user and colons in password", () => {
    delete process.env.SITE_LOCK_USER;
    process.env.SITE_LOCK_PASSWORD = "secret-preview-pass";
    const defaultCreds = Buffer.from("admin:secret-preview-pass").toString(
      "base64"
    );
    expect(
      proxy(
        new NextRequest("https://fridgematch.ngaritagoitia.com/", {
          headers: { authorization: `Basic ${defaultCreds}` },
        })
      ).status
    ).toBe(200);

    process.env.SITE_LOCK_USER = "nico";
    process.env.SITE_LOCK_PASSWORD = "my:secret:password";
    const colonCreds = Buffer.from("nico:my:secret:password").toString(
      "base64"
    );
    expect(
      proxy(
        new NextRequest("https://fridgematch.ngaritagoitia.com/", {
          headers: { authorization: `Basic ${colonCreds}` },
        })
      ).status
    ).toBe(200);
  });

  it("bypasses /api/webhooks/stripe (and subpaths) and /api/health, while blocking prefix-confusion paths", () => {
    process.env.SITE_LOCK_PASSWORD = "secret-preview-pass";

    expect(
      proxy(
        new NextRequest(
          "https://fridgematch.ngaritagoitia.com/api/webhooks/stripe",
          { method: "POST" }
        )
      ).status
    ).toBe(200);
    expect(
      proxy(
        new NextRequest(
          "https://fridgematch.ngaritagoitia.com/api/webhooks/stripe/extra",
          { method: "POST" }
        )
      ).status
    ).toBe(200);
    expect(
      proxy(new NextRequest("https://fridgematch.ngaritagoitia.com/api/health"))
        .status
    ).toBe(200);

    expect(
      proxy(
        new NextRequest("https://fridgematch.ngaritagoitia.com/api/healthcheck")
      ).status
    ).toBe(401);
    expect(
      proxy(
        new NextRequest(
          "https://fridgematch.ngaritagoitia.com/api/webhooks/stripe-evil",
          { method: "POST" }
        )
      ).status
    ).toBe(401);
  });

  it("bypasses /_vercel/insights subpaths while blocking prefix-confusion paths", () => {
    process.env.SITE_LOCK_PASSWORD = "secret-preview-pass";

    expect(
      proxy(
        new NextRequest(
          "https://fridgematch.ngaritagoitia.com/_vercel/insights/script.js"
        )
      ).status
    ).toBe(200);
    expect(
      proxy(
        new NextRequest(
          "https://fridgematch.ngaritagoitia.com/_vercel/insights/view",
          { method: "POST" }
        )
      ).status
    ).toBe(200);
    expect(
      proxy(
        new NextRequest(
          "https://fridgematch.ngaritagoitia.com/_vercel/insights-evil"
        )
      ).status
    ).toBe(401);
  });
});
