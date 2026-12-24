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
import { getApiMessages } from "@/lib/i18n/api-messages";
import { getLocaleFromHeaders, type Locale } from "@/lib/i18n/locale";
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

async function parseNormalizedSearch(
  request: Request,
  headerLocale: Locale
): Promise<NormalizedQuery> {
  const apiMsg = getApiMessages(headerLocale);
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new BadRequestError(apiMsg.invalidJson);
  }

  const parsed = searchRequestSchema.parse(rawBody);
  const locale = parsed.locale ?? headerLocale;
  const normalized = normalizeSearchInput(
    parsed.ingredients,
    parsed.dietaryFilters,
    locale
  );

  if (normalized.ingredients.length === 0) {
    throw new BadRequestError(getApiMessages(locale).minOneIngredient);
  }

  return normalized;
}

async function enforceAnonymousPolicy(
  request: Request,
  normalized: NormalizedQuery
): Promise<SearchResponse["rateLimit"]> {
  if (normalized.dietaryFilters.length > 0) {
    throw new UnauthorizedError(
      getApiMessages(normalized.locale).dietaryRequiresAccount
    );
  }

  const clientIp = extractClientIp(request);
  const status = await consumeAnonymousRateLimit(clientIp, normalized.locale);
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
      normalized.dietaryFilters,
      normalized.locale
    );
    const extractionOutput = await extractAndRankRecipes(
      normalized.ingredients,
      normalized.dietaryFilters,
      webSearchOutput.results,
      normalized.locale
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
  let responseLocale: Locale = getLocaleFromHeaders(request.headers);

  try {
    const normalized = await parseNormalizedSearch(request, responseLocale);
    responseLocale = normalized.locale;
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
          locale: normalized.locale,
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
          getApiMessages(responseLocale).dailyCapacityReached,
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
        locale: normalized.locale,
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
    return handleApiError(err, { route: "POST /api/search" }, responseLocale);
  }
}
