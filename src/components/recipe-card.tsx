"use client";

import {
  Bookmark,
  BookmarkCheck,
  Check,
  Clock,
  ExternalLink,
  Plus,
  Star,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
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
    <Card className="group flex h-full flex-col justify-between border-border/80 bg-white shadow-xs transition duration-200 hover:border-emerald-300 hover:shadow-md">
      <CardHeader className="space-y-3 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="secondary"
              className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground"
            >
              {recipe.sourceDomain}
            </Badge>

            {recipe.rating !== null && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200/80">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                {recipe.rating.toFixed(1)}
                {recipe.reviewCount ? (
                  <span className="font-normal text-amber-700/80">
                    ({recipe.reviewCount.toLocaleString()})
                  </span>
                ) : null}
              </span>
            )}

            {recipe.cookTime && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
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
            className={
              isSaved
                ? "shrink-0 text-emerald-700 hover:bg-emerald-50"
                : "shrink-0 text-muted-foreground hover:text-foreground"
            }
          >
            {isSaved ? (
              <BookmarkCheck className="h-4 w-4 fill-emerald-100" />
            ) : (
              <Bookmark className="h-4 w-4" />
            )}
          </Button>
        </div>

        <a
          href={recipe.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-lg font-semibold leading-snug text-foreground transition group-hover:text-emerald-800 hover:underline"
        >
          {recipe.title}
        </a>

        {/* Match ratio meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-800">
              You have {matchedCount}/{totalCount} ingredients
            </span>
            <span className="font-mono text-muted-foreground">{matchPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${matchPercent}%` }}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 pb-4">
        {recipe.summary && (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {recipe.summary}
          </p>
        )}

        <div className="space-y-2">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800/80">
              In your fridge
            </p>
            <div className="flex flex-wrap gap-1.5">
              {recipe.matchedIngredients.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900 border border-emerald-200/70"
                >
                  <Check className="h-3 w-3 text-emerald-600" />
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-800/80">
              {recipe.missingIngredients.length === 0
                ? "Nothing missing!"
                : `Missing pantry items (${recipe.missingIngredients.length})`}
            </p>
            {recipe.missingIngredients.length === 0 ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900">
                Ready to cook right now
              </span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {recipe.missingIngredients.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 border border-amber-200/70"
                  >
                    <Plus className="h-3 w-3 text-amber-600" />
                    {item}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </CardContent>

      <CardFooter className="border-t border-border/60 bg-muted/20 pt-3">
        <a
          href={recipe.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-foreground/95 px-3 py-2 text-xs font-semibold text-background transition hover:bg-emerald-800"
        >
          View Verified Recipe on {recipe.sourceDomain}
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </CardFooter>
    </Card>
  );
}
