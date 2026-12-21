"use client";

import * as React from "react";
import { SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import {
  DIETARY_FILTERS,
  type DietaryFilter,
  type RecipeResult,
  type SavedRecipeRecord,
  type SearchResponse,
  type SessionUser,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { IngredientTagInput } from "@/components/ingredient-tag-input";
import { RecipeCard } from "@/components/recipe-card";
import { UpgradeModal } from "@/components/upgrade-modal";
import { AuthModal } from "@/components/auth-modal";

interface MeResponse {
  user: SessionUser | null;
  mockMode: boolean;
  services: {
    database: "postgres" | "pglite-mock";
    search: "tavily" | "serper" | "brave" | "mock";
    ai: "openai" | "mock";
    stripe: "stripe" | "mock";
    oauthGithub: boolean;
    oauthGoogle: boolean;
  };
}

export function FridgeMatchApp() {
  const [user, setUser] = React.useState<SessionUser | null>(null);
  const [mockMode, setMockMode] = React.useState(false);
  const [services, setServices] = React.useState<MeResponse["services"]>({
    database: "pglite-mock",
    search: "mock",
    ai: "mock",
    stripe: "mock",
    oauthGithub: false,
    oauthGoogle: false,
  });

  const [ingredients, setIngredients] = React.useState<string[]>([]);
  const [dietaryFilters, setDietaryFilters] = React.useState<DietaryFilter[]>([]);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [view, setView] = React.useState<"search" | "saved">("search");

  const [searching, setSearching] = React.useState(false);
  const [demoLoading, setDemoLoading] = React.useState(false);
  const [searchResponse, setSearchResponse] = React.useState<SearchResponse | null>(
    null
  );
  const [searchError, setSearchError] = React.useState<{
    code?: string;
    message: string;
    resetAt?: string;
  } | null>(null);

  const [savedRecipes, setSavedRecipes] = React.useState<SavedRecipeRecord[]>([]);
  const [savingUrls, setSavingUrls] = React.useState<Set<string>>(new Set());

  const [authModalOpen, setAuthModalOpen] = React.useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = React.useState(false);

  const fetchSavedRecipes = React.useCallback(async () => {
    try {
      const res = await fetch("/api/recipes/saved");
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

  const refreshMe = React.useCallback(async () => {
    try {
      const res = await fetch("/api/me", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as MeResponse;
      setUser(data.user);
      setMockMode(data.mockMode);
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

  React.useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const res = await fetch("/api/me", { cache: "no-store" });
        if (!res.ok || !active) return;
        const data = (await res.json()) as MeResponse;
        if (!active) return;
        setUser(data.user);
        setMockMode(data.mockMode);
        setServices(data.services);
        if (data.user) {
          const savedRes = await fetch("/api/recipes/saved");
          if (savedRes.ok && active) {
            const savedData = (await savedRes.json()) as {
              recipes: SavedRecipeRecord[];
            };
            setSavedRecipes(savedData.recipes ?? []);
          }
        }
      } catch {
        // Ignore initial bootstrap network errors
      }
    }

    void bootstrap();

    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    if (checkout === "success") {
      toast.success("Credits added.");
      window.history.replaceState({}, "", "/");
    } else if (checkout === "cancelled") {
      toast.info("Checkout cancelled.");
      window.history.replaceState({}, "", "/");
    }

    return () => {
      active = false;
    };
  }, []);

  const executeSearch = React.useCallback(
    async (nextIngredients: string[], nextFilters: DietaryFilter[]) => {
      if (nextIngredients.length === 0) {
        toast.error("Add at least 1 ingredient.");
        return;
      }

      setSearching(true);
      setSearchError(null);
      setView("search");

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
          const errInfo = {
            code: data.error?.code,
            message: data.error?.message ?? "Search failed.",
            resetAt: data.error?.resetAt,
          };
          setSearchError(errInfo);

          if (res.status === 402) {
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
      } catch {
        setSearchError({
          message: "Network error. Please try again.",
        });
      } finally {
        setSearching(false);
      }
    },
    []
  );

  const handleTrySampleFridge = async () => {
    setDemoLoading(true);
    setSearchError(null);
    try {
      const res = await fetch("/api/demo", { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error?.message ?? "Could not start demo.");
        return;
      }

      const sampleIngredients: string[] = data.sampleIngredients ?? [
        "spinach",
        "chickpeas",
        "tomatoes",
        "garlic",
        "olive oil",
      ];
      const sampleFilters: DietaryFilter[] = data.sampleDietaryFilters ?? ["Vegan"];

      setUser(data.user);
      setIngredients(sampleIngredients);
      setDietaryFilters(sampleFilters);

      await fetchSavedRecipes();
      await executeSearch(sampleIngredients, sampleFilters);
    } catch {
      toast.error("Failed to start demo.");
    } finally {
      setDemoLoading(false);
    }
  };

  const handleToggleDietary = (filter: DietaryFilter) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    setDietaryFilters((prev) =>
      prev.includes(filter) ? prev.filter((f) => f !== filter) : [...prev, filter]
    );
  };

  const savedUrlSet = React.useMemo(
    () => new Set(savedRecipes.map((r) => r.recipeUrl)),
    [savedRecipes]
  );

  const handleToggleSaveRecipe = async (recipe: RecipeResult) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    const alreadySaved = savedRecipes.find((r) => r.recipeUrl === recipe.url);
    setSavingUrls((prev) => new Set(prev).add(recipe.url));

    try {
      if (alreadySaved) {
        const res = await fetch(`/api/recipes/saved/${alreadySaved.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          toast.error("Could not remove recipe.");
          return;
        }
        setSavedRecipes((prev) => prev.filter((r) => r.id !== alreadySaved.id));
      } else {
        const res = await fetch("/api/recipes/saved", {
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
      }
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

  const handleDeleteSaved = async (id: string) => {
    try {
      const res = await fetch(`/api/recipes/saved/${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Could not remove recipe.");
        return;
      }
      setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
    } catch {
      toast.error("Network error.");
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

  const isLanding = view === "search" && !searching && !searchResponse && !searchError;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Minimal Header */}
      <header className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between px-4 sm:px-6">
        <button
          type="button"
          onClick={() => setView("search")}
          className="text-sm font-medium tracking-tight"
        >
          FridgeMatch
        </button>

        <nav className="flex items-center gap-4 text-xs text-muted-foreground">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setView(view === "saved" ? "search" : "saved")}
                className={`transition-colors hover:text-foreground ${
                  view === "saved" ? "text-foreground font-medium" : ""
                }`}
              >
                Saved{savedRecipes.length > 0 ? ` (${savedRecipes.length})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setUpgradeModalOpen(true)}
                className="transition-colors hover:text-foreground"
              >
                {user.credits} credits
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="transition-colors hover:text-foreground"
              >
                Sign out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="transition-colors hover:text-foreground"
            >
              Sign in
            </button>
          )}
        </nav>
      </header>

      {/* Main */}
      <main
        className={`mx-auto flex w-full flex-1 flex-col px-4 sm:px-6 ${
          isLanding
            ? "max-w-xl justify-center pb-24"
            : "max-w-4xl gap-8 py-8"
        }`}
      >
        {view === "saved" ? (
          <section className="space-y-6">
            <div className="flex items-center justify-between">
              <h1 className="text-base font-medium">
                Saved ({savedRecipes.length})
              </h1>
              <button
                type="button"
                onClick={() => setView("search")}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Back to search
              </button>
            </div>

            {savedRecipes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No saved recipes yet.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                    onToggleSave={() => void handleDeleteSaved(saved.id)}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Search Console */}
            <section className={isLanding ? "space-y-5" : "space-y-3"}>
              {isLanding && (
                <h1 className="text-2xl font-medium tracking-tight">
                  What&apos;s in your fridge?
                </h1>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeSearch(ingredients, dietaryFilters);
                }}
                className="space-y-3"
              >
                <IngredientTagInput
                  ingredients={ingredients}
                  onChange={setIngredients}
                  disabled={searching}
                  onSubmitShortcut={() =>
                    void executeSearch(ingredients, dietaryFilters)
                  }
                />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => setFiltersOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 transition-colors hover:text-foreground ${
                        filtersOpen || dietaryFilters.length > 0
                          ? "text-foreground"
                          : ""
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Filters
                      {dietaryFilters.length > 0
                        ? ` (${dietaryFilters.length})`
                        : ""}
                    </button>

                    {isLanding && (
                      <button
                        type="button"
                        disabled={demoLoading || searching}
                        onClick={handleTrySampleFridge}
                        className="transition-colors hover:text-foreground disabled:opacity-50"
                      >
                        {demoLoading ? "Loading..." : "Try sample"}
                      </button>
                    )}

                    {ingredients.length > 0 && (
                      <button
                        type="button"
                        disabled={searching}
                        onClick={() => {
                          setIngredients([]);
                          setDietaryFilters([]);
                        }}
                        className="transition-colors hover:text-foreground"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <Button
                    type="submit"
                    size="sm"
                    disabled={searching || ingredients.length === 0}
                  >
                    {searching ? "Searching..." : "Search"}
                  </Button>
                </div>

                {filtersOpen && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {DIETARY_FILTERS.map((filter) => {
                      const active = dietaryFilters.includes(filter);
                      return (
                        <button
                          key={filter}
                          type="button"
                          onClick={() => handleToggleDietary(filter)}
                          className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                            active
                              ? "border-foreground bg-foreground text-background"
                              : "border-border text-muted-foreground hover:border-foreground hover:text-foreground"
                          }`}
                        >
                          {filter}
                        </button>
                      );
                    })}
                  </div>
                )}
              </form>

              {searchError && (
                <div className="flex flex-col gap-2 rounded-md border border-foreground p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <p>{searchError.message}</p>
                  {searchError.code === "RATE_LIMIT_EXCEEDED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAuthModalOpen(true)}
                    >
                      Sign in
                    </Button>
                  )}
                  {searchError.code === "INSUFFICIENT_CREDITS" && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setUpgradeModalOpen(true)}
                    >
                      Top up
                    </Button>
                  )}
                </div>
              )}
            </section>

            {/* Loading */}
            {searching && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="space-y-3 rounded-md border p-4">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-5 w-4/5" />
                    <Skeleton className="h-1 w-full" />
                    <Skeleton className="h-4 w-2/3" />
                  </div>
                ))}
              </div>
            )}

            {/* Results */}
            {!searching && searchResponse && (
              <section className="space-y-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {searchResponse.recipes.length}{" "}
                    {searchResponse.recipes.length === 1 ? "recipe" : "recipes"}
                  </span>
                  <span className="font-mono">
                    {searchResponse.cacheHit ? "cached" : "live"} ·{" "}
                    {searchResponse.latencyMs}ms
                  </span>
                </div>

                {searchResponse.recipes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No matching recipes found.
                  </p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {searchResponse.recipes.map((recipe) => (
                      <RecipeCard
                        key={recipe.url}
                        recipe={recipe}
                        isSaved={savedUrlSet.has(recipe.url)}
                        isSaving={savingUrls.has(recipe.url)}
                        onToggleSave={handleToggleSaveRecipe}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Modals */}
      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        mockMode={mockMode}
        oauthGithub={services.oauthGithub}
        oauthGoogle={services.oauthGoogle}
        onAuthSuccess={async () => {
          await refreshMe();
        }}
        onTryDemo={handleTrySampleFridge}
      />

      {user && (
        <UpgradeModal
          open={upgradeModalOpen}
          onOpenChange={setUpgradeModalOpen}
          stripeMode={services.stripe}
          currentCredits={user.credits}
          onCreditsUpdated={(newCredits) =>
            setUser((prev) => (prev ? { ...prev, credits: newCredits } : prev))
          }
        />
      )}
    </div>
  );
}
