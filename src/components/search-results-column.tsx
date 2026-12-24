"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, RefreshCw, SlidersHorizontal } from "lucide-react";
import { formatTemplate, type AppMessages } from "@/lib/i18n/messages";
import { partitionMissingIngredients, rankRecipes } from "@/lib/recipe-scoring";
import type {
  RecipeResult,
  SavedRecipeRecord,
  SearchResponse,
} from "@/lib/types";
import { useLocale } from "@/components/locale-provider";
import { RecipeCard } from "@/components/recipe-card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export interface SearchErrorState {
  code?: string;
  message: string;
  resetAt?: string;
}

function getLoadingStageIndex(elapsedSeconds: number): number {
  if (elapsedSeconds < 2.5) {
    return 0;
  }
  if (elapsedSeconds < 6) {
    return 1;
  }
  return 2;
}

function getStageBadgeVariant(
  done: boolean,
  active: boolean
): "matcha" | "solid" | "muted" {
  if (done) {
    return "matcha";
  }
  if (active) {
    return "solid";
  }
  return "muted";
}

function EmptyStateCard({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}

function SearchLoadingState({
  ingredients,
  resultsMessages,
}: {
  ingredients: string[];
  resultsMessages: AppMessages["results"];
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  const elapsedSeconds = elapsedMs / 1000;
  const stageIdx = getLoadingStageIndex(elapsedSeconds);
  const currentStage = resultsMessages.loadingStages[stageIdx];
  const displaySeconds = Math.floor(elapsedSeconds);
  const formattedTime = `0:${String(displaySeconds).padStart(2, "0")}`;
  const previewList = ingredients.slice(0, 4).join(", ");
  const extraCount = ingredients.length > 4 ? ` +${ingredients.length - 4}` : "";

  return (
    <div className="space-y-4" aria-live="polite" aria-busy="true">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-background">
          <div className="animate-ceramic-progress h-full w-1/3 rounded-full bg-matcha" />
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-matcha-soft text-matcha">
              <Loader2 className="h-4 w-4 animate-spin" />
            </span>
            <div>
              <h2 className="text-[15px] font-medium tracking-tight text-foreground">
                {resultsMessages.loadingTitle}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stageIdx === 0 && previewList
                  ? formatTemplate(resultsMessages.checkingRecipesFor, {
                      list: `${previewList}${extraCount}`,
                    })
                  : currentStage.detail}
              </p>
            </div>
          </div>

          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
            {formattedTime}
          </span>
        </div>

        <ol className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3.5 text-xs">
          {resultsMessages.loadingStages.map((stage, idx) => {
            const done = idx < stageIdx;
            const active = idx === stageIdx;
            return (
              <li key={stage.label}>
                <Badge
                  variant={getStageBadgeVariant(done, active)}
                  className="py-1 transition-colors"
                >
                  {done ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? "animate-pulse bg-card" : "bg-muted-foreground/40"
                      }`}
                    />
                  )}
                  <span>{stage.label}</span>
                </Badge>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="space-y-3 opacity-80">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="space-y-3 rounded-2xl border border-border bg-card p-6"
          >
            <Skeleton className="h-5 w-36 rounded-full" />
            <Skeleton className="h-5 w-3/4 rounded-md" />
            <Skeleton className="h-3.5 w-44 rounded-md" />
            <div className="flex gap-2 border-t border-border pt-3.5">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function StickyResubmitBar({
  ingredientCount,
  resultsMessages,
  onResubmit,
}: {
  ingredientCount: number;
  resultsMessages: AppMessages["results"];
  onResubmit: () => void;
}) {
  return (
    <div className="sticky top-3 z-20 flex flex-col gap-2.5 rounded-2xl border border-foreground/15 bg-card/95 px-4 py-3 shadow-sm backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2 text-xs">
        <span className="h-2 w-2 shrink-0 rounded-full bg-matcha" />
        <span className="font-medium text-foreground">
          {resultsMessages.pantryUpdatedBar}
        </span>
        <span className="text-muted-foreground">
          ·{" "}
          {formatTemplate(resultsMessages.pantryUpdatedSummary, {
            count: ingredientCount,
          })}
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        onClick={onResubmit}
        className="w-full sm:w-auto"
      >
        <RefreshCw className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
        <span>{resultsMessages.updateSearchCta}</span>
      </Button>
    </div>
  );
}

function SearchErrorBanner({
  searchError,
  resultsMessages,
  onOpenAuth,
  onOpenUpgrade,
}: {
  searchError: SearchErrorState;
  resultsMessages: AppMessages["results"];
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  const action =
    searchError.code === "RATE_LIMIT_EXCEEDED" ? (
      <Button
        type="button"
        size="sm"
        onClick={onOpenAuth}
        className="w-full sm:w-auto"
      >
        {resultsMessages.rateLimitCta}
      </Button>
    ) : searchError.code === "INSUFFICIENT_CREDITS" ? (
      <Button
        type="button"
        size="sm"
        onClick={onOpenUpgrade}
        className="w-full sm:w-auto"
      >
        {resultsMessages.insufficientCreditsCta}
      </Button>
    ) : undefined;

  return (
    <Alert variant="error" size="md" action={action}>
      {searchError.message}
    </Alert>
  );
}

function SavedRecipesSection({
  savedRecipes,
  includeHerbsAndSpices,
  resultsMessages,
  onDeleteSaved,
  onBackToSearch,
}: {
  savedRecipes: SavedRecipeRecord[];
  includeHerbsAndSpices: boolean;
  resultsMessages: AppMessages["results"];
  onDeleteSaved: (id: string) => Promise<void>;
  onBackToSearch: () => void;
}) {
  return (
    <section className="min-w-0 space-y-4">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-base font-medium tracking-tight">
          {resultsMessages.savedHeading}
        </h2>
        <button
          type="button"
          onClick={onBackToSearch}
          className="inline-flex min-h-10 items-center text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          {resultsMessages.backToSearch}
        </button>
      </div>

      {savedRecipes.length === 0 ? (
        <EmptyStateCard message={resultsMessages.noSavedRecipes} />
      ) : (
        <div className="space-y-3">
          {savedRecipes.map((saved) => {
            const { missingIngredients, missingHerbsAndSpices } =
              partitionMissingIngredients(saved.missingIngredients);
            return (
              <RecipeCard
                key={saved.id}
                recipe={{
                  title: saved.title,
                  url: saved.recipeUrl,
                  sourceDomain: saved.sourceDomain,
                  rating: saved.rating,
                  cookTime: saved.cookTime,
                  matchedIngredients: saved.matchedIngredients,
                  missingIngredients,
                  missingHerbsAndSpices,
                }}
                isSaved={true}
                includeHerbsAndSpices={includeHerbsAndSpices}
                onToggleSave={() => void onDeleteSaved(saved.id)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

function SearchResultsList({
  searchResponse,
  activeIngredients,
  hasUnsentChanges,
  includeHerbsAndSpices,
  savedUrlSet,
  savingUrls,
  resultsMessages,
  onToggleIncludeHerbsAndSpices,
  onToggleSave,
  onToggleIngredient,
  onResubmit,
  onFocusPantry,
}: {
  searchResponse: SearchResponse;
  activeIngredients: string[];
  hasUnsentChanges: boolean;
  includeHerbsAndSpices: boolean;
  savedUrlSet: Set<string>;
  savingUrls: Set<string>;
  resultsMessages: AppMessages["results"];
  onToggleIncludeHerbsAndSpices: () => void;
  onToggleSave: (recipe: RecipeResult) => Promise<void>;
  onToggleIngredient: (ingredient: string) => void;
  onResubmit: () => void;
  onFocusPantry: () => void;
}) {
  const rankedRecipes = useMemo(
    () => rankRecipes(searchResponse.recipes, { includeHerbsAndSpices }),
    [searchResponse.recipes, includeHerbsAndSpices]
  );
  const recipeCount = rankedRecipes.length;
  const countUnit =
    recipeCount === 1
      ? resultsMessages.recipeSingular
      : resultsMessages.recipePlural;
  const sortCaption = searchResponse.cacheHit
    ? resultsMessages.cacheHitCaption
    : resultsMessages.sortedByFewestMissing;
  const showResubmitBar = hasUnsentChanges && activeIngredients.length > 0;

  return (
    <>
      {showResubmitBar && (
        <StickyResubmitBar
          ingredientCount={activeIngredients.length}
          resultsMessages={resultsMessages}
          onResubmit={onResubmit}
        />
      )}

      <div className="space-y-2 px-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-medium tracking-tight">
            {recipeCount} {countUnit} {resultsMessages.recipesYouCanCookSuffix}
          </h2>
          <span className="min-w-0 font-mono text-[11.5px] text-muted-foreground">
            {sortCaption}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {recipeCount > 0 ? (
            <button
              type="button"
              role="switch"
              aria-checked={includeHerbsAndSpices}
              title={resultsMessages.includeHerbsAndSpicesHint}
              onClick={onToggleIncludeHerbsAndSpices}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:min-h-0"
            >
              <span
                aria-hidden="true"
                className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                  includeHerbsAndSpices ? "bg-foreground" : "bg-foreground/20"
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-card transition-transform ${
                    includeHerbsAndSpices ? "translate-x-3.5" : "translate-x-0.5"
                  }`}
                />
              </span>
              <span className="whitespace-nowrap">
                {resultsMessages.includeHerbsAndSpices}
              </span>
            </button>
          ) : (
            <span />
          )}

          <Button
            type="button"
            variant="surface"
            size="pill"
            onClick={onFocusPantry}
            className="min-h-10 px-3 py-1.5 text-xs hover:bg-card lg:hidden"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>{resultsMessages.editPantry}</span>
          </Button>
        </div>

        {recipeCount > 0 && (
          <p className="text-xs text-muted-foreground">
            {resultsMessages.ingredientTip}
          </p>
        )}
      </div>

      {recipeCount === 0 ? (
        <EmptyStateCard message={resultsMessages.noMatchingRecipes} />
      ) : (
        <div className="space-y-3">
          {rankedRecipes.map((recipe) => (
            <RecipeCard
              key={recipe.url}
              recipe={recipe}
              isSaved={savedUrlSet.has(recipe.url)}
              isSaving={savingUrls.has(recipe.url)}
              activeIngredients={activeIngredients}
              includeHerbsAndSpices={includeHerbsAndSpices}
              onToggleSave={(target) => void onToggleSave(target)}
              onToggleIngredient={onToggleIngredient}
            />
          ))}
        </div>
      )}
    </>
  );
}

export function ResultsColumn({
  view,
  searching,
  activeIngredients,
  hasUnsentChanges,
  includeHerbsAndSpices,
  searchResponse,
  searchError,
  savedRecipes,
  savedUrlSet,
  savingUrls,
  onToggleIncludeHerbsAndSpices,
  onToggleSave,
  onToggleIngredient,
  onResubmit,
  onFocusPantry,
  onDeleteSaved,
  onBackToSearch,
  onOpenAuth,
  onOpenUpgrade,
}: {
  view: "search" | "saved";
  searching: boolean;
  activeIngredients: string[];
  hasUnsentChanges: boolean;
  includeHerbsAndSpices: boolean;
  searchResponse: SearchResponse | null;
  searchError: SearchErrorState | null;
  savedRecipes: SavedRecipeRecord[];
  savedUrlSet: Set<string>;
  savingUrls: Set<string>;
  onToggleIncludeHerbsAndSpices: () => void;
  onToggleSave: (recipe: RecipeResult) => Promise<void>;
  onToggleIngredient: (ingredient: string) => void;
  onResubmit: () => void;
  onFocusPantry: () => void;
  onDeleteSaved: (id: string) => Promise<void>;
  onBackToSearch: () => void;
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  const { messages } = useLocale();
  const resMsg = messages.results;

  if (view === "saved") {
    return (
      <SavedRecipesSection
        savedRecipes={savedRecipes}
        includeHerbsAndSpices={includeHerbsAndSpices}
        resultsMessages={resMsg}
        onDeleteSaved={onDeleteSaved}
        onBackToSearch={onBackToSearch}
      />
    );
  }

  return (
    <section className="min-w-0 space-y-4">
      {searchError && (
        <SearchErrorBanner
          searchError={searchError}
          resultsMessages={resMsg}
          onOpenAuth={onOpenAuth}
          onOpenUpgrade={onOpenUpgrade}
        />
      )}

      {searching && (
        <SearchLoadingState
          ingredients={activeIngredients}
          resultsMessages={resMsg}
        />
      )}

      {!searching && searchResponse && (
        <SearchResultsList
          searchResponse={searchResponse}
          activeIngredients={activeIngredients}
          hasUnsentChanges={hasUnsentChanges}
          includeHerbsAndSpices={includeHerbsAndSpices}
          savedUrlSet={savedUrlSet}
          savingUrls={savingUrls}
          resultsMessages={resMsg}
          onToggleIncludeHerbsAndSpices={onToggleIncludeHerbsAndSpices}
          onToggleSave={onToggleSave}
          onToggleIngredient={onToggleIngredient}
          onResubmit={onResubmit}
          onFocusPantry={onFocusPantry}
        />
      )}
    </section>
  );
}
