"use client";

import {
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RecipeResult } from "@/lib/types";

interface RecipeCardProps {
  recipe: RecipeResult;
  isSaved: boolean;
  isSaving?: boolean;
  onToggleSave: (recipe: RecipeResult) => void;
}

export function RecipeCard({
  recipe,
  isSaved,
  isSaving = false,
  onToggleSave,
}: RecipeCardProps) {
  const matchedCount = recipe.matchedIngredients.length;
  const totalCount = matchedCount + recipe.missingIngredients.length;
  const matchPercent =
    totalCount > 0 ? Math.round((matchedCount / totalCount) * 100) : 100;

  return (
    <article className="flex h-full flex-col justify-between rounded-md border p-4 transition-colors hover:border-foreground">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <span className="font-mono">{recipe.sourceDomain}</span>
            {recipe.rating !== null && (
              <span className="inline-flex items-center gap-1 text-foreground">
                <Star className="h-3 w-3 fill-foreground" />
                {recipe.rating.toFixed(1)}
              </span>
            )}
            {recipe.cookTime && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {recipe.cookTime}
              </span>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={isSaving}
            onClick={() => onToggleSave(recipe)}
            aria-label={isSaved ? "Remove from saved recipes" : "Save recipe"}
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
          >
            {isSaved ? (
              <BookmarkCheck className="h-4 w-4 text-foreground" />
            ) : (
              <Bookmark className="h-4 w-4" />
            )}
          </Button>
        </div>

        <a
          href={recipe.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-sm font-medium leading-snug hover:underline"
        >
          {recipe.title}
        </a>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              {matchedCount}/{totalCount} ingredients
            </span>
            <span className="font-mono">{matchPercent}%</span>
          </div>
          <div className="h-0.5 w-full bg-muted">
            <div
              className="h-full bg-foreground"
              style={{ width: `${matchPercent}%` }}
            />
          </div>
        </div>

        <div className="space-y-2 pt-1 text-xs">
          <p className="text-foreground">
            {recipe.matchedIngredients.join(" · ")}
          </p>
          {recipe.missingIngredients.length > 0 && (
            <p className="text-muted-foreground">
              + {recipe.missingIngredients.join(", ")}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t">
        <a
          href={recipe.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
        >
          Open recipe
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </article>
  );
}
