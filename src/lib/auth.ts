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
      isDemo: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        if (env.MOCK_MODE) {
          mockMagicLinks.set(email.toLowerCase(), { url, createdAt: Date.now() });
        }
        // TODO (Production): Plug in Resend, Postmark, or SES here to send real magic-link emails.
        logger.info(
          { email, mockMode: env.MOCK_MODE, magicLinkUrl: env.MOCK_MODE ? url : "[REDACTED]" },
          "Magic link generated"
        );
      },
    }),
    nextCookies(),
  ],
});
