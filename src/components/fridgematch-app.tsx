"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import {
  DIETARY_FILTERS,
  type DietaryFilter,
  type RecipeResult,
  type SavedRecipeRecord,
  type SearchProvider,
  type SearchResponse,
  type SessionUser,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { IngredientTagInput } from "@/components/ingredient-tag-input";
import { RecipeCard } from "@/components/recipe-card";
import { UpgradeModal } from "@/components/upgrade-modal";
import { AuthModal } from "@/components/auth-modal";

const SAVED_RECIPES_ENDPOINT = "/api/recipes/saved";

interface MeResponse {
  user: SessionUser | null;
  mockMode: boolean;
  services: {
    database: "postgres" | "pglite-test";
    search: SearchProvider;
    ai: "openai" | "mock";
    stripe: "stripe" | "mock";
    oauthGithub: boolean;
    oauthGoogle: boolean;
  };
}

interface SearchErrorState {
  code?: string;
  message: string;
  resetAt?: string;
}

function AppHeader({
  user,
  view,
  savedCount,
  onSelectView,
  onOpenUpgrade,
  onOpenAuth,
  onSignOut,
}: {
  user: SessionUser | null;
  view: "search" | "saved";
  savedCount: number;
  onSelectView: (next: "search" | "saved") => void;
  onOpenUpgrade: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}) {
  const savedLabel = savedCount > 0 ? `Saved (${savedCount})` : "Saved";

  return (
    <header className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between px-4 sm:px-6">
      <button
        type="button"
        onClick={() => onSelectView("search")}
        className="text-sm font-medium tracking-tight"
      >
        FridgeMatch
      </button>

      <nav className="flex items-center gap-4 text-xs text-muted-foreground">
        {user ? (
          <>
            <button
              type="button"
              onClick={() =>
                onSelectView(view === "saved" ? "search" : "saved")
              }
              className={`transition-colors hover:text-foreground ${
                view === "saved" ? "text-foreground font-medium" : ""
              }`}
            >
              {savedLabel}
            </button>
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="transition-colors hover:text-foreground"
            >
              {user.credits} credits
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="transition-colors hover:text-foreground"
            >
              Sign out
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="transition-colors hover:text-foreground"
          >
            Sign in
          </button>
        )}
      </nav>
    </header>
  );
}

function SavedRecipesView({
  savedRecipes,
  onBack,
  onDeleteSaved,
}: {
  savedRecipes: SavedRecipeRecord[];
  onBack: () => void;
  onDeleteSaved: (id: string) => Promise<void>;
}) {
  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-base font-medium">Saved ({savedRecipes.length})</h1>
        <button
          type="button"
          onClick={onBack}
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
              onToggleSave={() => void onDeleteSaved(saved.id)}
            />
          ))}
        </div>
      )}
    </section>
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
    <div className="flex flex-col gap-2 rounded-md border border-foreground p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
      <p>{searchError.message}</p>
      {searchError.code === "RATE_LIMIT_EXCEEDED" && (
        <Button type="button" size="sm" variant="outline" onClick={onOpenAuth}>
          Sign in
        </Button>
      )}
      {searchError.code === "INSUFFICIENT_CREDITS" && (
        <Button type="button" size="sm" onClick={onOpenUpgrade}>
          Top up
        </Button>
      )}
    </div>
  );
}

function SearchResultsSection({
  searching,
  searchResponse,
  savedUrlSet,
  savingUrls,
  onToggleSave,
}: {
  searching: boolean;
  searchResponse: SearchResponse | null;
  savedUrlSet: Set<string>;
  savingUrls: Set<string>;
  onToggleSave: (recipe: RecipeResult) => Promise<void>;
}) {
  if (searching) {
    return (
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
    );
  }

  if (!searchResponse) {
    return null;
  }

  const recipeLabel = searchResponse.recipes.length === 1 ? "recipe" : "recipes";

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {searchResponse.recipes.length} {recipeLabel}
        </span>
        <span className="font-mono">
          {searchResponse.cacheHit ? "cached" : "live"} ·{" "}
          {searchResponse.latencyMs}ms
        </span>
      </div>

      {searchResponse.recipes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No matching recipes found.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
    </section>
  );
}

function DietaryFilterChips({
  dietaryFilters,
  onToggleDietary,
}: {
  dietaryFilters: DietaryFilter[];
  onToggleDietary: (filter: DietaryFilter) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 pt-1">
      {DIETARY_FILTERS.map((filter) => {
        const active = dietaryFilters.includes(filter);
        return (
          <button
            key={filter}
            type="button"
            onClick={() => onToggleDietary(filter)}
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
  );
}

function SearchToolbar({
  isLanding,
  hasIngredients,
  filterCount,
  filtersOpen,
  searching,
  demoLoading,
  onToggleFiltersOpen,
  onTrySampleFridge,
  onClear,
}: {
  isLanding: boolean;
  hasIngredients: boolean;
  filterCount: number;
  filtersOpen: boolean;
  searching: boolean;
  demoLoading: boolean;
  onToggleFiltersOpen: () => void;
  onTrySampleFridge: () => void;
  onClear: () => void;
}) {
  const filtersHighlighted = filtersOpen || filterCount > 0;
  const filterSuffix = filterCount > 0 ? ` (${filterCount})` : "";

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <button
          type="button"
          onClick={onToggleFiltersOpen}
          className={`inline-flex items-center gap-1.5 transition-colors hover:text-foreground ${
            filtersHighlighted ? "text-foreground" : ""
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters{filterSuffix}
        </button>

        {isLanding && (
          <button
            type="button"
            disabled={demoLoading || searching}
            onClick={onTrySampleFridge}
            className="transition-colors hover:text-foreground disabled:opacity-50"
          >
            {demoLoading ? "Loading..." : "Try sample"}
          </button>
        )}

        {hasIngredients && (
          <button
            type="button"
            disabled={searching}
            onClick={onClear}
            className="transition-colors hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <Button
        type="submit"
        size="sm"
        disabled={searching || !hasIngredients}
      >
        {searching ? "Searching..." : "Search"}
      </Button>
    </div>
  );
}

function SearchConsoleSection({
  isLanding,
  ingredients,
  dietaryFilters,
  filtersOpen,
  searching,
  demoLoading,
  searchError,
  onIngredientsChange,
  onToggleFiltersOpen,
  onToggleDietary,
  onTrySampleFridge,
  onClear,
  onSubmit,
  onOpenAuth,
  onOpenUpgrade,
}: {
  isLanding: boolean;
  ingredients: string[];
  dietaryFilters: DietaryFilter[];
  filtersOpen: boolean;
  searching: boolean;
  demoLoading: boolean;
  searchError: SearchErrorState | null;
  onIngredientsChange: (next: string[]) => void;
  onToggleFiltersOpen: () => void;
  onToggleDietary: (filter: DietaryFilter) => void;
  onTrySampleFridge: () => void;
  onClear: () => void;
  onSubmit: () => void;
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  return (
    <section className={isLanding ? "space-y-5" : "space-y-3"}>
      {isLanding && (
        <h1 className="text-2xl font-medium tracking-tight">
          What&apos;s in your fridge?
        </h1>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="space-y-3"
      >
        <IngredientTagInput
          ingredients={ingredients}
          onChange={onIngredientsChange}
          disabled={searching}
          onSubmitShortcut={onSubmit}
        />

        <SearchToolbar
          isLanding={isLanding}
          hasIngredients={ingredients.length > 0}
          filterCount={dietaryFilters.length}
          filtersOpen={filtersOpen}
          searching={searching}
          demoLoading={demoLoading}
          onToggleFiltersOpen={onToggleFiltersOpen}
          onTrySampleFridge={onTrySampleFridge}
          onClear={onClear}
        />

        {filtersOpen && (
          <DietaryFilterChips
            dietaryFilters={dietaryFilters}
            onToggleDietary={onToggleDietary}
          />
        )}
      </form>

      {searchError && (
        <SearchErrorBanner
          searchError={searchError}
          onOpenAuth={onOpenAuth}
          onOpenUpgrade={onOpenUpgrade}
        />
      )}
    </section>
  );
}

async function loadInitialSessionData(): Promise<{
  me: MeResponse;
  savedRecipes: SavedRecipeRecord[];
} | null> {
  try {
    const res = await fetch("/api/me", { cache: "no-store" });
    if (!res.ok) {
      return null;
    }
    const me = (await res.json()) as MeResponse;
    if (!me.user) {
      return { me, savedRecipes: [] };
    }
    const savedRes = await fetch(SAVED_RECIPES_ENDPOINT);
    if (!savedRes.ok) {
      return { me, savedRecipes: [] };
    }
    const savedData = (await savedRes.json()) as {
      recipes: SavedRecipeRecord[];
    };
    return { me, savedRecipes: savedData.recipes ?? [] };
  } catch {
    return null;
  }
}

function handleCheckoutQueryNotification() {
  const params = new URLSearchParams(window.location.search);
  const checkout = params.get("checkout");
  if (checkout === "success") {
    toast.success("Credits added.");
    window.history.replaceState({}, "", "/");
  } else if (checkout === "cancelled") {
    toast.info("Checkout cancelled.");
    window.history.replaceState({}, "", "/");
  }
}

export function FridgeMatchApp() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [mockMode, setMockMode] = useState(false);
  const [services, setServices] = useState<MeResponse["services"]>({
    database: "postgres",
    search: "mock",
    ai: "mock",
    stripe: "mock",
    oauthGithub: false,
    oauthGoogle: false,
  });

  const [ingredients, setIngredients] = useState<string[]>([]);
  const [dietaryFilters, setDietaryFilters] = useState<DietaryFilter[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [view, setView] = useState<"search" | "saved">("search");

  const [searching, setSearching] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [searchResponse, setSearchResponse] = useState<SearchResponse | null>(
    null
  );
  const [searchError, setSearchError] = useState<SearchErrorState | null>(null);

  const [savedRecipes, setSavedRecipes] = useState<SavedRecipeRecord[]>([]);
  const [savingUrls, setSavingUrls] = useState<Set<string>>(new Set());

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);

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

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const initial = await loadInitialSessionData();
      if (!active || !initial) {
        return;
      }
      setUser(initial.me.user);
      setMockMode(initial.me.mockMode);
      setServices(initial.me.services);
      setSavedRecipes(initial.savedRecipes);
    }

    void bootstrap();
    handleCheckoutQueryNotification();

    return () => {
      active = false;
    };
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
        setSearchError({ message: "Network error. Please try again." });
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
      const sampleFilters: DietaryFilter[] = data.sampleDietaryFilters ?? [
        "Vegan",
      ];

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
  const isLanding = view === "search" && !hasSearchActivity;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        user={user}
        view={view}
        savedCount={savedRecipes.length}
        onSelectView={setView}
        onOpenUpgrade={() => setUpgradeModalOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={() => void handleSignOut()}
      />

      <main
        className={`mx-auto flex w-full flex-1 flex-col px-4 sm:px-6 ${
          isLanding
            ? "max-w-xl justify-center pb-24"
            : "max-w-4xl gap-8 py-8"
        }`}
      >
        {view === "saved" ? (
          <SavedRecipesView
            savedRecipes={savedRecipes}
            onBack={() => setView("search")}
            onDeleteSaved={handleDeleteSaved}
          />
        ) : (
          <>
            <SearchConsoleSection
              isLanding={isLanding}
              ingredients={ingredients}
              dietaryFilters={dietaryFilters}
              filtersOpen={filtersOpen}
              searching={searching}
              demoLoading={demoLoading}
              searchError={searchError}
              onIngredientsChange={setIngredients}
              onToggleFiltersOpen={() => setFiltersOpen((prev) => !prev)}
              onToggleDietary={handleToggleDietary}
              onTrySampleFridge={() => void handleTrySampleFridge()}
              onClear={() => {
                setIngredients([]);
                setDietaryFilters([]);
              }}
              onSubmit={() => void executeSearch(ingredients, dietaryFilters)}
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenUpgrade={() => setUpgradeModalOpen(true)}
            />

            <SearchResultsSection
              searching={searching}
              searchResponse={searchResponse}
              savedUrlSet={savedUrlSet}
              savingUrls={savingUrls}
              onToggleSave={handleToggleSaveRecipe}
            />
          </>
        )}
      </main>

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
