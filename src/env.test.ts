import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

function setTestEnv(overrides: Record<string, string | undefined>) {
  for (const key of Object.keys(process.env)) {
    delete process.env[key];
  }
  Object.assign(process.env, { NODE_ENV: "test", ...overrides });
}

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
  vi.resetModules();
});

const BASE_PROD_ENV = {
  MOCK_MODE: "false",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  BETTER_AUTH_SECRET: "a".repeat(32),
  OPENAI_API_KEY: "sk-test",
  STRIPE_SECRET_KEY: "sk_test_123",
  STRIPE_WEBHOOK_SECRET: "whsec_123",
  RATE_LIMIT_SALT: "salt-123",
};

describe("env configuration validation", () => {
  it("allows minimal config when MOCK_MODE=true and resolves mock service modes", async () => {
    setTestEnv({
      MOCK_MODE: "true",
      SEARCH_PROVIDER: "mock",
      BETTER_AUTH_URL: "",
      DAILY_LIVE_SEARCH_LIMIT: "",
    });
    vi.resetModules();

    const { env, serviceModes } = await import("@/env");
    expect(env.MOCK_MODE).toBe(true);
    expect(env.BETTER_AUTH_URL).toBeUndefined();
    expect(env.DAILY_LIVE_SEARCH_LIMIT).toBe(30);
    expect(serviceModes.database).toBe("pglite-test");
    expect(serviceModes.search).toBe("mock");
    expect(serviceModes.ai).toBe("mock");
    expect(serviceModes.stripe).toBe("mock");
    expect(serviceModes.oauthGithub).toBe(false);
    expect(serviceModes.oauthGoogle).toBe(false);
    expect(serviceModes.email).toBe("mock");
  });

  it("defaults MOCK_MODE=false (fail-closed) in production and throws when secrets are missing", async () => {
    setTestEnv({ NODE_ENV: "production" });
    vi.resetModules();

    await expect(import("@/env")).rejects.toThrow(
      /DATABASE_URL is required[\s\S]*BETTER_AUTH_SECRET is required[\s\S]*OPENAI_API_KEY is required[\s\S]*STRIPE_SECRET_KEY is required[\s\S]*STRIPE_WEBHOOK_SECRET is required[\s\S]*RATE_LIMIT_SALT is required/
    );
  });

  it.each([
    "DATABASE_URL",
    "BETTER_AUTH_SECRET",
    "OPENAI_API_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "RATE_LIMIT_SALT",
  ] as const)("rejects missing %s when MOCK_MODE=false", async (missingKey) => {
    const envWithoutKey: Record<string, string | undefined> = {
      ...BASE_PROD_ENV,
      SEARCH_PROVIDER: "tavily",
      TAVILY_API_KEY: "tvly-123",
    };
    delete envWithoutKey[missingKey];
    setTestEnv(envWithoutKey);
    vi.resetModules();

    await expect(import("@/env")).rejects.toThrow(
      new RegExp(`${missingKey} is required when MOCK_MODE is false`)
    );
  });

  it("rejects short BETTER_AUTH_SECRET and missing API key for each search provider when MOCK_MODE=false", async () => {
    setTestEnv({
      ...BASE_PROD_ENV,
      BETTER_AUTH_SECRET: "short-secret",
      SEARCH_PROVIDER: "tavily",
      TAVILY_API_KEY: "tvly-123",
    });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(
      /BETTER_AUTH_SECRET must be at least 32/
    );

    setTestEnv({ ...BASE_PROD_ENV, SEARCH_PROVIDER: "tavily" });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(/TAVILY_API_KEY is required/);

    setTestEnv({ ...BASE_PROD_ENV, SEARCH_PROVIDER: "serper" });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(/SERPER_API_KEY is required/);

    setTestEnv({ ...BASE_PROD_ENV, SEARCH_PROVIDER: "brave" });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(
      /BRAVE_SEARCH_API_KEY is required/
    );
  });

  it("coerces and bounds DAILY_LIVE_SEARCH_LIMIT", async () => {
    setTestEnv({ MOCK_MODE: "true", DAILY_LIVE_SEARCH_LIMIT: "42" });
    vi.resetModules();
    expect((await import("@/env")).env.DAILY_LIVE_SEARCH_LIMIT).toBe(42);

    setTestEnv({ MOCK_MODE: "true", DAILY_LIVE_SEARCH_LIMIT: "0" });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(
      /Invalid environment configuration/
    );

    setTestEnv({ MOCK_MODE: "true", DAILY_LIVE_SEARCH_LIMIT: "10001" });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(
      /Invalid environment configuration/
    );
  });

  it("parses complete production configuration and resolves live service modes", async () => {
    setTestEnv({
      ...BASE_PROD_ENV,
      SEARCH_PROVIDER: "tavily",
      TAVILY_API_KEY: "tvly-123",
      GITHUB_CLIENT_ID: "gh-id",
      GITHUB_CLIENT_SECRET: "gh-secret",
      GOOGLE_CLIENT_ID: "g-id",
      GOOGLE_CLIENT_SECRET: "g-secret",
      RESEND_API_KEY: "re_test_123",
    });
    vi.resetModules();

    const { serviceModes } = await import("@/env");
    expect(serviceModes).toEqual({
      database: "postgres",
      search: "tavily",
      ai: "openai",
      stripe: "stripe",
      oauthGithub: true,
      oauthGoogle: true,
      email: "resend",
    });

    setTestEnv({
      ...BASE_PROD_ENV,
      SEARCH_PROVIDER: "serper",
      SERPER_API_KEY: "serper-123",
    });
    vi.resetModules();
    expect((await import("@/env")).serviceModes.search).toBe("serper");

    setTestEnv({
      ...BASE_PROD_ENV,
      SEARCH_PROVIDER: "brave",
      BRAVE_SEARCH_API_KEY: "brave-123",
    });
    vi.resetModules();
    expect((await import("@/env")).serviceModes.search).toBe("brave");
  });
});
