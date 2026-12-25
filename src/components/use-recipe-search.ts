"use client";

import { useCallback, useState } from "react";
import type { DietaryFilter } from "@/lib/dietary";
import type { Locale } from "@/lib/i18n/locale";
import type { AppMessages } from "@/lib/i18n/messages";
import type { RateLimitInfo, SearchResponse } from "@/lib/types";
import type { SearchErrorState } from "@/components/search-results-column";

export function buildQuerySignature(
  ingredients: string[],
  filters: DietaryFilter[],
  locale: Locale
): string {
  const ing = [...ingredients].sort((a, b) => a.localeCompare(b)).join("|");
  const flt = [...filters].sort((a, b) => a.localeCompare(b)).join("|");
  return `${locale}::${ing}::${flt}`;
}

export function hasUnsentPantryChanges(
  lastSearchedSignature: string | null,
  currentSignature: string,
  draft: string
): boolean {
  if (lastSearchedSignature === null) {
    return false;
  }
  return currentSignature !== lastSearchedSignature || draft.trim().length > 0;
}

interface UseRecipeSearchOptions {
  locale: Locale;
  toasts: AppMessages["toasts"];
  onCreditsUpdated: (credits: number) => void;
  onRateLimitUpdated: (
    updater:
      RateLimitInfo | ((prev: RateLimitInfo | null) => RateLimitInfo | null)
  ) => void;
  onShowSearchView: () => void;
  onRequireAuth: () => void;
  onRequireUpgrade: () => void;
  onMobileSearchStart: () => void;
}

export function useRecipeSearch({
  locale,
  toasts,
  onCreditsUpdated,
  onRateLimitUpdated,
  onShowSearchView,
  onRequireAuth,
  onRequireUpgrade,
  onMobileSearchStart,
}: UseRecipeSearchOptions) {
  const [searching, setSearching] = useState(false);
  const [searchResponse, setSearchResponse] = useState<SearchResponse | null>(
    null
  );
  const [searchError, setSearchError] = useState<SearchErrorState | null>(null);
  const [lastSearchedSignature, setLastSearchedSignature] = useState<
    string | null
  >(null);

  const handleFailedSearchStatus = useCallback(
    (status: number, resetAt?: string) => {
      if (status === 429) {
        onRateLimitUpdated((prev) =>
          prev
            ? { ...prev, remaining: 0 }
            : { limit: 3, remaining: 0, resetAt: resetAt ?? null }
        );
      } else if (status === 402) {
        onRequireUpgrade();
      } else if (status === 401) {
        onRequireAuth();
      }
    },
    [onRateLimitUpdated, onRequireAuth, onRequireUpgrade]
  );

  const executeSearch = useCallback(
    async (nextIngredients: string[], nextFilters: DietaryFilter[]) => {
      if (nextIngredients.length === 0) {
        return;
      }

      setSearching(true);
      setSearchError(null);
      onShowSearchView();
      setLastSearchedSignature(
        buildQuerySignature(nextIngredients, nextFilters, locale)
      );
      onMobileSearchStart();

      try {
        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ingredients: nextIngredients,
            dietaryFilters: nextFilters,
            locale,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          const errInfo: SearchErrorState = {
            code: data.error?.code,
            message: data.error?.message ?? toasts.searchFailed,
            resetAt: data.error?.resetAt,
          };
          setSearchError(errInfo);
          handleFailedSearchStatus(res.status, errInfo.resetAt);
          return;
        }

        const payload = data as SearchResponse;
        setSearchResponse(payload);
        const nextCredits = payload.creditsRemaining;
        if (nextCredits !== null) {
          onCreditsUpdated(nextCredits);
        }
        if (payload.rateLimit) {
          onRateLimitUpdated(payload.rateLimit);
        }
      } catch {
        setSearchError({ message: toasts.searchNetworkError });
      } finally {
        setSearching(false);
      }
    },
    [
      handleFailedSearchStatus,
      locale,
      onCreditsUpdated,
      onMobileSearchStart,
      onRateLimitUpdated,
      onShowSearchView,
      toasts.searchFailed,
      toasts.searchNetworkError,
    ]
  );

  const clearSearchResults = useCallback(() => {
    setSearchResponse(null);
    setSearchError(null);
  }, []);

  return {
    searching,
    searchResponse,
    searchError,
    lastSearchedSignature,
    executeSearch,
    clearSearchResults,
  };
}
