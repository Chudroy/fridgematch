import crypto from "node:crypto";
import { ensureDbReady } from "@/db";
import { auth } from "@/lib/auth";

export function extractCookieHeader(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  if (cookies.length > 0) {
    return cookies.map((c) => c.split(";")[0]).join("; ");
  }
  const single = response.headers.get("set-cookie");
  return single ? single.split(";")[0] : "";
}

export async function createAuthenticatedTestUser(label = "tester"): Promise<{
  userId: string;
  email: string;
  credits: number;
  cookieHeader: string;
}> {
  await ensureDbReady();
  const id = crypto.randomUUID().slice(0, 8);
  const email = `${label}-${id}@example.com`;
  const response = await auth.api.signUpEmail({
    body: {
      email,
      password: "TestPassword123!",
      name: `Test ${label}`,
    },
    asResponse: true,
  });

  if (!response.ok) {
    throw new Error(`Failed to create test user: ${response.status}`);
  }

  const body = (await response.json()) as {
    user: { id: string; email: string; credits?: number };
  };

  return {
    userId: body.user.id,
    email: body.user.email,
    credits: body.user.credits ?? 5,
    cookieHeader: extractCookieHeader(response),
  };
}
