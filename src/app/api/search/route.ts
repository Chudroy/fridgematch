import { NextResponse } from "next/server";
import { searchRequestSchema, type SearchResponse } from "@/lib/types";
import { normalizeSearchInput } from "@/lib/search/normalize";
import { getCachedSearch, setCachedSearch } from "@/lib/search/cache";
import { searchWebRecipes } from "@/lib/search/web-search";
import { extractAndRankRecipes } from "@/lib/search/extract-recipes";
import { getSessionUser } from "@/lib/session";
import {
  consumeAnonymousRateLimit,
  extractClientIp,
} from "@/lib/rate-limit";
import { deductSearchCredit, refundSearchCredit } from "@/lib/credits";
import {
  BadRequestError,
  UnauthorizedError,
  handleApiError,
} from "@/lib/errors";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const startedAt = performance.now();

  try {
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

    const user = await getSessionUser(request.headers);

    if (!user && normalized.dietaryFilters.length > 0) {
      throw new UnauthorizedError(
        "Dietary filters require an account. Sign in for 5 free credits or click 'Try Sample Fridge'."
      );
    }

    let rateLimit: SearchResponse["rateLimit"] = null;
    if (!user) {
      const clientIp = extractClientIp(request);
      const status = await consumeAnonymousRateLimit(clientIp);
      rateLimit = {
        limit: status.limit,
        remaining: status.remaining,
        resetAt: status.resetAt,
      };
    }

    // 1. Check PostgreSQL 7-day search_cache
    const cached = await getCachedSearch(normalized.cacheKey);
    if (cached) {
      const latencyMs = Math.max(
        1,
        Math.round((performance.now() - startedAt) * 100) / 100
      );

      logger.info(
        {
          cacheHit: true,
          cacheKey: normalized.cacheKey,
          latencyMs,
          userId: user?.id ?? "anonymous",
          resultCount: cached.results.length,
        },
        "Served recipe search from Postgres cache"
      );

      const response: SearchResponse = {
        cacheKey: normalized.cacheKey,
        cacheHit: true,
        latencyMs,
        normalizedIngredients: normalized.ingredients,
        dietaryFilters: normalized.dietaryFilters,
        recipes: cached.results,
        provider: cached.sourceProvider,
        aiProvider: cached.aiProvider,
        creditsRemaining: user ? user.credits : null,
        creditDeducted: false,
        rateLimit,
      };

      return NextResponse.json(response, { status: 200 });
    }

    // 2. Cache miss: deduct 1 credit atomically for authenticated users before calling external APIs
    let creditsRemaining: number | null = null;
    let creditDeducted = false;

    if (user) {
      creditsRemaining = await deductSearchCredit(user.id);
      creditDeducted = true;
    }

    // 3. Live retrieval + schema-validated AI extraction
    let webSearchOutput;
    let extractionOutput;
    try {
      webSearchOutput = await searchWebRecipes(
        normalized.ingredients,
        normalized.dietaryFilters
      );
      extractionOutput = await extractAndRankRecipes(
        normalized.ingredients,
        normalized.dietaryFilters,
        webSearchOutput.results
      );
    } catch (upstreamErr) {
      if (user && creditDeducted) {
        await refundSearchCredit(user.id);
        logger.info({ userId: user.id }, "Refunded search credit after upstream error");
      }
      throw upstreamErr;
    }

    // 4. Write-through persistence to search_cache (7-day TTL)
    await setCachedSearch({
      cacheKey: normalized.cacheKey,
      normalizedIngredients: normalized.ingredients,
      dietaryFilters: normalized.dietaryFilters,
      results: extractionOutput.recipes,
      sourceProvider: webSearchOutput.provider,
      aiProvider: extractionOutput.aiProvider,
    });

    const latencyMs = Math.max(
      1,
      Math.round((performance.now() - startedAt) * 100) / 100
    );

    logger.info(
      {
        cacheHit: false,
        cacheKey: normalized.cacheKey,
        latencyMs,
        provider: webSearchOutput.provider,
        aiProvider: extractionOutput.aiProvider,
        userId: user?.id ?? "anonymous",
        resultCount: extractionOutput.recipes.length,
        creditsRemaining,
      },
      "Completed live recipe search and cached results"
    );

    const response: SearchResponse = {
      cacheKey: normalized.cacheKey,
      cacheHit: false,
      latencyMs,
      normalizedIngredients: normalized.ingredients,
      dietaryFilters: normalized.dietaryFilters,
      recipes: extractionOutput.recipes,
      provider: webSearchOutput.provider,
      aiProvider: extractionOutput.aiProvider,
      creditsRemaining,
      creditDeducted,
      rateLimit,
    };

    return NextResponse.json(response, { status: 200 });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/search" });
  }
}
