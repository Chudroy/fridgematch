import { and, count, eq, gt, ne, sql } from "drizzle-orm";
import { db, ensureDbReady } from "@/db";
import { searchCache } from "@/db/schema";
import type { DietaryFilter, RecipeResult } from "@/lib/types";

export const CACHE_TTL_DAYS = 7;
export const CACHE_TTL_MS = CACHE_TTL_DAYS * 24 * 60 * 60 * 1000;

export interface CachedSearchHit {
  cacheKey: string;
  results: RecipeResult[];
  sourceProvider: string;
  aiProvider: string;
  hitCount: number;
  createdAt: Date;
  expiresAt: Date;
}

export async function getCachedSearch(
  cacheKey: string
): Promise<CachedSearchHit | null> {
  await ensureDbReady();
  const now = new Date();

  const [row] = await db
    .select()
    .from(searchCache)
    .where(and(eq(searchCache.cacheKey, cacheKey), gt(searchCache.expiresAt, now)))
    .limit(1);

  if (!row) {
    return null;
  }

  // Increment hit count asynchronously / atomically
  await db
    .update(searchCache)
    .set({ hitCount: sql`${searchCache.hitCount} + 1` })
    .where(eq(searchCache.cacheKey, cacheKey));

  return {
    cacheKey: row.cacheKey,
    results: row.results,
    sourceProvider: row.sourceProvider,
    aiProvider: row.aiProvider,
    hitCount: row.hitCount + 1,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
}

export async function countRecentLiveSearches(
  windowMs = 24 * 60 * 60 * 1000
): Promise<number> {
  await ensureDbReady();
  const cutoff = new Date(Date.now() - windowMs);

  const [{ total }] = await db
    .select({ total: count() })
    .from(searchCache)
    .where(
      and(
        gt(searchCache.createdAt, cutoff),
        ne(searchCache.sourceProvider, "mock")
      )
    );

  return total;
}

export async function setCachedSearch(params: {
  cacheKey: string;
  normalizedIngredients: string[];
  dietaryFilters: DietaryFilter[];
  results: RecipeResult[];
  sourceProvider: string;
  aiProvider: string;
}): Promise<void> {
  await ensureDbReady();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CACHE_TTL_MS);

  await db
    .insert(searchCache)
    .values({
      cacheKey: params.cacheKey,
      normalizedIngredients: params.normalizedIngredients,
      dietaryFilters: params.dietaryFilters,
      results: params.results,
      sourceProvider: params.sourceProvider,
      aiProvider: params.aiProvider,
      hitCount: 0,
      createdAt: now,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: searchCache.cacheKey,
      set: {
        results: params.results,
        sourceProvider: params.sourceProvider,
        aiProvider: params.aiProvider,
        createdAt: now,
        expiresAt,
      },
    });
}
