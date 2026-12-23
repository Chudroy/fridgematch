import { NextResponse } from "next/server";
import {
  searchRequestSchema,
  type SearchResponse,
  type SessionUser,
} from "@/lib/types";
import {
  normalizeSearchInput,
  type NormalizedQuery,
} from "@/lib/search/normalize";
import {
  countRecentLiveSearches,
  getCachedSearch,
  setCachedSearch,
} from "@/lib/search/cache";
import { env, serviceModes } from "@/env";
import { searchWebRecipes } from "@/lib/search/web-search";
import { extractAndRankRecipes } from "@/lib/search/extract-recipes";
import { getSessionUser } from "@/lib/session";
import {
  consumeAnonymousRateLimit,
  extractClientIp,
} from "@/lib/rate-limit";
import { deductSearchCredit, refundSearchCredit } from "@/lib/credits";
import {
  AppError,
  BadRequestError,
  UnauthorizedError,
  handleApiError,
} from "@/lib/errors";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

function measureLatencyMs(startedAt: number): number {
  return Math.max(1, Math.round((performance.now() - startedAt) * 100) / 100);
}

async function parseNormalizedSearch(request: Request): Promise<NormalizedQuery> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON.");
  }

  const parsed = searchRequestSchema.parse(rawBody);
  const normalized = normalizeSearchInput(
    parsed.ingredients,
    parsed.dietaryFilters
  );

  if (normalized.ingredients.length === 0) {
    throw new BadRequestError("Enter at least 1 valid ingredient.");
  }

  return normalized;
}

async function enforceAnonymousPolicy(
  request: Request,
  normalized: NormalizedQuery
): Promise<SearchResponse["rateLimit"]> {
  if (normalized.dietaryFilters.length > 0) {
    throw new UnauthorizedError(
      "Dietary filters require an account. Sign in for 5 free credits."
    );
  }

  const clientIp = extractClientIp(request);
  const status = await consumeAnonymousRateLimit(clientIp);
  return {
    limit: status.limit,
    remaining: status.remaining,
    resetAt: status.resetAt,
  };
}

async function runLiveSearchWithCredits(
  normalized: NormalizedQuery,
  user: SessionUser | null
) {
  let creditsRemaining: number | null = null;
  let creditDeducted = false;

  if (user) {
    creditsRemaining = await deductSearchCredit(user.id);
    creditDeducted = true;
  }

  try {
    const webSearchOutput = await searchWebRecipes(
      normalized.ingredients,
      normalized.dietaryFilters
    );
    const extractionOutput = await extractAndRankRecipes(
      normalized.ingredients,
      normalized.dietaryFilters,
      webSearchOutput.results
    );

    return {
      webSearchOutput,
      extractionOutput,
      creditsRemaining,
      creditDeducted,
    };
  } catch (upstreamErr) {
    if (user && creditDeducted) {
      await refundSearchCredit(user.id);
      logger.info(
        { userId: user.id },
        "Refunded search credit after upstream error"
      );
    }
    throw upstreamErr;
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();

  try {
    const normalized = await parseNormalizedSearch(request);
    const user = await getSessionUser(request.headers);
    const rateLimit = user
      ? null
      : await enforceAnonymousPolicy(request, normalized);

    // 1. Check PostgreSQL 7-day search_cache
    const cached = await getCachedSearch(normalized.cacheKey);
    if (cached) {
      const cacheLatencyMs = measureLatencyMs(startedAt);
      logger.info(
        {
          cacheHit: true,
          cacheKey: normalized.cacheKey,
          latencyMs: cacheLatencyMs,
          userId: user?.id ?? "anonymous",
          resultCount: cached.results.length,
        },
        "Served recipe search from Postgres cache"
      );

      const cachedResponse: SearchResponse = {
        cacheKey: normalized.cacheKey,
        cacheHit: true,
        latencyMs: cacheLatencyMs,
        normalizedIngredients: normalized.ingredients,
        dietaryFilters: normalized.dietaryFilters,
        recipes: cached.results,
        provider: cached.sourceProvider,
        aiProvider: cached.aiProvider,
        creditsRemaining: user ? user.credits : null,
        creditDeducted: false,
        rateLimit,
      };
      return NextResponse.json(cachedResponse, { status: 200 });
    }

    // 2. Global daily live-search circuit breaker (cached searches above remain free & unlimited)
    if (serviceModes.search !== "mock") {
      const recentLiveCount = await countRecentLiveSearches();
      if (recentLiveCount >= env.DAILY_LIVE_SEARCH_LIMIT) {
        logger.warn(
          { recentLiveCount, limit: env.DAILY_LIVE_SEARCH_LIMIT },
          "Global daily live-search circuit breaker triggered"
        );
        throw new AppError(
          "Daily live recipe search capacity has been reached. Cached searches still work—please try again tomorrow.",
          503,
          "DAILY_CAPACITY_REACHED"
        );
      }
    }

    // 3. Cache miss: deduct credit atomically and run live web + AI pipeline
    const {
      webSearchOutput,
      extractionOutput,
      creditsRemaining,
      creditDeducted,
    } = await runLiveSearchWithCredits(normalized, user);

    // 3. Write-through persistence to search_cache (7-day TTL) — skip caching empty results
    if (extractionOutput.recipes.length > 0) {
      await setCachedSearch({
        cacheKey: normalized.cacheKey,
        normalizedIngredients: normalized.ingredients,
        dietaryFilters: normalized.dietaryFilters,
        results: extractionOutput.recipes,
        sourceProvider: webSearchOutput.provider,
        aiProvider: extractionOutput.aiProvider,
      });
    }

    const liveLatencyMs = measureLatencyMs(startedAt);
    logger.info(
      {
        cacheHit: false,
        cacheKey: normalized.cacheKey,
        latencyMs: liveLatencyMs,
        provider: webSearchOutput.provider,
        aiProvider: extractionOutput.aiProvider,
        userId: user?.id ?? "anonymous",
        resultCount: extractionOutput.recipes.length,
        creditsRemaining,
      },
      "Completed live recipe search and cached results"
    );

    const liveResponse: SearchResponse = {
      cacheKey: normalized.cacheKey,
      cacheHit: false,
      latencyMs: liveLatencyMs,
      normalizedIngredients: normalized.ingredients,
      dietaryFilters: normalized.dietaryFilters,
      recipes: extractionOutput.recipes,
      provider: webSearchOutput.provider,
      aiProvider: extractionOutput.aiProvider,
      creditsRemaining,
      creditDeducted,
      rateLimit,
    };
    return NextResponse.json(liveResponse, { status: 200 });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/search" });
  }
}
