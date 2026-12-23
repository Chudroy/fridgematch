"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { DIETARY_FILTERS, type DietaryFilter } from "@/lib/dietary";
import type {
  RecipeResult,
  SavedRecipeRecord,
  SearchProvider,
  SearchResponse,
  SessionUser,
} from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";
import {
  IngredientTagInput,
  MAX_INGREDIENTS,
  mergeIngredientTokens,
} from "@/components/ingredient-tag-input";
import { RecipeCard } from "@/components/recipe-card";
import { UpgradeModal } from "@/components/upgrade-modal";
import { AuthModal } from "@/components/auth-modal";
import { IntroModal } from "@/components/intro-modal";
import { BrandLogo } from "@/components/brand-logo";

const SAVED_RECIPES_ENDPOINT = "/api/recipes/saved";
const INTRO_SEEN_STORAGE_KEY = "fridgematch:intro-seen";

const QUICK_STAPLES = [
  "spinach",
  "chickpeas",
  "tomatoes",
  "garlic",
  "olive oil",
  "chicken",
  "broccoli",
  "potatoes",
  "eggs",
  "mushrooms",
  "parmesan",
  "butter",
] as const;

const SAMPLE_FRIDGES = [
  {
    label: "spinach, chickpeas & tomatoes",
    ingredients: ["spinach", "chickpeas", "tomatoes", "garlic", "olive oil"],
  },
  {
    label: "chicken, broccoli & potatoes",
    ingredients: ["chicken", "broccoli", "potatoes", "garlic", "olive oil"],
  },
] as const;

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

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: string | null;
}

export interface AppServices {
  database: "postgres" | "pglite-test";
  search: SearchProvider;
  ai: "openai" | "mock";
  stripe: "stripe" | "mock";
  oauthGithub: boolean;
  oauthGoogle: boolean;
}

export interface InitialAppData {
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  savedRecipes: SavedRecipeRecord[];
  mockMode: boolean;
  stripeTestMode: boolean;
  testTopUpClaimed: boolean;
  packCredits: number;
  services: AppServices;
}

interface MeResponse {
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  mockMode: boolean;
  stripeTestMode?: boolean;
  testTopUpClaimed?: boolean;
  packCredits?: number;
  services: AppServices;
}

interface SearchErrorState {
  code?: string;
  message: string;
  resetAt?: string;
}

function getUserInitials(user: SessionUser): string {
  const source = user.name.trim() || user.email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function AccountChip({ user }: { user: SessionUser }) {
  const [imgFailed, setImgFailed] = useState(false);
  const displayName = user.name.trim() || user.email.split("@")[0];
  const showAvatar = Boolean(user.image && !imgFailed);

  return (
    <div
      title={user.email}
      className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1.5 pr-3 text-xs text-foreground"
    >
      {showAvatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.image!}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-5 w-5 rounded-full object-cover"
        />
      ) : (
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-matcha-soft text-[10px] font-semibold text-matcha">
          {getUserInitials(user)}
        </span>
      )}
      <span className="hidden max-w-[130px] truncate font-medium sm:inline">
        {displayName}
      </span>
    </div>
  );
}

function AppHeader({
  user,
  view,
  savedCount,
  onSelectHome,
  onToggleSaved,
  onOpenIntro,
  onOpenUpgrade,
  onOpenAuth,
  onSignOut,
}: {
  user: SessionUser | null;
  view: "search" | "saved";
  savedCount: number;
  onSelectHome: () => void;
  onToggleSaved: () => void;
  onOpenIntro: () => void;
  onOpenUpgrade: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}) {
  const savedLabel = savedCount > 0 ? `Saved (${savedCount})` : "Saved";

  return (
    <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
      <button
        type="button"
        onClick={onSelectHome}
        className="inline-flex cursor-pointer items-center gap-2 text-base font-semibold tracking-tight text-foreground transition-opacity hover:opacity-75"
      >
        <BrandLogo className="h-6 w-6 shrink-0" />
        <span>FridgeMatch</span>
      </button>

      <nav className="flex items-center gap-3 text-[13.5px] text-muted-foreground sm:gap-4">
        {user ? (
          <>
            <button
              type="button"
              onClick={onToggleSaved}
              className={`transition-colors hover:text-foreground ${
                view === "saved" ? "font-medium text-foreground" : ""
              }`}
            >
              {savedLabel}
            </button>
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium tabular-nums text-foreground transition-colors hover:border-foreground/40"
            >
              {user.credits <= 1 && (
                <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
              )}
              {user.credits} {user.credits === 1 ? "credit" : "credits"}
            </button>
            <AccountChip user={user} />
            <button
              type="button"
              onClick={onSignOut}
              className="text-xs transition-colors hover:text-foreground"
            >
              Sign out
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/50"
          >
            Sign in
          </button>
        )}

        <button
          type="button"
          onClick={onOpenIntro}
          title="How FridgeMatch works"
          aria-label="How FridgeMatch works"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-card font-mono text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
        >
          ?
        </button>
      </nav>
    </header>
  );
}

function QuotaCaption({
  user,
  rateLimit,
  onOpenAuth,
  onOpenUpgrade,
}: {
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  if (user) {
    if (user.credits === 0) {
      return (
        <button
          type="button"
          onClick={onOpenUpgrade}
          className="text-left text-xs text-terracotta underline underline-offset-4 hover:opacity-80"
        >
          0 credits left · Top up
        </button>
      );
    }
    return (
      <span className="text-xs text-muted-foreground">
        {user.credits} {user.credits === 1 ? "credit" : "credits"} left · repeat
        searches free
      </span>
    );
  }

  if (rateLimit && rateLimit.remaining === 0) {
    return (
      <button
        type="button"
        onClick={onOpenAuth}
        className="text-left text-xs text-terracotta underline underline-offset-4 hover:opacity-80"
      >
        Daily limit reached · Sign in for 5 free
      </button>
    );
  }

  const remaining = rateLimit?.remaining ?? 3;
  return (
    <span className="text-xs text-muted-foreground">
      {remaining} free {remaining === 1 ? "search" : "searches"} left today
    </span>
  );
}

function PantryPanel({
  isSplit,
  user,
  rateLimit,
  ingredients,
  draft,
  dietaryFilters,
  searching,
  hasUnsentChanges,
  hasSearched,
  onIngredientsChange,
  onDraftChange,
  onToggleStaple,
  onToggleDietary,
  onSelectPreset,
  onClear,
  onSubmit,
  onOpenAuth,
  onOpenUpgrade,
}: {
  isSplit: boolean;
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  ingredients: string[];
  draft: string;
  dietaryFilters: DietaryFilter[];
  searching: boolean;
  hasUnsentChanges: boolean;
  hasSearched: boolean;
  onIngredientsChange: (next: string[]) => void;
  onDraftChange: (value: string) => void;
  onToggleStaple: (item: string) => void;
  onToggleDietary: (filter: DietaryFilter) => void;
  onSelectPreset: (presetIngredients: readonly string[]) => void;
  onClear: () => void;
  onSubmit: () => void;
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  const canSearch = ingredients.length > 0 || draft.trim().length > 0;
  let submitLabel = "Find recipes";
  if (searching) {
    submitLabel = "Searching…";
  } else if (hasSearched && hasUnsentChanges) {
    submitLabel = "Update recipes";
  }

  return (
    <aside
      className={
        isSplit ? "w-full lg:sticky lg:top-6" : "w-full max-w-[560px]"
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="rounded-2xl border border-border bg-card p-6 sm:p-7"
      >
        {!isSplit && (
          <p className="mb-1 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
            Reverse recipe search
          </p>
        )}

        <div className="flex items-baseline justify-between gap-2">
          <h1
            className={`font-medium tracking-tight text-foreground ${
              isSplit ? "text-[17px]" : "text-2xl sm:text-[26px]"
            }`}
          >
            {isSplit ? "Your pantry" : "What’s in your fridge?"}
          </h1>
          {ingredients.length > 0 && (
            <button
              type="button"
              disabled={searching}
              onClick={onClear}
              className="text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              Clear
            </button>
          )}
        </div>

        {!isSplit && (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            List what you already have — we search real recipe sites and rank
            dishes by the fewest missing ingredients.
          </p>
        )}

        <div className={isSplit ? "mt-4" : "mt-5"}>
          <IngredientTagInput
            ingredients={ingredients}
            draft={draft}
            onDraftChange={onDraftChange}
            onChange={onIngredientsChange}
            disabled={searching}
            onSubmitShortcut={onSubmit}
          />
        </div>

        <div className="mt-4">
          <p className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
            Quick add
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_STAPLES.map((staple) => {
              const selected = ingredients.includes(staple);
              const atLimit = !selected && ingredients.length >= MAX_INGREDIENTS;
              return (
                <button
                  key={staple}
                  type="button"
                  disabled={searching || atLimit}
                  onClick={() => onToggleStaple(staple)}
                  className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 ${
                    selected
                      ? "border-transparent bg-matcha-soft font-medium text-matcha"
                      : "border-border bg-transparent text-muted-foreground hover:border-foreground/50 hover:text-foreground"
                  }`}
                >
                  {selected ? `✓ ${staple}` : `+ ${staple}`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 border-t border-border pt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
              Dietary
            </p>
            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <Lock className="h-3 w-3" />
                Free account
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DIETARY_FILTERS.map((filter) => {
              const active = dietaryFilters.includes(filter);
              return (
                <button
                  key={filter}
                  type="button"
                  disabled={searching}
                  onClick={() => onToggleDietary(filter)}
                  className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 ${
                    active
                      ? "border-foreground bg-foreground text-card"
                      : "border-border bg-transparent text-muted-foreground hover:border-foreground/50 hover:text-foreground"
                  }`}
                >
                  {filter}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <QuotaCaption
            user={user}
            rateLimit={rateLimit}
            onOpenAuth={onOpenAuth}
            onOpenUpgrade={onOpenUpgrade}
          />
          <button
            type="submit"
            disabled={searching || !canSearch}
            className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2 text-[13.5px] font-medium text-card transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-35"
          >
            {searching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{submitLabel}</span>
          </button>
        </div>
      </form>

      {!isSplit && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
          <span>Try a sample fridge:</span>
          {SAMPLE_FRIDGES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={searching}
              onClick={() => onSelectPreset(preset.ingredients)}
              className="rounded-full border border-border bg-card/70 px-3 py-1 text-foreground/85 transition-colors hover:border-foreground/40 hover:bg-card disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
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
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors ${
                  done
                    ? "bg-matcha-soft text-matcha"
                    : active
                      ? "bg-foreground text-card font-medium"
                      : "bg-background text-muted-foreground"
                }`}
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

function ResultsColumn({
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
      <section className="min-w-0 space-y-4">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-base font-medium tracking-tight">
            Saved recipes
          </h2>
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

function consumeCheckoutQueryParam(): "success" | "cancelled" | null {
  const params = new URLSearchParams(window.location.search);
  const checkout = params.get("checkout");
  if (checkout === "success" || checkout === "cancelled") {
    window.history.replaceState({}, "", "/");
    return checkout;
  }
  return null;
}

function AppFooter() {
  return (
    <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-5 text-xs text-muted-foreground sm:px-8">
      <span>FridgeMatch · Reverse recipe search</span>
      <div className="flex items-center gap-3">
        <a
          href="https://ngaritagoitia.com"
          target="_blank"
          rel="noopener noreferrer"
          className="transition-colors hover:text-foreground"
        >
          Built by Nicolás Garitagoitia
        </a>
        <span aria-hidden="true" className="opacity-40">
          ·
        </span>
        <a
          href="https://github.com/Chudroy"
          target="_blank"
          rel="noopener noreferrer"
          className="transition-colors hover:text-foreground"
        >
          GitHub
        </a>
      </div>
    </footer>
  );
}

function buildQuerySignature(
  ingredients: string[],
  filters: DietaryFilter[]
): string {
  const ing = [...ingredients].sort((a, b) => a.localeCompare(b)).join("|");
  const flt = [...filters].sort((a, b) => a.localeCompare(b)).join("|");
  return `${ing}::${flt}`;
}

const DEFAULT_SERVICES: AppServices = {
  database: "postgres",
  search: "mock",
  ai: "mock",
  stripe: "mock",
  oauthGithub: false,
  oauthGoogle: false,
};

export function FridgeMatchApp({
  initialData,
}: {
  initialData?: InitialAppData;
}) {
  const [user, setUser] = useState<SessionUser | null>(
    initialData?.user ?? null
  );
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(
    initialData?.rateLimit ?? null
  );
  const [mockMode, setMockMode] = useState(initialData?.mockMode ?? false);
  const [stripeTestMode, setStripeTestMode] = useState(
    initialData?.stripeTestMode ?? false
  );
  const [testTopUpClaimed, setTestTopUpClaimed] = useState(
    initialData?.testTopUpClaimed ?? false
  );
  const [packCredits, setPackCredits] = useState(
    initialData?.packCredits ?? 10
  );
  const [services, setServices] = useState<AppServices>(
    initialData?.services ?? DEFAULT_SERVICES
  );

  const [ingredients, setIngredients] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [dietaryFilters, setDietaryFilters] = useState<DietaryFilter[]>([]);
  const [lastSearchedSignature, setLastSearchedSignature] = useState<
    string | null
  >(null);
  const [view, setView] = useState<"search" | "saved">("search");

  const [searching, setSearching] = useState(false);
  const [searchResponse, setSearchResponse] = useState<SearchResponse | null>(
    null
  );
  const [searchError, setSearchError] = useState<SearchErrorState | null>(null);

  const [savedRecipes, setSavedRecipes] = useState<SavedRecipeRecord[]>(
    initialData?.savedRecipes ?? []
  );
  const [savingUrls, setSavingUrls] = useState<Set<string>>(new Set());

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [introModalOpen, setIntroModalOpen] = useState(false);

  const markIntroSeen = useCallback(() => {
    try {
      window.localStorage.setItem(INTRO_SEEN_STORAGE_KEY, "1");
    } catch {
      // Ignore storage access errors in restricted privacy modes
    }
  }, []);

  const resultsAnchorRef = useRef<HTMLDivElement>(null);

  const fetchSavedRecipes = useCallback(async () => {
    try {
      const res = await fetch(SAVED_RECIPES_ENDPOINT);
      if (!res.ok) {
        setSavedRecipes([]);
        return;
      }
      const data = (await res.json()) as { recipes: SavedRecipeRecord[] };
      setSavedRecipes(data.recipes ?? []);
    } catch {
      setSavedRecipes([]);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const res = await fetch("/api/me", { cache: "no-store" });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as MeResponse;
      setUser(data.user);
      setRateLimit(data.rateLimit);
      setMockMode(data.mockMode);
      setStripeTestMode(Boolean(data.stripeTestMode));
      setTestTopUpClaimed(Boolean(data.testTopUpClaimed));
      if (typeof data.packCredits === "number") {
        setPackCredits(data.packCredits);
      }
      setServices(data.services);
      if (data.user) {
        await fetchSavedRecipes();
      } else {
        setSavedRecipes([]);
      }
      return data;
    } catch {
      return null;
    }
  }, [fetchSavedRecipes]);

  useEffect(() => {
    const checkoutStatus = consumeCheckoutQueryParam();
    const timeouts: number[] = [];
    let active = true;

    if (checkoutStatus === "cancelled") {
      toast.info("Checkout cancelled.");
    } else if (checkoutStatus === "success") {
      toast.success("Search credits added to your account.");
      // Poll briefly in case Stripe's webhook completes moments after redirect
      const startingCredits = initialData?.user?.credits ?? null;
      const pollDelays = [700, 1800, 3500];
      let settled = false;

      for (const delay of pollDelays) {
        const timerId = window.setTimeout(() => {
          if (!active || settled) {
            return;
          }
          void refreshMe().then((fresh) => {
            if (!active || !fresh?.user) {
              return;
            }
            if (
              fresh.testTopUpClaimed ||
              (startingCredits !== null && fresh.user.credits > startingCredits)
            ) {
              settled = true;
            }
          });
        }, delay);
        timeouts.push(timerId);
      }
    } else if (!initialData?.user) {
      // Show the first-look intro once for new visitors (replayable anytime via `?`)
      const introTimer = window.setTimeout(() => {
        if (!active) {
          return;
        }
        try {
          if (!window.localStorage.getItem(INTRO_SEEN_STORAGE_KEY)) {
            setIntroModalOpen(true);
          }
        } catch {
          // Ignore storage access errors
        }
      }, 140);
      timeouts.push(introTimer);
    }

    if (initialData) {
      return () => {
        active = false;
        timeouts.forEach((id) => window.clearTimeout(id));
      };
    }

    async function bootstrap() {
      try {
        const res = await fetch("/api/me", { cache: "no-store" });
        if (!res.ok || !active) {
          return;
        }
        const data = (await res.json()) as MeResponse;
        if (!active) {
          return;
        }
        setUser(data.user);
        setRateLimit(data.rateLimit);
        setMockMode(data.mockMode);
        setStripeTestMode(Boolean(data.stripeTestMode));
        setTestTopUpClaimed(Boolean(data.testTopUpClaimed));
        if (typeof data.packCredits === "number") {
          setPackCredits(data.packCredits);
        }
        setServices(data.services);
        if (data.user) {
          const savedRes = await fetch(SAVED_RECIPES_ENDPOINT);
          if (savedRes.ok && active) {
            const savedData = (await savedRes.json()) as {
              recipes: SavedRecipeRecord[];
            };
            setSavedRecipes(savedData.recipes ?? []);
          }
        }
      } catch {
        // Ignore network errors during optional client bootstrap
      }
    }

    void bootstrap();
    return () => {
      active = false;
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, [initialData, refreshMe]);

  // Quiet keyboard shortcut: press "/" outside inputs to focus the pantry input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }
      e.preventDefault();
      document.getElementById("pantry-ingredient-input")?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const executeSearch = useCallback(
    async (nextIngredients: string[], nextFilters: DietaryFilter[]) => {
      if (nextIngredients.length === 0) {
        toast.error("Add at least 1 ingredient.");
        return;
      }

      setSearching(true);
      setSearchError(null);
      setView("search");
      setLastSearchedSignature(buildQuerySignature(nextIngredients, nextFilters));

      if (window.innerWidth < 1024) {
        requestAnimationFrame(() => {
          resultsAnchorRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });
      }

      try {
        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ingredients: nextIngredients,
            dietaryFilters: nextFilters,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          const errInfo: SearchErrorState = {
            code: data.error?.code,
            message: data.error?.message ?? "Search failed.",
            resetAt: data.error?.resetAt,
          };
          setSearchError(errInfo);
          if (res.status === 429) {
            setRateLimit((prev) =>
              prev
                ? { ...prev, remaining: 0 }
                : { limit: 3, remaining: 0, resetAt: errInfo.resetAt ?? null }
            );
          } else if (res.status === 402) {
            setUpgradeModalOpen(true);
          } else if (res.status === 401) {
            setAuthModalOpen(true);
          }
          toast.error(errInfo.message);
          return;
        }

        const payload = data as SearchResponse;
        setSearchResponse(payload);
        if (payload.creditsRemaining !== null) {
          setUser((prev) =>
            prev ? { ...prev, credits: payload.creditsRemaining! } : prev
          );
        }
        if (payload.rateLimit) {
          setRateLimit(payload.rateLimit);
        }
      } catch {
        setSearchError({ message: "Network error. Please try again." });
      } finally {
        setSearching(false);
      }
    },
    []
  );

  const handleSubmit = () => {
    const merged = draft.trim()
      ? mergeIngredientTokens(ingredients, draft)
      : ingredients;
    if (draft.trim()) {
      setIngredients(merged);
      setDraft("");
    }
    void executeSearch(merged, dietaryFilters);
  };

  const handleSelectPreset = (presetIngredients: readonly string[]) => {
    const nextIngredients = [...presetIngredients];
    setIngredients(nextIngredients);
    setDraft("");
    void executeSearch(nextIngredients, dietaryFilters);
  };

  const handleToggleStaple = (staple: string) => {
    setIngredients((prev) => {
      if (prev.includes(staple)) {
        return prev.filter((item) => item !== staple);
      }
      if (prev.length >= MAX_INGREDIENTS) {
        return prev;
      }
      return [...prev, staple];
    });
  };

  const handleToggleDietary = (filter: DietaryFilter) => {
    if (!user) {
      toast.info("Sign in for free to use dietary filters.");
      setAuthModalOpen(true);
      return;
    }
    setDietaryFilters((prev) =>
      prev.includes(filter)
        ? prev.filter((f) => f !== filter)
        : [...prev, filter]
    );
  };

  const savedUrlSet = useMemo(
    () => new Set(savedRecipes.map((r) => r.recipeUrl)),
    [savedRecipes]
  );

  const handleDeleteSaved = async (id: string) => {
    try {
      const res = await fetch(`${SAVED_RECIPES_ENDPOINT}/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast.error("Could not remove recipe.");
        return;
      }
      setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
    } catch {
      toast.error("Network error.");
    }
  };

  const handleToggleSaveRecipe = async (recipe: RecipeResult) => {
    if (!user) {
      toast.info("Sign in to bookmark recipes.");
      setAuthModalOpen(true);
      return;
    }

    const alreadySaved = savedRecipes.find((r) => r.recipeUrl === recipe.url);
    setSavingUrls((prev) => new Set(prev).add(recipe.url));

    try {
      if (alreadySaved) {
        await handleDeleteSaved(alreadySaved.id);
        return;
      }

      const res = await fetch(SAVED_RECIPES_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipeUrl: recipe.url,
          title: recipe.title,
          sourceDomain: recipe.sourceDomain,
          rating: recipe.rating,
          cookTime: recipe.cookTime,
          matchedIngredients: recipe.matchedIngredients,
          missingIngredients: recipe.missingIngredients,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error?.message ?? "Could not save recipe.");
        return;
      }
      setSavedRecipes((prev) => [data.recipe, ...prev]);
    } catch {
      toast.error("Network error.");
    } finally {
      setSavingUrls((prev) => {
        const next = new Set(prev);
        next.delete(recipe.url);
        return next;
      });
    }
  };

  const handleSignOut = async () => {
    await authClient.signOut();
    setUser(null);
    setSavedRecipes([]);
    setDietaryFilters([]);
    setView("search");
    await refreshMe();
  };

  const hasSearchActivity = Boolean(searching || searchResponse || searchError);
  const isSplit = view === "saved" || hasSearchActivity;
  const currentSignature = buildQuerySignature(ingredients, dietaryFilters);
  const hasUnsentChanges =
    lastSearchedSignature !== null &&
    (currentSignature !== lastSearchedSignature || draft.trim().length > 0);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        user={user}
        view={view}
        savedCount={savedRecipes.length}
        onSelectHome={() => {
          setView("search");
          setSearchResponse(null);
          setSearchError(null);
        }}
        onToggleSaved={() =>
          setView((prev) => (prev === "saved" ? "search" : "saved"))
        }
        onOpenIntro={() => setIntroModalOpen(true)}
        onOpenUpgrade={() => setUpgradeModalOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={() => void handleSignOut()}
      />

      <main
        className={`mx-auto w-full max-w-6xl flex-1 px-5 pb-16 sm:px-8 ${
          isSplit
            ? "grid grid-cols-1 items-start gap-8 pt-4 lg:grid-cols-[340px_1fr] lg:gap-11"
            : "flex items-center justify-center py-8"
        }`}
      >
        <PantryPanel
          isSplit={isSplit}
          user={user}
          rateLimit={rateLimit}
          ingredients={ingredients}
          draft={draft}
          dietaryFilters={dietaryFilters}
          searching={searching}
          hasUnsentChanges={hasUnsentChanges}
          hasSearched={Boolean(searchResponse)}
          onIngredientsChange={setIngredients}
          onDraftChange={setDraft}
          onToggleStaple={handleToggleStaple}
          onToggleDietary={handleToggleDietary}
          onSelectPreset={handleSelectPreset}
          onClear={() => {
            setIngredients([]);
            setDraft("");
            setDietaryFilters([]);
          }}
          onSubmit={handleSubmit}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenUpgrade={() => setUpgradeModalOpen(true)}
        />

        {isSplit && (
          <div ref={resultsAnchorRef} className="min-w-0 scroll-mt-4">
            <ResultsColumn
              view={view}
              searching={searching}
              activeIngredients={ingredients}
              searchResponse={searchResponse}
              searchError={searchError}
              savedRecipes={savedRecipes}
              savedUrlSet={savedUrlSet}
              savingUrls={savingUrls}
              onToggleSave={handleToggleSaveRecipe}
              onDeleteSaved={handleDeleteSaved}
              onBackToSearch={() => setView("search")}
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenUpgrade={() => setUpgradeModalOpen(true)}
            />
          </div>
        )}
      </main>

      <AppFooter />

      <IntroModal
        open={introModalOpen}
        onOpenChange={(nextOpen) => {
          setIntroModalOpen(nextOpen);
          if (!nextOpen) {
            markIntroSeen();
          }
        }}
        onTrySample={() => {
          markIntroSeen();
          setIntroModalOpen(false);
          handleSelectPreset(SAMPLE_FRIDGES[0].ingredients);
        }}
        onStartOwn={() => {
          markIntroSeen();
          setIntroModalOpen(false);
          requestAnimationFrame(() => {
            document.getElementById("pantry-ingredient-input")?.focus();
          });
        }}
      />

      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        mockMode={mockMode}
        oauthGithub={services.oauthGithub}
        oauthGoogle={services.oauthGoogle}
        onAuthSuccess={async () => {
          await refreshMe();
        }}
      />

      {user && (
        <UpgradeModal
          open={upgradeModalOpen}
          onOpenChange={setUpgradeModalOpen}
          stripeMode={services.stripe}
          stripeTestMode={stripeTestMode}
          testTopUpClaimed={testTopUpClaimed}
          packCredits={packCredits}
          currentCredits={user.credits}
          onCreditsUpdated={(newCredits, claimed) => {
            setUser((prev) =>
              prev ? { ...prev, credits: newCredits } : prev
            );
            if (claimed) {
              setTestTopUpClaimed(true);
            }
          }}
        />
      )}
    </div>
  );
}
