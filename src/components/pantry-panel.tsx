"use client";

import { Loader2, Lock } from "lucide-react";
import { DIETARY_FILTERS, type DietaryFilter } from "@/lib/dietary";
import type { SessionUser } from "@/lib/types";
import {
  IngredientTagInput,
  MAX_INGREDIENTS,
} from "@/components/ingredient-tag-input";

export const QUICK_STAPLES = [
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

export const SAMPLE_FRIDGES = [
  {
    label: "spinach, chickpeas & tomatoes",
    ingredients: ["spinach", "chickpeas", "tomatoes", "garlic", "olive oil"],
  },
  {
    label: "chicken, broccoli & potatoes",
    ingredients: ["chicken", "broccoli", "potatoes", "garlic", "olive oil"],
  },
] as const;

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: string | null;
}

function getSubmitLabel(
  searching: boolean,
  hasSearched: boolean,
  hasUnsentChanges: boolean
): string {
  if (searching) {
    return "Searching…";
  }
  if (hasSearched && hasUnsentChanges) {
    return "Update recipes";
  }
  return "Find recipes";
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

function QuickStaplesSection({
  ingredients,
  searching,
  onToggleStaple,
}: {
  ingredients: string[];
  searching: boolean;
  onToggleStaple: (item: string) => void;
}) {
  return (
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
  );
}

function DietaryFiltersSection({
  isSignedIn,
  dietaryFilters,
  searching,
  onToggleDietary,
  onOpenAuth,
}: {
  isSignedIn: boolean;
  dietaryFilters: DietaryFilter[];
  searching: boolean;
  onToggleDietary: (filter: DietaryFilter) => void;
  onOpenAuth: () => void;
}) {
  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
          Dietary
        </p>
        {!isSignedIn && (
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
  );
}

function SampleFridgeLinks({
  searching,
  onSelectPreset,
}: {
  searching: boolean;
  onSelectPreset: (presetIngredients: readonly string[]) => void;
}) {
  return (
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
  );
}

function PantryCardHeader({
  isSplit,
  hasIngredients,
  searching,
  onClear,
}: {
  isSplit: boolean;
  hasIngredients: boolean;
  searching: boolean;
  onClear: () => void;
}) {
  return (
    <>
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
        {hasIngredients && (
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
    </>
  );
}

export function PantryPanel({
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
  const submitLabel = getSubmitLabel(searching, hasSearched, hasUnsentChanges);

  return (
    <aside
      className={isSplit ? "w-full lg:sticky lg:top-6" : "w-full max-w-[560px]"}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="rounded-2xl border border-border bg-card p-6 sm:p-7"
      >
        <PantryCardHeader
          isSplit={isSplit}
          hasIngredients={ingredients.length > 0}
          searching={searching}
          onClear={onClear}
        />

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

        <QuickStaplesSection
          ingredients={ingredients}
          searching={searching}
          onToggleStaple={onToggleStaple}
        />

        <DietaryFiltersSection
          isSignedIn={Boolean(user)}
          dietaryFilters={dietaryFilters}
          searching={searching}
          onToggleDietary={onToggleDietary}
          onOpenAuth={onOpenAuth}
        />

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
        <SampleFridgeLinks
          searching={searching}
          onSelectPreset={onSelectPreset}
        />
      )}
    </aside>
  );
}
