import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { rateLimits } from "@/db/schema";
import { RateLimitError } from "@/lib/errors";
import {
  consumeAnonymousRateLimit,
  extractClientIp,
  getAnonymousRateLimitStatus,
  hashClientIp,
} from "@/lib/rate-limit";
import { createUniqueTestIp } from "@/app/api/__tests__/test-helpers";

describe("rate-limit", () => {
  it("hashes client IPs deterministically to a 64-char SHA-256 hex digest", () => {
    const hashA1 = hashClientIp("198.51.100.10");
    const hashA2 = hashClientIp("198.51.100.10");
    const hashB = hashClientIp("198.51.100.11");

    expect(hashA1).toMatch(/^[a-f0-9]{64}$/);
    expect(hashA1).toBe(hashA2);
    expect(hashA1).not.toBe(hashB);
  });

  it("extracts the first client IP from x-forwarded-for", () => {
    const req = new Request("http://localhost/api/search", {
      headers: { "x-forwarded-for": " 203.0.113.5 , 10.0.0.1 " },
    });
    expect(extractClientIp(req)).toBe("203.0.113.5");
  });

  it("prefers x-vercel-forwarded-for and x-real-ip over spoofable x-forwarded-for", () => {
    const withVercel = new Request("http://localhost/api/search", {
      headers: {
        "x-forwarded-for": "198.51.100.99",
        "x-real-ip": "198.51.100.42",
        "x-vercel-forwarded-for": " 203.0.113.7 , 10.0.0.1 ",
      },
    });
    expect(extractClientIp(withVercel)).toBe("203.0.113.7");

    const withRealIp = new Request("http://localhost/api/search", {
      headers: {
        "x-forwarded-for": "198.51.100.99",
        "x-real-ip": " 198.51.100.42 ",
      },
    });
    expect(extractClientIp(withRealIp)).toBe("198.51.100.42");

    const plain = new Request("http://localhost/api/search");
    expect(extractClientIp(plain)).toBe("127.0.0.1");
  });

  it("tracks status accurately and throws 429 RateLimitError with resetAt after 3 searches", async () => {
    const ip = createUniqueTestIp();
    const beforeCall = Date.now();

    expect(await getAnonymousRateLimitStatus(ip)).toEqual({
      limit: 3,
      used: 0,
      remaining: 3,
      resetAt: null,
    });

    const r1 = await consumeAnonymousRateLimit(ip);
    expect(r1.remaining).toBe(2);
    const r2 = await consumeAnonymousRateLimit(ip);
    expect(r2.remaining).toBe(1);

    const midStatus = await getAnonymousRateLimitStatus(ip);
    expect(midStatus.used).toBe(2);
    expect(midStatus.remaining).toBe(1);
    expect(midStatus.resetAt).not.toBeNull();

    const r3 = await consumeAnonymousRateLimit(ip);
    expect(r3.remaining).toBe(0);
    expect((await getAnonymousRateLimitStatus(ip)).remaining).toBe(0);

    let thrown: unknown;
    try {
      await consumeAnonymousRateLimit(ip);
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(RateLimitError);
    const rateErr = thrown as RateLimitError;
    expect(rateErr.statusCode).toBe(429);
    expect(rateErr.details).toMatchObject({ limit: 3 });

    const expectedWindowMs = 24 * 60 * 60 * 1000;
    const resetDelta = Date.parse(rateErr.resetAt) - beforeCall;
    expect(resetDelta).toBeGreaterThanOrEqual(expectedWindowMs - 2_000);
    expect(resetDelta).toBeLessThanOrEqual(expectedWindowMs + 10_000);
  });

  it("expires and cleans up entries older than the 24-hour sliding window", async () => {
    await ensureDbReady();
    const ip = createUniqueTestIp();
    const ipHash = hashClientIp(ip);
    const expiredTs = new Date(Date.now() - 25 * 60 * 60 * 1000);

    await db.insert(rateLimits).values([
      { id: crypto.randomUUID(), ipHash, windowTimestamp: expiredTs },
      { id: crypto.randomUUID(), ipHash, windowTimestamp: expiredTs },
      { id: crypto.randomUUID(), ipHash, windowTimestamp: expiredTs },
    ]);

    expect(await getAnonymousRateLimitStatus(ip)).toEqual({
      limit: 3,
      used: 0,
      remaining: 3,
      resetAt: null,
    });

    const consumed = await consumeAnonymousRateLimit(ip);
    expect(consumed.used).toBe(1);
    expect(consumed.remaining).toBe(2);

    const remainingRows = await db
      .select({ id: rateLimits.id })
      .from(rateLimits)
      .where(eq(rateLimits.ipHash, ipHash));
    expect(remainingRows).toHaveLength(1);
  });
});
