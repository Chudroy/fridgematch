"use client";

import * as React from "react";
import {
  Activity,
  AlertCircle,
  Bookmark,
  ChefHat,
  Coins,
  Database,
  Flame,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IngredientTagInput } from "@/components/ingredient-tag-input";
import { RecipeCard } from "@/components/recipe-card";
import { UpgradeModal } from "@/components/upgrade-modal";
import { AuthModal } from "@/components/auth-modal";

interface MeResponse {
  user: SessionUser | null;
  rateLimit: {
    limit: number;
    used: number;
    remaining: number;
    resetAt: string | null;
  } | null;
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
  const [rateLimit, setRateLimit] = React.useState<MeResponse["rateLimit"]>(null);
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
  const [activeTab, setActiveTab] = React.useState<string>("results");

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
      setRateLimit(data.rateLimit);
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
        setRateLimit(data.rateLimit);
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

    // Handle Stripe redirect query feedback
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    if (checkout === "success") {
      toast.success("Payment received! Your Chef Pack credits are ready.");
      window.history.replaceState({}, "", "/");
    } else if (checkout === "cancelled") {
      toast.info("Checkout cancelled — no charge was made.");
      window.history.replaceState({}, "", "/");
    }

    return () => {
      active = false;
    };
  }, []);

  const executeSearch = React.useCallback(
    async (nextIngredients: string[], nextFilters: DietaryFilter[]) => {
      if (nextIngredients.length === 0) {
        toast.error("Add at least 1 ingredient from your fridge.");
        return;
      }

      setSearching(true);
      setSearchError(null);
      setActiveTab("results");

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
            message: data.error?.message ?? "Search failed. Please try again.",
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

        if (payload.rateLimit) {
          setRateLimit({
            limit: payload.rateLimit.limit,
            used: payload.rateLimit.limit - payload.rateLimit.remaining,
            remaining: payload.rateLimit.remaining,
            resetAt: payload.rateLimit.resetAt,
          });
        }
      } catch {
        setSearchError({
          message: "Network error while searching recipes. Please try again.",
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
        toast.error(data.error?.message ?? "Could not start demo mode.");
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
      setRateLimit(null);
      setIngredients(sampleIngredients);
      setDietaryFilters(sampleFilters);

      toast.success(
        `Signed in as ${data.user.name} (${data.user.credits} credits loaded)!`
      );

      await fetchSavedRecipes();
      await executeSearch(sampleIngredients, sampleFilters);
    } catch {
      toast.error("Failed to launch sample fridge demo.");
    } finally {
      setDemoLoading(false);
    }
  };

  const handleToggleDietary = (filter: DietaryFilter) => {
    if (!user) {
      toast.info("Sign in or click 'Try Sample Fridge' to unlock dietary filters.");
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
      toast.info("Sign in or try Demo Mode to bookmark recipes.");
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
          toast.error("Could not remove saved recipe.");
          return;
        }
        setSavedRecipes((prev) => prev.filter((r) => r.id !== alreadySaved.id));
        toast.success("Removed from saved recipes.");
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
        toast.success("Recipe bookmarked!");
      }
    } catch {
      toast.error("Network error updating saved recipes.");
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
        toast.error("Could not delete bookmark.");
        return;
      }
      setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
      toast.success("Removed bookmark.");
    } catch {
      toast.error("Failed to remove bookmark.");
    }
  };

  const handleSignOut = async () => {
    await authClient.signOut();
    setUser(null);
    setSavedRecipes([]);
    setDietaryFilters([]);
    toast.success("Signed out.");
    await refreshMe();
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
              <ChefHat className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight">
                  FridgeMatch
                </span>
                {mockMode && (
                  <Badge
                    variant="outline"
                    className="hidden sm:inline-flex border-amber-300 bg-amber-50 text-[10px] font-mono text-amber-900"
                  >
                    LOCAL MOCK MODE
                  </Badge>
                )}
              </div>
              <p className="hidden text-[11px] text-muted-foreground sm:block">
                Retrieval-grounded reverse recipe search
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setUpgradeModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
                >
                  <Coins className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{user.credits} credits</span>
                  <span className="ml-0.5 rounded-full bg-emerald-700 px-1.5 py-0.5 text-[10px] text-white">
                    + Top Up
                  </span>
                </button>

                <div className="hidden items-center gap-2 md:flex">
                  {user.isDemo && (
                    <Badge
                      variant="secondary"
                      className="bg-amber-100 text-amber-900 text-[11px]"
                    >
                      Demo Account
                    </Badge>
                  )}
                  <span className="text-xs font-medium text-muted-foreground">
                    {user.name}
                  </span>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleSignOut}
                  className="gap-1.5 text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>
              </>
            ) : (
              <>
                {rateLimit && (
                  <Badge
                    variant="outline"
                    className="hidden sm:inline-flex gap-1.5 font-mono text-[11px]"
                  >
                    {rateLimit.remaining}/{rateLimit.limit} free searches left
                  </Badge>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAuthModalOpen(true)}
                  className="gap-1.5 text-xs font-semibold"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Hero & Search Console */}
        <section className="rounded-2xl border border-border/80 bg-gradient-to-b from-emerald-50/50 via-white to-white p-5 shadow-xs sm:p-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                Real recipe URLs · Zero AI hallucinations · 7-day Postgres cache
              </div>
              <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                What can I cook with what&apos;s already in my fridge?
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Add your available ingredients to search real recipes across the
                web, ranked by the fewest missing pantry items.
              </p>
            </div>

            {/* 1-Click Reviewer Demo CTA above the fold */}
            <div className="shrink-0">
              <Button
                type="button"
                size="lg"
                disabled={demoLoading || searching}
                onClick={handleTrySampleFridge}
                className="w-full gap-2 bg-amber-500 text-amber-950 shadow-sm hover:bg-amber-400 md:w-auto font-semibold"
              >
                <Sparkles className="h-4 w-4" />
                {demoLoading ? "Loading Sample Fridge..." : "Try Sample Fridge"}
              </Button>
              <p className="mt-1.5 text-center text-[11px] text-muted-foreground md:text-right">
                1-click reviewer demo · Pre-loaded with 15 credits
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeSearch(ingredients, dietaryFilters);
            }}
            className="mt-6 space-y-4"
          >
            <IngredientTagInput
              ingredients={ingredients}
              onChange={setIngredients}
              disabled={searching}
              onSubmitShortcut={() => void executeSearch(ingredients, dietaryFilters)}
            />

            {/* Dietary Toggles */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                  Dietary filters:
                  {!user && <Lock className="h-3 w-3 text-muted-foreground/80" />}
                </span>
                {DIETARY_FILTERS.map((filter) => {
                  const active = dietaryFilters.includes(filter);
                  return (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => handleToggleDietary(filter)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition border ${
                        active
                          ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                          : "border-border bg-white text-foreground/80 hover:border-emerald-300 hover:bg-emerald-50"
                      }`}
                    >
                      {filter}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                {ingredients.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={searching}
                    onClick={() => {
                      setIngredients([]);
                      setDietaryFilters([]);
                    }}
                    className="text-xs text-muted-foreground"
                  >
                    Clear
                  </Button>
                )}
                <Button
                  type="submit"
                  size="lg"
                  disabled={searching || ingredients.length === 0}
                  className="gap-2 px-6 font-semibold shadow-xs"
                >
                  <Search className="h-4 w-4" />
                  {searching ? "Matching Recipes..." : "Find Recipes"}
                </Button>
              </div>
            </div>
          </form>

          {/* Inline Error / Rate-Limit / Out-of-Credits Banner */}
          {searchError && (
            <div className="mt-5 flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">{searchError.message}</p>
                  {searchError.resetAt && (
                    <p className="mt-0.5 text-xs text-destructive/80">
                      Window resets at{" "}
                      {new Date(searchError.resetAt).toLocaleString()}
                    </p>
                  )}
                </div>
              </div>
              {searchError.code === "RATE_LIMIT_EXCEEDED" && (
                <div className="flex shrink-0 gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setAuthModalOpen(true)}
                  >
                    Sign In (+5 Credits)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleTrySampleFridge}
                  >
                    Try Sample Fridge
                  </Button>
                </div>
              )}
              {searchError.code === "INSUFFICIENT_CREDITS" && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setUpgradeModalOpen(true)}
                >
                  Buy Chef Pack ($5)
                </Button>
              )}
            </div>
          )}
        </section>

        {/* Results & Saved Recipes Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="results" className="gap-1.5 px-3">
                <Flame className="h-3.5 w-3.5" />
                Search Results
                {searchResponse ? ` (${searchResponse.recipes.length})` : ""}
              </TabsTrigger>
              <TabsTrigger value="saved" className="gap-1.5 px-3">
                <Bookmark className="h-3.5 w-3.5" />
                Saved Recipes ({savedRecipes.length})
              </TabsTrigger>
            </TabsList>

            {searchResponse && activeTab === "results" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={searching}
                onClick={() =>
                  void executeSearch(
                    searchResponse.normalizedIngredients,
                    searchResponse.dietaryFilters
                  )
                }
                className="gap-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-run Same Query (Test Cache Hit)
              </Button>
            )}
          </div>

          <TabsContent value="results" className="mt-4 space-y-4">
            {/* Cache / Latency Telemetry Strip */}
            {searchResponse && !searching && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-white px-4 py-3 text-xs shadow-2xs">
                <div className="flex flex-wrap items-center gap-2">
                  {searchResponse.cacheHit ? (
                    <Badge className="gap-1 bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold">
                      <Zap className="h-3.5 w-3.5 fill-emerald-600 text-emerald-700" />
                      Cache Hit · {searchResponse.latencyMs}ms · $0 API · 0 credits
                    </Badge>
                  ) : (
                    <Badge
                      variant="secondary"
                      className="gap-1 bg-sky-50 text-sky-900 border border-sky-200 font-semibold"
                    >
                      <Database className="h-3.5 w-3.5 text-sky-700" />
                      Live Search · {searchResponse.latencyMs}ms
                      {searchResponse.creditDeducted ? " · -1 credit" : ""}
                    </Badge>
                  )}

                  <span className="font-mono text-[11px] text-muted-foreground">
                    key: {searchResponse.cacheKey.slice(0, 12)}…
                  </span>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-mono">
                  <span>search:{searchResponse.provider}</span>
                  <span>·</span>
                  <span>ai:{searchResponse.aiProvider}</span>
                </div>
              </div>
            )}

            {/* Loading Skeletons */}
            {searching && (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <Card key={idx} className="p-5 space-y-4">
                    <div className="flex gap-2">
                      <Skeleton className="h-5 w-28" />
                      <Skeleton className="h-5 w-16" />
                    </div>
                    <Skeleton className="h-6 w-4/5" />
                    <Skeleton className="h-2 w-full" />
                    <div className="flex flex-wrap gap-2">
                      <Skeleton className="h-6 w-20" />
                      <Skeleton className="h-6 w-24" />
                      <Skeleton className="h-6 w-16" />
                    </div>
                    <Skeleton className="h-9 w-full" />
                  </Card>
                ))}
              </div>
            )}

            {/* Results Grid */}
            {!searching && searchResponse && searchResponse.recipes.length > 0 && (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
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

            {/* Empty State */}
            {!searching && !searchResponse && (
              <div className="rounded-2xl border border-dashed border-border bg-white/70 p-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <ChefHat className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-lg font-semibold">
                  Your fridge is ready for matching
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
                  Type a few ingredients above—or click{" "}
                  <strong>Try Sample Fridge</strong> to sign into a seeded demo
                  account and run an instant search.
                </p>
              </div>
            )}

            {!searching &&
              searchResponse &&
              searchResponse.recipes.length === 0 && (
                <div className="rounded-2xl border border-border bg-white p-10 text-center">
                  <p className="text-base font-semibold">
                    No verified recipes matched those exact constraints.
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Try removing a dietary filter or adding a staple ingredient
                    like eggs, pasta, rice, or olive oil.
                  </p>
                </div>
              )}
          </TabsContent>

          <TabsContent value="saved" className="mt-4">
            {!user ? (
              <Card className="p-8 text-center">
                <CardContent className="space-y-3 p-0">
                  <Bookmark className="mx-auto h-8 w-8 text-muted-foreground" />
                  <h3 className="text-base font-semibold">
                    Sign in to save your favorite recipes
                  </h3>
                  <p className="mx-auto max-w-md text-sm text-muted-foreground">
                    Saved recipes are persisted in PostgreSQL per account with a
                    unique <code>(user_id, recipe_url)</code> guard.
                  </p>
                  <div className="flex justify-center gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setAuthModalOpen(true)}
                    >
                      Sign In
                    </Button>
                    <Button type="button" onClick={handleTrySampleFridge}>
                      Try Sample Fridge
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : savedRecipes.length === 0 ? (
              <Card className="p-8 text-center">
                <CardContent className="space-y-2 p-0">
                  <Bookmark className="mx-auto h-8 w-8 text-muted-foreground" />
                  <h3 className="text-base font-semibold">No saved recipes yet</h3>
                  <p className="text-sm text-muted-foreground">
                    Click the bookmark icon on any recipe card to save it here.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {savedRecipes.map((saved) => (
                  <div key={saved.id} className="relative">
                    <RecipeCard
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
                    <button
                      type="button"
                      onClick={() => void handleDeleteSaved(saved.id)}
                      className="sr-only"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete {saved.title}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* Architecture Footer Strip */}
        <section className="mt-4 grid gap-3 border-t border-border/80 pt-8 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Hallucination Prevention",
              desc: "Live search supplies real URLs; Vercel AI SDK only extracts & ranks verified snippets.",
            },
            {
              title: "Deterministic SHA-256 Cache",
              desc: "Order-independent ingredient hashing with a 7-day Postgres TTL eliminates duplicate API spend.",
            },
            {
              title: "Sliding-Window Abuse Control",
              desc: "Zod validation + hashed-IP 24h sliding-window rate limits returning 429 with reset times.",
            },
            {
              title: "Transactional Stripe Billing",
              desc: "Raw-body webhook signature checks + Postgres stripe_events idempotency transactions.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-border/70 bg-white/80 p-4"
            >
              <h3 className="text-xs font-bold text-foreground">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {item.desc}
              </p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-border/70 bg-white/60 py-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-muted-foreground sm:px-6">
          <span>FridgeMatch — Next.js, Drizzle ORM, Better Auth, Vercel AI SDK, Stripe</span>
          <a
            href="/api/health"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-mono text-emerald-800 hover:underline"
          >
            <Activity className="h-3.5 w-3.5" />
            GET /api/health ({services.database})
          </a>
        </div>
      </footer>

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
