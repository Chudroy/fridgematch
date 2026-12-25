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
  it("allows all requests when SITE_LOCK_PASSWORD is unset", () => {
    delete process.env.SITE_LOCK_PASSWORD;
    const res = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/")
    );
    expect(res.status).toBe(200);
  });

  it("blocks unauthenticated or invalid requests with 401 Basic Auth challenge", () => {
    process.env.SITE_LOCK_PASSWORD = "secret-preview-pass";
    const unauth = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/")
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("www-authenticate")).toContain("Basic");

    const badCreds = Buffer.from("admin:wrong-pass").toString("base64");
    const bad = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/", {
        headers: { authorization: `Basic ${badCreds}` },
      })
    );
    expect(bad.status).toBe(401);
  });

  it("allows valid Basic Auth credentials", () => {
    process.env.SITE_LOCK_USER = "nico";
    process.env.SITE_LOCK_PASSWORD = "secret-preview-pass";
    const creds = Buffer.from("nico:secret-preview-pass").toString("base64");

    const res = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/", {
        headers: { authorization: `Basic ${creds}` },
      })
    );
    expect(res.status).toBe(200);
  });

  it("bypasses /api/webhooks/stripe and /api/health even when locked", () => {
    process.env.SITE_LOCK_PASSWORD = "secret-preview-pass";

    const webhook = proxy(
      new NextRequest(
        "https://fridgematch.ngaritagoitia.com/api/webhooks/stripe",
        {
          method: "POST",
        }
      )
    );
    expect(webhook.status).toBe(200);

    const health = proxy(
      new NextRequest("https://fridgematch.ngaritagoitia.com/api/health")
    );
    expect(health.status).toBe(200);
  });
});
