import { z } from "zod";

const emptyToUndefined = (val: unknown) =>
  typeof val === "string" && val.trim() === "" ? undefined : val;

const optionalString = z.preprocess(
  emptyToUndefined,
  z.string().min(1).optional()
);
const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    MOCK_MODE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),

    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),

    // Database
    DATABASE_URL: optionalString,

    // Better Auth
    BETTER_AUTH_SECRET: optionalString,
    BETTER_AUTH_URL: optionalUrl,
    GITHUB_CLIENT_ID: optionalString,
    GITHUB_CLIENT_SECRET: optionalString,
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    RESEND_API_KEY: optionalString,
    EMAIL_FROM: optionalString,

    // Web Search
    SEARCH_PROVIDER: z
      .enum(["tavily", "serper", "brave", "mock"])
      .default("tavily"),
    TAVILY_API_KEY: optionalString,
    SERPER_API_KEY: optionalString,
    BRAVE_SEARCH_API_KEY: optionalString,

    // AI SDK
    OPENAI_API_KEY: optionalString,
    OPENAI_MODEL: z.string().min(1).default("gpt-4o-mini"),

    // Stripe
    STRIPE_SECRET_KEY: optionalString,
    STRIPE_WEBHOOK_SECRET: optionalString,

    // Rate limiting & logging
    RATE_LIMIT_SALT: optionalString,
    DAILY_LIVE_SEARCH_LIMIT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(10_000).default(30)
    ),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
  })
  .superRefine((data, ctx) => {
    if (data.MOCK_MODE) {
      return;
    }

    const requireKey = (key: keyof typeof data, label: string) => {
      if (!data[key]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${label} is required when MOCK_MODE is false.`,
        });
      }
    };

    requireKey("DATABASE_URL", "DATABASE_URL");
    requireKey("BETTER_AUTH_SECRET", "BETTER_AUTH_SECRET");
    requireKey("OPENAI_API_KEY", "OPENAI_API_KEY");
    requireKey("STRIPE_SECRET_KEY", "STRIPE_SECRET_KEY");
    requireKey("STRIPE_WEBHOOK_SECRET", "STRIPE_WEBHOOK_SECRET");
    requireKey("RATE_LIMIT_SALT", "RATE_LIMIT_SALT");

    if (data.BETTER_AUTH_SECRET && data.BETTER_AUTH_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["BETTER_AUTH_SECRET"],
        message: "BETTER_AUTH_SECRET must be at least 32 characters long.",
      });
    }

    if (data.SEARCH_PROVIDER === "tavily" && !data.TAVILY_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TAVILY_API_KEY"],
        message:
          "TAVILY_API_KEY is required when SEARCH_PROVIDER=tavily and MOCK_MODE=false.",
      });
    }

    if (data.SEARCH_PROVIDER === "serper" && !data.SERPER_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SERPER_API_KEY"],
        message:
          "SERPER_API_KEY is required when SEARCH_PROVIDER=serper and MOCK_MODE=false.",
      });
    }

    if (data.SEARCH_PROVIDER === "brave" && !data.BRAVE_SEARCH_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["BRAVE_SEARCH_API_KEY"],
        message:
          "BRAVE_SEARCH_API_KEY is required when SEARCH_PROVIDER=brave and MOCK_MODE=false.",
      });
    }
  });

type Env = z.infer<typeof envSchema>;

function parseEnv(): Env {
  // During Next.js static build or vitest without env file, fall back safely if MOCK_MODE is unset only in test
  const rawInput: Record<string, string | undefined> = {
    ...process.env,
    MOCK_MODE:
      process.env.MOCK_MODE ??
      (process.env.NODE_ENV === "test" ? "true" : undefined),
  };

  const parsed = envSchema.safeParse(rawInput);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("\n");

    throw new Error(
      `Invalid environment configuration:\n${formatted}\n\nSet missing variables in .env.local or enable MOCK_MODE=true for local development.`
    );
  }

  return parsed.data;
}

export const env = parseEnv();

function resolveSearchMode(parsedEnv: Env) {
  if (parsedEnv.SEARCH_PROVIDER === "tavily" && parsedEnv.TAVILY_API_KEY) {
    return "tavily" as const;
  }
  if (parsedEnv.SEARCH_PROVIDER === "serper" && parsedEnv.SERPER_API_KEY) {
    return "serper" as const;
  }
  if (parsedEnv.SEARCH_PROVIDER === "brave" && parsedEnv.BRAVE_SEARCH_API_KEY) {
    return "brave" as const;
  }
  return "mock" as const;
}

export const serviceModes = {
  database: env.DATABASE_URL ? ("postgres" as const) : ("pglite-test" as const),
  search: resolveSearchMode(env),
  ai: env.OPENAI_API_KEY ? ("openai" as const) : ("mock" as const),
  stripe: env.STRIPE_SECRET_KEY ? ("stripe" as const) : ("mock" as const),
  oauthGithub: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
  oauthGoogle: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  email: env.RESEND_API_KEY ? ("resend" as const) : ("mock" as const),
};

export const runtimeSecrets = {
  betterAuthSecret:
    env.BETTER_AUTH_SECRET ??
    "fridgematch-mock-secret-only-for-local-development-32chars",
  betterAuthUrl: env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL,
  rateLimitSalt: env.RATE_LIMIT_SALT ?? "fridgematch-mock-rate-limit-salt",
};
