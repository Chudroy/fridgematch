import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { env, runtimeSecrets, serviceModes } from "@/env";
import { logger } from "@/lib/logger";

// In-memory store for dev/mock magic links so reviewers can sign in without SMTP
type MagicLinkStoreGlobal = typeof globalThis & {
  __fridgematchMockMagicLinks?: Map<string, { url: string; createdAt: number }>;
};

const g = globalThis as MagicLinkStoreGlobal;
const mockMagicLinks =
  g.__fridgematchMockMagicLinks ?? new Map<string, { url: string; createdAt: number }>();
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

export const auth = betterAuth({
  secret: runtimeSecrets.betterAuthSecret,
  baseURL: runtimeSecrets.betterAuthUrl,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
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
              to: [email],
              subject: "Sign in to FridgeMatch",
              text: `Sign in to FridgeMatch using this link:\n\n${url}\n\nIf you did not request this, you can safely ignore this email.`,
              html: `<p>Click below to sign in to <strong>FridgeMatch</strong>:</p><p><a href="${url}">Sign in to FridgeMatch</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
            }),
            signal: AbortSignal.timeout(10_000),
          });

          if (!res.ok) {
            const detail = await res.text().catch(() => "");
            logger.error(
              { email, status: res.status, detail: detail.slice(0, 200) },
              "Resend magic-link delivery failed"
            );
            throw new Error("Could not send magic sign-in email.");
          }

          logger.info({ email, provider: "resend" }, "Magic link email sent via Resend");
          return;
        }

        if (env.MOCK_MODE) {
          mockMagicLinks.set(email.toLowerCase(), { url, createdAt: Date.now() });
        }
        logger.info(
          { email, mockMode: env.MOCK_MODE, magicLinkUrl: env.MOCK_MODE ? url : "[REDACTED]" },
          "Magic link generated (mock mode)"
        );
      },
    }),
    nextCookies(),
  ],
});
