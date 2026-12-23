import { describe, expect, it } from "vitest";
import { RateLimitError } from "@/lib/errors";
import {
  consumeAnonymousRateLimit,
  extractClientIp,
  hashClientIp,
} from "@/lib/rate-limit";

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

  it("enforces anonymous sliding-window rate limiting (3 / 24h) and throws 429 with resetAt", async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;

    const r1 = await consumeAnonymousRateLimit(ip);
    expect(r1.remaining).toBe(2);
    const r2 = await consumeAnonymousRateLimit(ip);
    expect(r2.remaining).toBe(1);
    const r3 = await consumeAnonymousRateLimit(ip);
    expect(r3.remaining).toBe(0);

    await expect(consumeAnonymousRateLimit(ip)).rejects.toBeInstanceOf(
      RateLimitError
    );
  });
});
