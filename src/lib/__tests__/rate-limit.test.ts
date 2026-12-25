import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  vi.useRealTimers();
});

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

  it("tracks status accurately, anchors resetAt to the oldest active request, and throws 429 RateLimitError after 3 searches", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = new Date("2026-06-01T10:00:00.000Z");
    const t1 = new Date("2026-06-01T11:00:00.000Z");
    const t2 = new Date("2026-06-01T12:00:00.000Z");
    const expectedResetIso = "2026-06-02T10:00:00.000Z";
    const ip = createUniqueTestIp();

    vi.setSystemTime(t0);
    expect(await getAnonymousRateLimitStatus(ip)).toEqual({
      limit: 3,
      used: 0,
      remaining: 3,
      resetAt: null,
    });

    const r1 = await consumeAnonymousRateLimit(ip);
    expect(r1).toEqual({
      limit: 3,
      used: 1,
      remaining: 2,
      resetAt: expectedResetIso,
    });

    vi.setSystemTime(t1);
    const r2 = await consumeAnonymousRateLimit(ip);
    expect(r2).toEqual({
      limit: 3,
      used: 2,
      remaining: 1,
      resetAt: expectedResetIso,
    });

    const midStatus = await getAnonymousRateLimitStatus(ip);
    expect(midStatus).toEqual({
      limit: 3,
      used: 2,
      remaining: 1,
      resetAt: expectedResetIso,
    });

    vi.setSystemTime(t2);
    const r3 = await consumeAnonymousRateLimit(ip);
    expect(r3).toEqual({
      limit: 3,
      used: 3,
      remaining: 0,
      resetAt: expectedResetIso,
    });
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
    expect(rateErr.details).toEqual({
      limit: 3,
      resetAt: expectedResetIso,
    });
    expect(rateErr.resetAt).toBe(expectedResetIso);

    await expect(consumeAnonymousRateLimit(ip, "es")).rejects.toThrow(
      /búsquedas/
    );
  });

  it("expires and cleans up entries older than the 24-hour sliding window including partial expiry", async () => {
    await ensureDbReady();
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = new Date("2026-06-02T12:00:00.000Z");
    vi.setSystemTime(now);

    const ip = createUniqueTestIp();
    const ipHash = hashClientIp(ip);
    const expiredTs = new Date(now.getTime() - 25 * 60 * 60 * 1000);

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

    // Partial window expiry: 1 expired + 2 active rows
    const partialIp = createUniqueTestIp();
    const partialIpHash = hashClientIp(partialIp);
    const activeOldestTs = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const activeNewerTs = new Date(now.getTime() - 1 * 60 * 60 * 1000);
    await db.insert(rateLimits).values([
      {
        id: crypto.randomUUID(),
        ipHash: partialIpHash,
        windowTimestamp: expiredTs,
      },
      {
        id: crypto.randomUUID(),
        ipHash: partialIpHash,
        windowTimestamp: activeOldestTs,
      },
      {
        id: crypto.randomUUID(),
        ipHash: partialIpHash,
        windowTimestamp: activeNewerTs,
      },
    ]);

    const expectedPartialReset = new Date(
      activeOldestTs.getTime() + 24 * 60 * 60 * 1000
    ).toISOString();
    expect(await getAnonymousRateLimitStatus(partialIp)).toEqual({
      limit: 3,
      used: 2,
      remaining: 1,
      resetAt: expectedPartialReset,
    });

    const partialConsumed = await consumeAnonymousRateLimit(partialIp);
    expect(partialConsumed).toEqual({
      limit: 3,
      used: 3,
      remaining: 0,
      resetAt: expectedPartialReset,
    });

    const partialRows = await db
      .select({ id: rateLimits.id })
      .from(rateLimits)
      .where(eq(rateLimits.ipHash, partialIpHash));
    expect(partialRows).toHaveLength(3);
  });
});
