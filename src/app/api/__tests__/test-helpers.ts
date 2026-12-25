import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { users } from "@/db/schema";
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
  return single ? (single.split(";")[0] ?? "") : "";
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
  const password = "TestPassword123!";

  const signUpRes = await auth.api.signUpEmail({
    body: {
      email,
      password,
      name: `Test ${label}`,
    },
    asResponse: true,
  });

  if (!signUpRes.ok) {
    throw new Error(`Failed to create test user: ${signUpRes.status}`);
  }

  const signUpBody = (await signUpRes.json()) as {
    user: { id: string; email: string; credits?: number };
  };

  // Mark email verified and sign in so tests exercise the real verification-gated flow
  await db
    .update(users)
    .set({ emailVerified: true })
    .where(eq(users.id, signUpBody.user.id));

  const signInRes = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });

  if (!signInRes.ok) {
    throw new Error(
      `Failed to sign in verified test user: ${signInRes.status}`
    );
  }

  return {
    userId: signUpBody.user.id,
    email: signUpBody.user.email,
    credits: signUpBody.user.credits ?? 5,
    cookieHeader: extractCookieHeader(signInRes),
  };
}
