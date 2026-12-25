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

describe("env configuration validation", () => {
  it("allows minimal config when MOCK_MODE=true and resolves mock service modes", async () => {
    setTestEnv({ MOCK_MODE: "true", SEARCH_PROVIDER: "mock" });
    vi.resetModules();

    const { env, serviceModes } = await import("@/env");
    expect(env.MOCK_MODE).toBe(true);
    expect(serviceModes.database).toBe("pglite-test");
    expect(serviceModes.search).toBe("mock");
    expect(serviceModes.ai).toBe("mock");
    expect(serviceModes.stripe).toBe("mock");
    expect(serviceModes.oauthGithub).toBe(false);
    expect(serviceModes.oauthGoogle).toBe(false);
    expect(serviceModes.email).toBe("mock");
  });

  it("throws descriptive error when MOCK_MODE=false and required production keys are missing", async () => {
    setTestEnv({ MOCK_MODE: "false", SEARCH_PROVIDER: "tavily" });
    vi.resetModules();

    await expect(import("@/env")).rejects.toThrow(
      /Invalid environment configuration/
    );
  });

  it("rejects short BETTER_AUTH_SECRET and missing search provider API keys when MOCK_MODE=false", async () => {
    const baseProd = {
      MOCK_MODE: "false",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      BETTER_AUTH_SECRET: "short-secret",
      OPENAI_API_KEY: "sk-test",
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      RATE_LIMIT_SALT: "salt-123",
    };

    setTestEnv({ ...baseProd, SEARCH_PROVIDER: "serper" });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(
      /BETTER_AUTH_SECRET must be at least 32/
    );

    setTestEnv({
      ...baseProd,
      BETTER_AUTH_SECRET: "a".repeat(32),
      SEARCH_PROVIDER: "brave",
    });
    vi.resetModules();
    await expect(import("@/env")).rejects.toThrow(
      /BRAVE_SEARCH_API_KEY is required/
    );
  });

  it("parses complete production configuration and resolves live service modes", async () => {
    setTestEnv({
      MOCK_MODE: "false",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      BETTER_AUTH_SECRET: "a".repeat(32),
      OPENAI_API_KEY: "sk-test",
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      RATE_LIMIT_SALT: "salt-123",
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
  });
});
