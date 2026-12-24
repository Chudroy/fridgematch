"use client";

import { ArrowUpRight, Bookmark, BookmarkCheck, Clock, Leaf, Star } from "lucide-react";
import { isIngredientInPantry } from "@/lib/ingredient-match";
import { computeRecipeMatch } from "@/lib/recipe-scoring";
import { formatTemplate, type AppMessages } from "@/lib/i18n/messages";
import type { RecipeResult } from "@/lib/types";
import { useLocale } from "@/components/locale-provider";
import { Badge } from "@/components/ui/badge";
import { Chip, chipVariants } from "@/components/ui/chip";

interface RecipeCardProps {
  recipe: RecipeResult;
  isSaved: boolean;
  isSaving?: boolean;
  activeIngredients?: readonly string[];
  includeHerbsAndSpices?: boolean;
  onToggleSave: (recipe: RecipeResult) => void;
  onToggleIngredient?: (ingredient: string) => void;
}

function getReadinessLabel(
  missingCount: number,
  matchPercent: number,
  cardMessages: AppMessages["recipeCard"]
): string {
  if (missingCount === 0) {
    return cardMessages.readyToCook;
  }
  if (missingCount === 1) {
    return formatTemplate(cardMessages.matchMissingOne, {
      percent: matchPercent,
    });
  }
  return formatTemplate(cardMessages.matchMissingMany, {
    percent: matchPercent,
    count: missingCount,
  });
}

function getMatchBadgeVariant(
  matchPercent: number,
  missingCount: number
): "matcha" | "ochre" | "terracotta" {
  if (missingCount === 0 || matchPercent >= 70) {
    return "matcha";
  }
  if (matchPercent >= 40) {
    return "ochre";
  }
  return "terracotta";
}

type IngredientChipKind = "matched" | "missing" | "herbOrSpice";

function getChipStyle(kind: IngredientChipKind, inPantry: boolean): string {
  if (kind === "matched") {
    return inPantry
      ? "border-transparent bg-matcha-soft text-matcha hover:bg-terracotta-soft hover:text-terracotta"
      : "border-dashed border-foreground/20 bg-transparent text-muted-foreground line-through opacity-65 hover:border-matcha/50 hover:text-matcha hover:no-underline hover:opacity-100";
  }
  if (kind === "herbOrSpice") {
    return inPantry
      ? "border-matcha/35 bg-matcha-soft font-medium text-matcha hover:opacity-80"
      : "border-dotted border-ochre/35 bg-ochre-soft/45 text-muted-foreground hover:border-matcha/55 hover:bg-matcha-soft/60 hover:text-matcha";
  }
  return inPantry
    ? "border-matcha/35 bg-matcha-soft font-medium text-matcha hover:opacity-80"
    : "border-dashed border-foreground/20 bg-transparent text-muted-foreground hover:border-matcha/55 hover:bg-matcha-soft/60 hover:text-matcha";
}

function getChipPrefix(kind: IngredientChipKind, inPantry: boolean): string {
  if (kind === "missing") {
    return inPantry ? "✓ " : "+ ";
  }
  if (kind === "herbOrSpice" && inPantry) {
    return "✓ ";
  }
  return "";
}

function IngredientChip({
  item,
  kind,
  activeIngredients,
  cardMessages,
  onToggleIngredient,
}: {
  item: string;
  kind: IngredientChipKind;
  activeIngredients?: readonly string[];
  cardMessages: AppMessages["recipeCard"];
  onToggleIngredient?: (ingredient: string) => void;
}) {
  if (!onToggleIngredient) {
    if (kind === "herbOrSpice") {
      return (
        <Badge
          variant="herb"
          title={formatTemplate(cardMessages.herbOrSpiceBadgeTitle, { item })}
        >
          <Leaf className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
          <span>{item}</span>
        </Badge>
      );
    }
    return (
      <Badge
        variant={kind === "matched" ? "matcha" : "dashed"}
        className="font-normal"
      >
        {kind === "missing" ? `+ ${item}` : item}
      </Badge>
    );
  }

  const inPantry = isIngredientInPantry(item, activeIngredients);
  const actionLabel = formatTemplate(
    inPantry
      ? cardMessages.removeFromFridgeAria
      : cardMessages.addToFridgeAria,
    { item }
  );
  const titleText =
    kind === "herbOrSpice" && !inPantry
      ? formatTemplate(cardMessages.herbOrSpiceChipTitle, { item })
      : actionLabel;

  return (
    <button
      type="button"
      onClick={() => onToggleIngredient(item)}
      title={titleText}
      aria-label={actionLabel}
      aria-pressed={inPantry}
      className={chipVariants({
        size: "compact",
        className: getChipStyle(kind, inPantry),
      })}
    >
      {kind === "herbOrSpice" && !inPantry && (
        <Leaf className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
      )}
      {getChipPrefix(kind, inPantry)}
      {item}
    </button>
  );
}

export function RecipeCard({
  recipe,
  isSaved,
  isSaving = false,
  activeIngredients,
  includeHerbsAndSpices = false,
  onToggleSave,
  onToggleIngredient,
}: RecipeCardProps) {
  const { messages } = useLocale();
  const { countedMissingCount, matchPercent } = computeRecipeMatch(
    recipe,
    includeHerbsAndSpices
  );
  const missingHerbsAndSpices = recipe.missingHerbsAndSpices ?? [];

  return (
    <article className="group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-foreground/25 sm:p-6">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Badge
            variant={getMatchBadgeVariant(matchPercent, countedMissingCount)}
            className="tabular-nums"
          >
            {getReadinessLabel(
              countedMissingCount,
              matchPercent,
              messages.recipeCard
            )}
          </Badge>

          <Chip
            tone="solid"
            selected={isSaved}
            disabled={isSaving}
            onClick={() => onToggleSave(recipe)}
            aria-label={
              isSaved
                ? messages.recipeCard.removeSavedAria
                : messages.recipeCard.saveAria
            }
            className="shrink-0 px-3.5 py-2 text-xs font-medium disabled:opacity-50 sm:px-3 sm:py-1.5"
          >
            {isSaved ? (
              <BookmarkCheck className="h-3.5 w-3.5" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" />
            )}
            <span>
              {isSaved ? messages.recipeCard.saved : messages.recipeCard.save}
            </span>
          </Chip>
        </div>

        <div className="min-w-0 space-y-1.5">
          <a
            href={recipe.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start gap-1.5 text-[17px] font-medium leading-snug tracking-tight text-foreground decoration-foreground/30 underline-offset-4 hover:underline"
          >
            <span>{recipe.title}</span>
            <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
          </a>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <span className="font-mono text-[11.5px]">{recipe.sourceDomain}</span>
            {recipe.cookTime && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span aria-hidden="true">·</span>
                <Clock className="h-3 w-3" />
                {recipe.cookTime}
              </span>
            )}
            {recipe.rating !== null && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums text-foreground/80">
                <span aria-hidden="true" className="text-muted-foreground">
                  ·
                </span>
                <Star className="h-3 w-3 fill-foreground/75 text-foreground/75" />
                {recipe.rating.toFixed(1)}
              </span>
            )}
          </div>

          {recipe.summary && (
            <p className="line-clamp-2 pt-0.5 text-sm leading-relaxed text-muted-foreground">
              {recipe.summary}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3.5 sm:gap-1.5">
        {recipe.matchedIngredients.map((item) => (
          <IngredientChip
            key={`have-${item}`}
            item={item}
            kind="matched"
            activeIngredients={activeIngredients}
            cardMessages={messages.recipeCard}
            onToggleIngredient={onToggleIngredient}
          />
        ))}
        {recipe.missingIngredients.map((item) => (
          <IngredientChip
            key={`need-${item}`}
            item={item}
            kind="missing"
            activeIngredients={activeIngredients}
            cardMessages={messages.recipeCard}
            onToggleIngredient={onToggleIngredient}
          />
        ))}
        {missingHerbsAndSpices.map((item) => (
          <IngredientChip
            key={`spice-${item}`}
            item={item}
            kind={includeHerbsAndSpices ? "missing" : "herbOrSpice"}
            activeIngredients={activeIngredients}
            cardMessages={messages.recipeCard}
            onToggleIngredient={onToggleIngredient}
          />
        ))}
      </div>
    </article>
  );
}
