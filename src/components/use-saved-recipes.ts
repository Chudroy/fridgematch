"use client";

import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import type { AppMessages } from "@/lib/i18n/messages";
import type { RecipeResult, SavedRecipeRecord, SessionUser } from "@/lib/types";

export const SAVED_RECIPES_ENDPOINT = "/api/recipes/saved";

interface UseSavedRecipesOptions {
  initialRecipes: SavedRecipeRecord[];
  user: SessionUser | null;
  toasts: AppMessages["toasts"];
  onRequireAuth: () => void;
}

export function useSavedRecipes({
  initialRecipes,
  user,
  toasts,
  onRequireAuth,
}: UseSavedRecipesOptions) {
  const [savedRecipes, setSavedRecipes] =
    useState<SavedRecipeRecord[]>(initialRecipes);
  const [savingUrls, setSavingUrls] = useState<Set<string>>(new Set());

  const savedUrlSet = useMemo(
    () => new Set(savedRecipes.map((r) => r.recipeUrl)),
    [savedRecipes]
  );

  const fetchSavedRecipes = useCallback(async () => {
    try {
      const res = await fetch(SAVED_RECIPES_ENDPOINT);
      if (!res.ok) {
        setSavedRecipes([]);
        return;
      }
      const data = (await res.json()) as { recipes?: SavedRecipeRecord[] };
      setSavedRecipes(data.recipes ?? []);
    } catch {
      setSavedRecipes([]);
    }
  }, []);

  const handleDeleteSaved = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`${SAVED_RECIPES_ENDPOINT}/${id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          toast.error(toasts.removeRecipeFailed);
          return;
        }
        setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
      } catch {
        toast.error(toasts.networkError);
      }
    },
    [toasts.networkError, toasts.removeRecipeFailed]
  );

  const handleToggleSaveRecipe = useCallback(
    async (recipe: RecipeResult) => {
      if (!user) {
        onRequireAuth();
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
            missingIngredients: Array.from(
              new Set([
                ...recipe.missingIngredients,
                ...(recipe.missingHerbsAndSpices ?? []),
              ])
            ).slice(0, 30),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error?.message ?? toasts.saveRecipeFailed);
          return;
        }
        setSavedRecipes((prev) => [data.recipe, ...prev]);
      } catch {
        toast.error(toasts.networkError);
      } finally {
        setSavingUrls((prev) => {
          const next = new Set(prev);
          next.delete(recipe.url);
          return next;
        });
      }
    },
    [
      handleDeleteSaved,
      onRequireAuth,
      savedRecipes,
      toasts.networkError,
      toasts.saveRecipeFailed,
      user,
    ]
  );

  return {
    savedRecipes,
    savedUrlSet,
    savingUrls,
    setSavedRecipes,
    fetchSavedRecipes,
    handleDeleteSaved,
    handleToggleSaveRecipe,
  };
}
