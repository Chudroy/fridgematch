import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { env } from "@/env";
import { logger } from "@/lib/logger";
import * as schema from "@/db/schema";

export type AppDatabase = NodePgDatabase<typeof schema>;

const LOCAL_DDL = `
CREATE TABLE IF NOT EXISTS "users" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "email_verified" boolean NOT NULL DEFAULT false,
  "image" text,
  "credits" integer NOT NULL DEFAULT 5,
  "is_demo" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "token" text NOT NULL UNIQUE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "ip_address" text,
  "user_agent" text,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "account_id" text NOT NULL,
  "provider_id" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "access_token" text,
  "refresh_token" text,
  "id_token" text,
  "access_token_expires_at" timestamptz,
  "refresh_token_expires_at" timestamptz,
  "scope" text,
  "password" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "verifications" (
  "id" text PRIMARY KEY NOT NULL,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "search_cache" (
  "cache_key" text PRIMARY KEY NOT NULL,
  "normalized_ingredients" jsonb NOT NULL,
  "dietary_filters" jsonb NOT NULL,
  "results" jsonb NOT NULL,
  "source_provider" text NOT NULL,
  "ai_provider" text NOT NULL DEFAULT 'openai',
  "hit_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS "search_cache_expires_at_idx" ON "search_cache" ("expires_at");

CREATE TABLE IF NOT EXISTS "saved_recipes" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "recipe_url" text NOT NULL,
  "title" text NOT NULL,
  "source_domain" text NOT NULL,
  "rating" double precision,
  "cook_time" text,
  "matched_ingredients" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "missing_ingredients" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "saved_recipes_user_url_unique" ON "saved_recipes" ("user_id", "recipe_url");
CREATE INDEX IF NOT EXISTS "saved_recipes_user_id_idx" ON "saved_recipes" ("user_id");

CREATE TABLE IF NOT EXISTS "stripe_events" (
  "event_id" text PRIMARY KEY NOT NULL,
  "event_type" text NOT NULL,
  "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "credits_added" integer NOT NULL DEFAULT 0,
  "processed_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "rate_limits" (
  "id" text PRIMARY KEY NOT NULL,
  "ip_hash" text NOT NULL,
  "window_timestamp" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "rate_limits_ip_window_idx" ON "rate_limits" ("ip_hash", "window_timestamp");
`;

type DbGlobal = typeof globalThis & {
  __fridgematchDb?: AppDatabase;
  __fridgematchPool?: Pool;
  __fridgematchPglite?: PGlite;
  __fridgematchSchemaReady?: Promise<void>;
};

const g = globalThis as DbGlobal;

export function getDb(): AppDatabase {
  if (g.__fridgematchDb) {
    return g.__fridgematchDb;
  }

  if (env.DATABASE_URL) {
    const pool =
      g.__fridgematchPool ??
      new Pool({
        connectionString: env.DATABASE_URL,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      });
    g.__fridgematchPool = pool;
    logger.info({ driver: "node-postgres" }, "Initialized PostgreSQL connection pool");
    g.__fridgematchDb = drizzlePg(pool, { schema });
    return g.__fridgematchDb;
  }

  // Local embedded Postgres (PGlite) used when DATABASE_URL is not provided in MOCK_MODE.
  // Lazily initialized on first runtime access so build workers never contend on file locks.
  if (!g.__fridgematchPglite) {
    if (env.NODE_ENV === "test") {
      g.__fridgematchPglite = new PGlite();
    } else {
      const dataDir = path.join(process.cwd(), ".data", "fridgematch-pglite");
      fs.mkdirSync(dataDir, { recursive: true });
      g.__fridgematchPglite = new PGlite(dataDir);
    }
    logger.info(
      { driver: "pglite", mode: env.NODE_ENV === "test" ? "memory" : "persisted" },
      "Initialized local embedded PostgreSQL (PGlite) for mock mode"
    );
  }

  g.__fridgematchDb = drizzlePglite(g.__fridgematchPglite, {
    schema,
  }) as unknown as AppDatabase;
  return g.__fridgematchDb;
}

// Lazy proxy so importing `db` at module load time does not open connections during `next build`.
export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export async function ensureDbReady(): Promise<void> {
  getDb();
  if (env.DATABASE_URL) {
    return;
  }
  if (!g.__fridgematchSchemaReady) {
    g.__fridgematchSchemaReady = (async () => {
      if (g.__fridgematchPglite) {
        await g.__fridgematchPglite.waitReady;
        await g.__fridgematchPglite.exec(LOCAL_DDL);
      }
    })();
  }
  await g.__fridgematchSchemaReady;
}

export async function checkDbHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  driver: "postgres" | "pglite-mock";
}> {
  const start = performance.now();
  await ensureDbReady();
  await db.execute(sql`SELECT 1 AS ok`);
  const latencyMs = Math.round((performance.now() - start) * 100) / 100;
  return {
    ok: true,
    latencyMs,
    driver: env.DATABASE_URL ? "postgres" : "pglite-mock",
  };
}
