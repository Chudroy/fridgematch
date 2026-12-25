import path from "node:path";
import { Pool } from "pg";
import {
  drizzle as drizzlePg,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { env } from "@/env";
import { logger } from "@/lib/logger";
import { schema } from "@/db/schema";

type AppDatabase = NodePgDatabase<typeof schema>;

type DbGlobal = typeof globalThis & {
  __fridgematchDb?: AppDatabase;
  __fridgematchPool?: Pool;
  __fridgematchSchemaReady?: Promise<void>;
};

const g = globalThis as DbGlobal;

function getDb(): AppDatabase {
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
    logger.info(
      { driver: "node-postgres" },
      "Initialized PostgreSQL connection pool"
    );
    g.__fridgematchDb = drizzlePg(pool, { schema });
    return g.__fridgematchDb;
  }

  // In-memory embedded Postgres (PGlite) is used ONLY when running Vitest without DATABASE_URL.
  // Local dev and production both use PostgreSQL via DATABASE_URL (e.g. `pnpm db:up`).
  if (env.NODE_ENV !== "test") {
    throw new Error(
      "DATABASE_URL is not configured. Start the local PostgreSQL container with `pnpm db:up` and set DATABASE_URL in .env.local."
    );
  }

  throw new Error(
    "In-memory test database is not initialized. Call `await ensureDbReady()` before querying `db`."
  );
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
  if (env.DATABASE_URL) {
    getDb();
    return;
  }

  if (env.NODE_ENV !== "test") {
    throw new Error(
      "DATABASE_URL is not configured. Start the local PostgreSQL container with `pnpm db:up` and set DATABASE_URL in .env.local."
    );
  }

  g.__fridgematchSchemaReady ??= (async () => {
    const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
      import("@electric-sql/pglite"),
      import("drizzle-orm/pglite"),
      import("drizzle-orm/pglite/migrator"),
    ]);

    const pglite = new PGlite();
    await pglite.waitReady;

    const pgliteDb = drizzle(pglite, { schema });
    await migrate(pgliteDb, {
      migrationsFolder: path.resolve(process.cwd(), "drizzle"),
    });

    g.__fridgematchDb = pgliteDb as unknown as AppDatabase;
    logger.info(
      { driver: "pglite", mode: "test-memory" },
      "Initialized in-memory PostgreSQL (PGlite) with Drizzle migrations for tests"
    );
  })();

  await g.__fridgematchSchemaReady;
}

export async function checkDbHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  driver: "postgres" | "pglite-test";
}> {
  const start = performance.now();
  await ensureDbReady();
  await db.execute(sql`SELECT 1 AS ok`);
  const latencyMs = Math.round((performance.now() - start) * 100) / 100;
  return {
    ok: true,
    latencyMs,
    driver: env.DATABASE_URL ? "postgres" : "pglite-test",
  };
}
