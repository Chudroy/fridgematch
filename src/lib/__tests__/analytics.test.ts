import { describe, expect, it } from "vitest";
import type { BeforeSendEvent } from "@vercel/analytics";
import { sanitizeAnalyticsEvent } from "@/lib/analytics";

function makeEvent(
  url: string,
  type: BeforeSendEvent["type"] = "pageview"
): BeforeSendEvent {
  return { type, url };
}

describe("sanitizeAnalyticsEvent", () => {
  it("passes clean page URLs through unchanged while preserving event properties", () => {
    const event = makeEvent(
      "https://fridgematch.ngaritagoitia.com/",
      "pageview"
    );
    expect(sanitizeAnalyticsEvent(event)).toEqual({
      type: "pageview",
      url: "https://fridgematch.ngaritagoitia.com/",
    });
  });

  it("strips query strings and fragments without mutating the original event", () => {
    const event = makeEvent(
      "https://fridgematch.ngaritagoitia.com/?checkout=success&token=secret#results"
    );
    const result = sanitizeAnalyticsEvent(event);
    expect(result).toEqual({
      type: "pageview",
      url: "https://fridgematch.ngaritagoitia.com/",
    });
    expect(event.url).toBe(
      "https://fridgematch.ngaritagoitia.com/?checkout=success&token=secret#results"
    );
  });

  it("drops /api/ paths including auth callbacks", () => {
    expect(
      sanitizeAnalyticsEvent(
        makeEvent(
          "https://fridgematch.ngaritagoitia.com/api/auth/callback/google?code=123"
        )
      )
    ).toBeNull();
    expect(
      sanitizeAnalyticsEvent(
        makeEvent("https://fridgematch.ngaritagoitia.com/api/health")
      )
    ).toBeNull();
  });

  it("fails closed on malformed URLs", () => {
    expect(sanitizeAnalyticsEvent(makeEvent("not-a-valid-url"))).toBeNull();
    expect(sanitizeAnalyticsEvent(makeEvent(""))).toBeNull();
  });
});
