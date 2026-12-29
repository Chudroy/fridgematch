import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const BYPASS_PATHS = [
  "/api/webhooks/stripe",
  "/api/health",
  "/_vercel/insights",
];

function timingSafeMatch(actual: string, expected: string): boolean {
  const actualHash = crypto.createHash("sha256").update(actual).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(actualHash, expectedHash);
}

export function proxy(request: NextRequest) {
  const lockPassword = process.env.SITE_LOCK_PASSWORD?.trim();
  if (!lockPassword) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;
  if (
    BYPASS_PATHS.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return NextResponse.next();
  }

  const expectedUser = process.env.SITE_LOCK_USER?.trim() || "admin";
  const authHeader = request.headers.get("authorization");

  if (authHeader?.startsWith("Basic ")) {
    const decoded = Buffer.from(authHeader.slice(6), "base64").toString("utf8");
    const sep = decoded.indexOf(":");
    if (sep !== -1) {
      const user = decoded.slice(0, sep);
      const pass = decoded.slice(sep + 1);
      if (
        timingSafeMatch(user, expectedUser) &&
        timingSafeMatch(pass, lockPassword)
      ) {
        return NextResponse.next();
      }
    }
  }

  return new NextResponse("Authentication required.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="FridgeMatch Preview"',
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|_vercel/insights).*)"],
};
