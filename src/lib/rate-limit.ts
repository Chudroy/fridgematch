import crypto from "node:crypto";
import { and, asc, eq, gt, lt } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { rateLimits } from "@/db/schema";
import { runtimeSecrets } from "@/env";
import { RateLimitError } from "@/lib/errors";
import type { Locale } from "@/lib/i18n/locale";

const ANON_SEARCH_LIMIT = 3;
const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

export function hashClientIp(ip: string): string {
  return crypto
    .createHash("sha256")
    .update(`${ip}:${runtimeSecrets.rateLimitSalt}`)
    .digest("hex");
}

export function extractClientIpFromHeaders(requestHeaders: Headers): string {
  // Prefer edge-injected headers on Vercel (not spoofable by clients)
  const vercelForwarded = requestHeaders.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }

  const realIp = requestHeaders.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const forwarded = requestHeaders.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }

  return "127.0.0.1";
}

export function extractClientIp(request: Request): string {
  return extractClientIpFromHeaders(request.headers);
}

interface RateLimitStatus {
  limit: number;
  used: number;
  remaining: number;
  resetAt: string | null;
}

/**
 * Checks and consumes 1 anonymous search token using a 24-hour sliding window
 * backed by PostgreSQL `rate_limits`. Throws `RateLimitError` (429) if exhausted.
 */
export async function consumeAnonymousRateLimit(
  rawIp: string,
  locale: Locale = "en"
): Promise<RateLimitStatus> {
  await ensureDbReady();
  const ipHash = hashClientIp(rawIp);
  const now = new Date();
  const windowStart = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);

  // Clean up expired records for this IP
  await db
    .delete(rateLimits)
    .where(
      and(
        eq(rateLimits.ipHash, ipHash),
        lt(rateLimits.windowTimestamp, windowStart)
      )
    );

  // Fetch active entries within the 24h sliding window, oldest first
  const activeEntries = await db
    .select({
      id: rateLimits.id,
      windowTimestamp: rateLimits.windowTimestamp,
    })
    .from(rateLimits)
    .where(
      and(
        eq(rateLimits.ipHash, ipHash),
        gt(rateLimits.windowTimestamp, windowStart)
      )
    )
    .orderBy(asc(rateLimits.windowTimestamp));

  if (activeEntries.length >= ANON_SEARCH_LIMIT) {
    const oldest = activeEntries[0];
    const limitResetAt = new Date(
      (oldest?.windowTimestamp.getTime() ?? now.getTime()) +
        RATE_LIMIT_WINDOW_MS
    );
    throw new RateLimitError(limitResetAt, ANON_SEARCH_LIMIT, locale);
  }

  await db.insert(rateLimits).values({
    id: crypto.randomUUID(),
    ipHash,
    windowTimestamp: now,
  });

  const used = activeEntries.length + 1;
  const oldestActive = activeEntries[0]?.windowTimestamp ?? now;
  const resetAt = new Date(oldestActive.getTime() + RATE_LIMIT_WINDOW_MS);

  return {
    limit: ANON_SEARCH_LIMIT,
    used,
    remaining: Math.max(0, ANON_SEARCH_LIMIT - used),
    resetAt: resetAt.toISOString(),
  };
}

export async function getAnonymousRateLimitStatus(
  rawIp: string
): Promise<RateLimitStatus> {
  await ensureDbReady();
  const ipHash = hashClientIp(rawIp);
  const now = new Date();
  const windowStart = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);

  const activeEntries = await db
    .select({ windowTimestamp: rateLimits.windowTimestamp })
    .from(rateLimits)
    .where(
      and(
        eq(rateLimits.ipHash, ipHash),
        gt(rateLimits.windowTimestamp, windowStart)
      )
    )
    .orderBy(asc(rateLimits.windowTimestamp));

  const used = activeEntries.length;
  const oldest = activeEntries[0]?.windowTimestamp;

  return {
    limit: ANON_SEARCH_LIMIT,
    used,
    remaining: Math.max(0, ANON_SEARCH_LIMIT - used),
    resetAt: oldest
      ? new Date(oldest.getTime() + RATE_LIMIT_WINDOW_MS).toISOString()
      : null,
  };
}
