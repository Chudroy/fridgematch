import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { env, runtimeSecrets, serviceModes } from "@/env";
import { logger } from "@/lib/logger";

// In-memory store for dev/mock auth links (magic link & email verification)
type AuthPreviewStoreGlobal = typeof globalThis & {
  __fridgematchMockMagicLinks?: Map<string, { url: string; createdAt: number }>;
};

const g = globalThis as AuthPreviewStoreGlobal;
const mockMagicLinks =
  g.__fridgematchMockMagicLinks ??
  new Map<string, { url: string; createdAt: number }>();
g.__fridgematchMockMagicLinks = mockMagicLinks;

export function getLatestMockMagicLink(email: string): string | null {
  if (!env.MOCK_MODE) {
    return null;
  }
  const entry = mockMagicLinks.get(email.toLowerCase());
  if (!entry) {
    return null;
  }
  // Expire preview link after 10 minutes
  if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
    mockMagicLinks.delete(email.toLowerCase());
    return null;
  }
  return entry.url;
}

async function sendAuthEmail({
  to,
  subject,
  text,
  html,
  url,
  kind,
}: {
  to: string;
  subject: string;
  text: string;
  html: string;
  url: string;
  kind: "magic-link" | "email-verification";
}) {
  if (env.RESEND_API_KEY) {
    const from = env.EMAIL_FROM ?? "FridgeMatch <onboarding@resend.dev>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      logger.error(
        { email: to, kind, status: res.status, detail: detail.slice(0, 200) },
        "Resend auth email delivery failed"
      );
      throw new Error("Could not send authentication email.");
    }

    logger.info({ email: to, kind, provider: "resend" }, "Auth email sent via Resend");
    return;
  }

  if (env.MOCK_MODE) {
    mockMagicLinks.set(to.toLowerCase(), { url, createdAt: Date.now() });
    logger.info(
      { email: to, kind, mockMode: true, authUrl: url },
      "Auth link generated (mock mode)"
    );
    return;
  }

  logger.error(
    { email: to, kind },
    "Auth email could not be delivered: RESEND_API_KEY is not configured"
  );
  throw new Error("Email delivery is not configured on the server.");
}

export const auth = betterAuth({
  secret: runtimeSecrets.betterAuthSecret,
  baseURL: runtimeSecrets.betterAuthUrl,
  trustedOrigins: [runtimeSecrets.betterAuthUrl],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  advanced: {
    ipAddress: {
      ipAddressHeaders: [
        "x-vercel-forwarded-for",
        "x-real-ip",
        "x-forwarded-for",
      ],
    },
  },
  rateLimit: {
    enabled: env.NODE_ENV === "production",
    window: 60,
    max: 60,
    customRules: {
      "/sign-up/email": { window: 600, max: 3 },
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-in/magic-link": { window: 600, max: 3 },
      "/send-verification-email": { window: 600, max: 3 },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 3600,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail({
        to: user.email,
        subject: "Verify your FridgeMatch email",
        text: `Verify your email address to activate your FridgeMatch account:\n\n${url}\n\nThis link expires in 1 hour. If you did not create an account, you can safely ignore this email.`,
        html: `<p>Welcome to <strong>FridgeMatch</strong>! Click below to verify your email address:</p><p><a href="${url}">Verify email address</a></p><p>This link expires in 1 hour. If you did not create an account, you can safely ignore this email.</p>`,
        url,
        kind: "email-verification",
      });
    },
  },
  socialProviders: {
    ...(serviceModes.oauthGithub
      ? {
          github: {
            clientId: env.GITHUB_CLIENT_ID!,
            clientSecret: env.GITHUB_CLIENT_SECRET!,
          },
        }
      : {}),
    ...(serviceModes.oauthGoogle
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
          },
        }
      : {}),
  },
  user: {
    additionalFields: {
      credits: {
        type: "number",
        required: false,
        defaultValue: 5,
        input: false,
      },
    },
  },
  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        await sendAuthEmail({
          to: email,
          subject: "Sign in to FridgeMatch",
          text: `Sign in to FridgeMatch using this link:\n\n${url}\n\nIf you did not request this, you can safely ignore this email.`,
          html: `<p>Click below to sign in to <strong>FridgeMatch</strong>:</p><p><a href="${url}">Sign in to FridgeMatch</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
          url,
          kind: "magic-link",
        });
      },
    }),
    nextCookies(),
  ],
});
