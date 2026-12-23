"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import type {
  RecipeResult,
  SavedRecipeRecord,
  SearchResponse,
} from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";
import { RecipeCard } from "@/components/recipe-card";

const LOADING_STAGES = [
  {
    label: "Searching the web",
    detail: "Scanning real recipe sites for your ingredients…",
  },
  {
    label: "Reading recipes",
    detail: "Extracting ingredient lists, ratings, and cook times…",
  },
  {
    label: "Ranking matches",
    detail: "Sorting by what you can cook with the fewest missing items…",
  },
] as const;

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

function getStagePillClass(done: boolean, active: boolean): string {
  if (done) {
    return "bg-matcha-soft text-matcha";
  }
  if (active) {
    return "bg-foreground text-card font-medium";
  }
  return "bg-background text-muted-foreground";
}

function SearchLoadingState({ ingredients }: { ingredients: string[] }) {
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
  const currentStage = LOADING_STAGES[stageIdx];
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
                {currentStage.label}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stageIdx === 0 && previewList
                  ? `Checking real recipes for ${previewList}${extraCount}…`
                  : currentStage.detail}
              </p>
            </div>
          </div>

          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
            {formattedTime}
          </span>
        </div>

        <ol className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3.5 text-xs">
          {LOADING_STAGES.map((stage, idx) => {
            const done = idx < stageIdx;
            const active = idx === stageIdx;
            return (
              <li
                key={stage.label}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors ${getStagePillClass(
                  done,
                  active
                )}`}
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

function SearchErrorBanner({
  searchError,
  onOpenAuth,
  onOpenUpgrade,
}: {
  searchError: SearchErrorState;
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-terracotta/25 bg-terracotta-soft px-5 py-4 text-sm text-terracotta sm:flex-row sm:items-center sm:justify-between">
      <p>{searchError.message}</p>
      {searchError.code === "RATE_LIMIT_EXCEEDED" && (
        <button
          type="button"
          onClick={onOpenAuth}
          className="shrink-0 rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-card transition-opacity hover:opacity-85"
        >
          Sign in (+5 free)
        </button>
      )}
      {searchError.code === "INSUFFICIENT_CREDITS" && (
        <button
          type="button"
          onClick={onOpenUpgrade}
          className="shrink-0 rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-card transition-opacity hover:opacity-85"
        >
          Top up credits
        </button>
      )}
    </div>
  );
}

function SavedRecipesSection({
  savedRecipes,
  onDeleteSaved,
  onBackToSearch,
}: {
  savedRecipes: SavedRecipeRecord[];
  onDeleteSaved: (id: string) => Promise<void>;
  onBackToSearch: () => void;
}) {
  return (
    <section className="min-w-0 space-y-4">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-base font-medium tracking-tight">Saved recipes</h2>
        <button
          type="button"
          onClick={onBackToSearch}
          className="text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          Back to search
        </button>
      </div>

      {savedRecipes.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No saved recipes yet. Bookmark any result to keep it here.
        </div>
      ) : (
        <div className="space-y-3">
          {savedRecipes.map((saved) => (
            <RecipeCard
              key={saved.id}
              recipe={{
                title: saved.title,
                url: saved.recipeUrl,
                sourceDomain: saved.sourceDomain,
                rating: saved.rating,
                cookTime: saved.cookTime,
                matchedIngredients: saved.matchedIngredients,
                missingIngredients: saved.missingIngredients,
              }}
              isSaved={true}
              onToggleSave={() => void onDeleteSaved(saved.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function ResultsColumn({
  view,
  searching,
  activeIngredients,
  searchResponse,
  searchError,
  savedRecipes,
  savedUrlSet,
  savingUrls,
  onToggleSave,
  onDeleteSaved,
  onBackToSearch,
  onOpenAuth,
  onOpenUpgrade,
}: {
  view: "search" | "saved";
  searching: boolean;
  activeIngredients: string[];
  searchResponse: SearchResponse | null;
  searchError: SearchErrorState | null;
  savedRecipes: SavedRecipeRecord[];
  savedUrlSet: Set<string>;
  savingUrls: Set<string>;
  onToggleSave: (recipe: RecipeResult) => Promise<void>;
  onDeleteSaved: (id: string) => Promise<void>;
  onBackToSearch: () => void;
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  if (view === "saved") {
    return (
      <SavedRecipesSection
        savedRecipes={savedRecipes}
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
          onOpenAuth={onOpenAuth}
          onOpenUpgrade={onOpenUpgrade}
        />
      )}

      {searching && <SearchLoadingState ingredients={activeIngredients} />}

      {!searching && searchResponse && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
            <h2 className="text-base font-medium tracking-tight">
              {searchResponse.recipes.length}{" "}
              {searchResponse.recipes.length === 1 ? "recipe" : "recipes"} you
              can cook
            </h2>
            <span className="font-mono text-[11.5px] text-muted-foreground">
              {searchResponse.cacheHit
                ? "Instant match · free repeat"
                : "Sorted by fewest missing"}
            </span>
          </div>

          {searchResponse.recipes.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              No matching recipes found for that exact combination. Try removing
              a dietary filter or adding a staple ingredient.
            </div>
          ) : (
            <div className="space-y-3">
              {searchResponse.recipes.map((recipe) => (
                <RecipeCard
                  key={recipe.url}
                  recipe={recipe}
                  isSaved={savedUrlSet.has(recipe.url)}
                  isSaving={savingUrls.has(recipe.url)}
                  onToggleSave={onToggleSave}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
