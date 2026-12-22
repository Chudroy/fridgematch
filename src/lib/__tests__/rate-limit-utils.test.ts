import { describe, expect, it } from "vitest";
import { extractClientIp, hashClientIp } from "@/lib/rate-limit";

describe("rate-limit utilities", () => {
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

  it("falls back to x-real-ip and then 127.0.0.1", () => {
    const withRealIp = new Request("http://localhost/api/search", {
      headers: { "x-real-ip": " 198.51.100.42 " },
    });
    expect(extractClientIp(withRealIp)).toBe("198.51.100.42");

    const plain = new Request("http://localhost/api/search");
    expect(extractClientIp(plain)).toBe("127.0.0.1");
  });
});
