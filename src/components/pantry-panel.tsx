"use client";

import { useMemo, useState } from "react";
import { Camera, Loader2, Lock } from "lucide-react";
import { DIETARY_FILTERS, type DietaryFilter } from "@/lib/dietary";
import { getQuickStaplesForFilters } from "@/lib/dietary-staples";
import { formatTemplate, type AppMessages } from "@/lib/i18n/messages";
import type { RateLimitInfo, SessionUser } from "@/lib/types";
import {
  IngredientTagInput,
  MAX_INGREDIENTS,
} from "@/components/ingredient-tag-input";
import { FridgePromptModal } from "@/components/fridge-prompt-modal";
import { useLocale } from "@/components/locale-provider";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { SectionLabel } from "@/components/ui/section-label";

function getSubmitLabel(
  searching: boolean,
  hasSearched: boolean,
  hasUnsentChanges: boolean,
  pantryMessages: AppMessages["pantry"]
): string {
  if (searching) {
    return pantryMessages.submitSearching;
  }
  if (hasSearched && hasUnsentChanges) {
    return pantryMessages.submitUpdate;
  }
  return pantryMessages.submitFind;
}

function QuotaCaption({
  user,
  rateLimit,
  pantryMessages,
  onOpenAuth,
  onOpenUpgrade,
}: {
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  pantryMessages: AppMessages["pantry"];
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  if (user) {
    if (user.credits === 0) {
      return (
        <Button
          type="button"
          variant="link"
          size="inline"
          onClick={onOpenUpgrade}
          className="text-left font-normal text-terracotta hover:opacity-80"
        >
          {pantryMessages.zeroCreditsCta}
        </Button>
      );
    }
    const label =
      user.credits === 1
        ? pantryMessages.creditsLeftSingular
        : formatTemplate(pantryMessages.creditsLeftPlural, {
            count: user.credits,
          });
    return <span className="text-xs text-muted-foreground">{label}</span>;
  }

  if (rateLimit?.remaining === 0) {
    return (
      <Button
        type="button"
        variant="link"
        size="inline"
        onClick={onOpenAuth}
        className="text-left font-normal text-terracotta hover:opacity-80"
      >
        {pantryMessages.dailyLimitReachedCta}
      </Button>
    );
  }

  const remaining = rateLimit?.remaining ?? 3;
  const freeLabel =
    remaining === 1
      ? pantryMessages.freeSearchLeftSingular
      : formatTemplate(pantryMessages.freeSearchLeftPlural, {
          count: remaining,
        });
  return <span className="text-xs text-muted-foreground">{freeLabel}</span>;
}

function QuickStaplesSection({
  staples,
  heading,
  ingredients,
  searching,
  onToggleStaple,
}: {
  staples: readonly string[];
  heading: string;
  ingredients: string[];
  searching: boolean;
  onToggleStaple: (item: string) => void;
}) {
  return (
    <div className="mt-4">
      <SectionLabel className="mb-2">{heading}</SectionLabel>
      <div className="flex flex-wrap gap-2 sm:gap-1.5">
        {staples.map((staple) => {
          const selected = ingredients.includes(staple);
          const atLimit = !selected && ingredients.length >= MAX_INGREDIENTS;
          return (
            <Chip
              key={staple}
              tone="matcha"
              selected={selected}
              disabled={searching || atLimit}
              onClick={() => onToggleStaple(staple)}
            >
              {selected ? `✓ ${staple}` : `+ ${staple}`}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}

function DietaryFiltersSection({
  isSignedIn,
  dietaryFilters,
  dietaryLabels,
  heading,
  freeAccountLabel,
  searching,
  onToggleDietary,
  onOpenAuth,
}: {
  isSignedIn: boolean;
  dietaryFilters: DietaryFilter[];
  dietaryLabels: Record<DietaryFilter, string>;
  heading: string;
  freeAccountLabel: string;
  searching: boolean;
  onToggleDietary: (filter: DietaryFilter) => void;
  onOpenAuth: () => void;
}) {
  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <SectionLabel>{heading}</SectionLabel>
        {!isSignedIn && (
          <Button
            type="button"
            variant="text"
            size="text"
            onClick={onOpenAuth}
            className="-mx-1.5 min-h-9 gap-1 px-1.5 text-[11px]"
          >
            <Lock className="h-3 w-3" />
            {freeAccountLabel}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 sm:gap-1.5">
        {DIETARY_FILTERS.map((filter) => {
          const active = dietaryFilters.includes(filter);
          return (
            <Chip
              key={filter}
              tone="solid"
              selected={active}
              disabled={searching}
              onClick={() => onToggleDietary(filter)}
            >
              {dietaryLabels[filter]}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}

function SampleFridgeLinks({
  label,
  presets,
  searching,
  onSelectPreset,
}: {
  label: string;
  presets: AppMessages["sampleFridges"];
  searching: boolean;
  onSelectPreset: (presetIngredients: readonly string[]) => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
      <span>{label}</span>
      {presets.map((preset) => (
        <Chip
          key={preset.label}
          tone="preset"
          size="preset"
          disabled={searching}
          onClick={() => onSelectPreset(preset.ingredients)}
        >
          {preset.label}
        </Chip>
      ))}
    </div>
  );
}

function PantryCardHeader({
  isSplit,
  hasIngredients,
  searching,
  pantryMessages,
  onClear,
}: {
  isSplit: boolean;
  hasIngredients: boolean;
  searching: boolean;
  pantryMessages: AppMessages["pantry"];
  onClear: () => void;
}) {
  return (
    <>
      {!isSplit && (
        <SectionLabel className="mb-1">{pantryMessages.eyebrow}</SectionLabel>
      )}

      <div className="flex items-baseline justify-between gap-2">
        <h1
          className={`font-medium tracking-tight text-foreground ${
            isSplit ? "text-[17px]" : "text-2xl sm:text-[26px]"
          }`}
        >
          {isSplit ? pantryMessages.headingSplit : pantryMessages.headingIdle}
        </h1>
        {hasIngredients && (
          <Button
            type="button"
            variant="text"
            size="text"
            disabled={searching}
            onClick={onClear}
            className="-mx-1.5 min-h-9 px-1.5"
          >
            {pantryMessages.clear}
          </Button>
        )}
      </div>

      {!isSplit && (
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          {pantryMessages.subtitle}
        </p>
      )}
    </>
  );
}

function PantryFormActions({
  isSplit,
  user,
  rateLimit,
  searching,
  canSearch,
  submitLabel,
  pantryMessages,
  onOpenAuth,
  onOpenUpgrade,
}: {
  isSplit: boolean;
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  searching: boolean;
  canSearch: boolean;
  submitLabel: string;
  pantryMessages: AppMessages["pantry"];
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  return (
    <div
      className={
        isSplit
          ? "mt-5 flex flex-col gap-2.5"
          : "mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      }
    >
      <QuotaCaption
        user={user}
        rateLimit={rateLimit}
        pantryMessages={pantryMessages}
        onOpenAuth={onOpenAuth}
        onOpenUpgrade={onOpenUpgrade}
      />
      <Button
        type="submit"
        disabled={searching || !canSearch}
        className={`w-full disabled:opacity-35 ${isSplit ? "" : "sm:w-auto"}`}
      >
        {searching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        <span>{submitLabel}</span>
      </Button>
    </div>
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
  const { locale, messages } = useLocale();
  const [promptOpen, setPromptOpen] = useState(false);
  const quickStaples = useMemo(
    () => getQuickStaplesForFilters(dietaryFilters, locale),
    [dietaryFilters, locale]
  );
  const canSearch = ingredients.length > 0 || draft.trim().length > 0;
  const submitLabel = getSubmitLabel(
    searching,
    hasSearched,
    hasUnsentChanges,
    messages.pantry
  );

  return (
    <aside
      id="pantry-panel"
      className={
        isSplit
          ? "w-full scroll-mt-4 lg:sticky lg:top-6"
          : "w-full max-w-[560px]"
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="rounded-2xl border border-border bg-card p-5 sm:p-7"
      >
        <PantryCardHeader
          isSplit={isSplit}
          hasIngredients={ingredients.length > 0}
          searching={searching}
          pantryMessages={messages.pantry}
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
          <div className="mt-2 flex items-center">
            <Button
              type="button"
              variant="text"
              size="text"
              disabled={searching}
              onClick={() => setPromptOpen(true)}
              className="-mx-1.5 min-h-9 px-1.5 text-left whitespace-normal"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>{messages.pantry.photoPromptTrigger}</span>
            </Button>
          </div>
        </div>

        <QuickStaplesSection
          staples={quickStaples}
          heading={messages.pantry.quickAdd}
          ingredients={ingredients}
          searching={searching}
          onToggleStaple={onToggleStaple}
        />

        <DietaryFiltersSection
          isSignedIn={Boolean(user)}
          dietaryFilters={dietaryFilters}
          dietaryLabels={messages.dietaryLabels}
          heading={messages.pantry.dietary}
          freeAccountLabel={messages.pantry.freeAccount}
          searching={searching}
          onToggleDietary={onToggleDietary}
          onOpenAuth={onOpenAuth}
        />

        <PantryFormActions
          isSplit={isSplit}
          user={user}
          rateLimit={rateLimit}
          searching={searching}
          canSearch={canSearch}
          submitLabel={submitLabel}
          pantryMessages={messages.pantry}
          onOpenAuth={onOpenAuth}
          onOpenUpgrade={onOpenUpgrade}
        />
      </form>

      {!isSplit && (
        <SampleFridgeLinks
          label={messages.pantry.trySample}
          presets={messages.sampleFridges}
          searching={searching}
          onSelectPreset={onSelectPreset}
        />
      )}

      <FridgePromptModal open={promptOpen} onOpenChange={setPromptOpen} />
    </aside>
  );
}
