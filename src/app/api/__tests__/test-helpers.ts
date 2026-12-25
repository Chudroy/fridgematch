import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { env, serviceModes } from "@/env";

let nextTestIpCounter = 1;

/**
 * Generates a deterministic, unique TEST-NET-2 IPv4/IPv6 address for each call
 * so rate-limit tests never collide or rely on Math.random().
 */
export function createUniqueTestIp(): string {
  const index = nextTestIpCounter++;
  const high = Math.floor(index / 250);
  const low = (index % 250) + 1;
  return `2001:db8::${high.toString(16)}:${low.toString(16)}`;
}

/**
 * Temporarily overrides mutable properties on `env` and always restores them.
 */
export async function withEnvOverrides<T>(
  overrides: Partial<{ -readonly [K in keyof typeof env]: (typeof env)[K] }>,
  fn: () => Promise<T> | T
): Promise<T> {
  const mutableEnv = env as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  for (const key of Object.keys(overrides)) {
    saved.set(key, mutableEnv[key]);
    mutableEnv[key] = overrides[key as keyof typeof overrides];
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of saved) {
      mutableEnv[key] = value;
    }
  }
}

/**
 * Temporarily overrides mutable properties on `serviceModes` and always restores them.
 */
export async function withServiceModes<T>(
  overrides: Partial<{
    -readonly [K in keyof typeof serviceModes]: (typeof serviceModes)[K];
  }>,
  fn: () => Promise<T> | T
): Promise<T> {
  const mutableModes = serviceModes as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  for (const key of Object.keys(overrides)) {
    saved.set(key, mutableModes[key]);
    mutableModes[key] = overrides[key as keyof typeof overrides];
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of saved) {
      mutableModes[key] = value;
    }
  }
}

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
