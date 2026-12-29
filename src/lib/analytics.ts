import type { BeforeSendEvent } from "@vercel/analytics";

export function sanitizeAnalyticsEvent(
  event: BeforeSendEvent
): BeforeSendEvent | null {
  try {
    const parsed = new URL(event.url);
    if (parsed.pathname.startsWith("/api/")) {
      return null;
    }
    parsed.search = "";
    parsed.hash = "";
    return {
      ...event,
      url: parsed.toString(),
    };
  } catch {
    return null;
  }
}
