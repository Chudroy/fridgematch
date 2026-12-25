import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { env, runtimeSecrets } from "@/env";
import { getApiMessages } from "@/lib/i18n/api-messages";
import { DEFAULT_LOCALE, getLocaleFromHeaders } from "@/lib/i18n/locale";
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

    logger.info(
      { email: to, kind, provider: "resend" },
      "Auth email sent via Resend"
    );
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

const githubClientId = env.GITHUB_CLIENT_ID;
const githubClientSecret = env.GITHUB_CLIENT_SECRET;
const googleClientId = env.GOOGLE_CLIENT_ID;
const googleClientSecret = env.GOOGLE_CLIENT_SECRET;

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
    sendVerificationEmail: async ({ user, url }, request) => {
      const locale = request
        ? getLocaleFromHeaders(request.headers)
        : DEFAULT_LOCALE;
      const emailTpl = getApiMessages(locale).authEmails;
      await sendAuthEmail({
        to: user.email,
        subject: emailTpl.verifySubject,
        text: emailTpl.verifyText(url),
        html: emailTpl.verifyHtml(url),
        url,
        kind: "email-verification",
      });
    },
  },
  socialProviders: {
    ...(githubClientId && githubClientSecret
      ? {
          github: {
            clientId: githubClientId,
            clientSecret: githubClientSecret,
          },
        }
      : {}),
    ...(googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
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
      sendMagicLink: async ({ email, url }, ctx) => {
        const hdrs = ctx?.headers ?? ctx?.request?.headers;
        const locale = hdrs ? getLocaleFromHeaders(hdrs) : DEFAULT_LOCALE;
        const emailTpl = getApiMessages(locale).authEmails;
        await sendAuthEmail({
          to: email,
          subject: emailTpl.magicSubject,
          text: emailTpl.magicText(url),
          html: emailTpl.magicHtml(url),
          url,
          kind: "magic-link",
        });
      },
    }),
    nextCookies(),
  ],
});
