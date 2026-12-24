"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import type { DietaryFilter } from "@/lib/dietary";
import type { Locale } from "@/lib/i18n/locale";
import { toggleIngredientInPantry } from "@/lib/ingredient-match";
import type {
  RecipeResult,
  SavedRecipeRecord,
  SearchProvider,
  SearchResponse,
  SessionUser,
} from "@/lib/types";
import {
  MAX_INGREDIENTS,
  mergeIngredientTokens,
} from "@/components/ingredient-tag-input";
import { AppFooter, AppHeader } from "@/components/app-chrome";
import { useLocale } from "@/components/locale-provider";
import { PantryPanel, type RateLimitInfo } from "@/components/pantry-panel";
import {
  ResultsColumn,
  type SearchErrorState,
} from "@/components/search-results-column";
import { UpgradeModal } from "@/components/upgrade-modal";
import { AuthModal } from "@/components/auth-modal";
import { IntroModal } from "@/components/intro-modal";

const SAVED_RECIPES_ENDPOINT = "/api/recipes/saved";
const INTRO_SEEN_STORAGE_KEY = "fridgematch:intro-seen";
const INCLUDE_SPICES_STORAGE_KEY = "fridgematch:include-herbs-spices";
const PANTRY_INPUT_ID = "pantry-ingredient-input";

const includeSpicesListeners = new Set<() => void>();

function subscribeIncludeHerbsAndSpices(callback: () => void): () => void {
  includeSpicesListeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === INCLUDE_SPICES_STORAGE_KEY || event.key === null) {
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    includeSpicesListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getIncludeHerbsAndSpicesSnapshot(): boolean {
  try {
    return window.localStorage.getItem(INCLUDE_SPICES_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getIncludeHerbsAndSpicesServerSnapshot(): boolean {
  return false;
}

export type { RateLimitInfo };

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

const DEFAULT_SERVICES: AppServices = {
  database: "postgres",
  search: "mock",
  ai: "mock",
  stripe: "mock",
  oauthGithub: false,
  oauthGoogle: false,
};

function consumeCheckoutQueryParam(): "success" | "cancelled" | null {
  const params = new URLSearchParams(window.location.search);
  const checkout = params.get("checkout");
  if (checkout === "success" || checkout === "cancelled") {
    window.history.replaceState({}, "", "/");
    return checkout;
  }
  return null;
}

function buildQuerySignature(
  ingredients: string[],
  filters: DietaryFilter[],
  locale: Locale
): string {
  const ing = [...ingredients].sort((a, b) => a.localeCompare(b)).join("|");
  const flt = [...filters].sort((a, b) => a.localeCompare(b)).join("|");
  return `${locale}::${ing}::${flt}`;
}

function scheduleCheckoutRefreshPolls(
  startingCredits: number | null,
  refreshMe: () => Promise<MeResponse | null>,
  isActive: () => boolean
): number[] {
  const pollDelays = [700, 1800, 3500];
  let settled = false;

  return pollDelays.map((delay) =>
    window.setTimeout(() => {
      if (!isActive() || settled) {
        return;
      }
      void refreshMe().then((fresh) => {
        if (!isActive() || !fresh?.user) {
          return;
        }
        const creditsIncreased =
          startingCredits !== null && fresh.user.credits > startingCredits;
        if (fresh.testTopUpClaimed || creditsIncreased) {
          settled = true;
        }
      });
    }, delay)
  );
}

function scheduleFirstVisitIntro(
  onOpen: () => void,
  isActive: () => boolean
): number {
  return window.setTimeout(() => {
    if (!isActive()) {
      return;
    }
    try {
      if (!window.localStorage.getItem(INTRO_SEEN_STORAGE_KEY)) {
        onOpen();
      }
    } catch {
      // Ignore storage access errors in restricted privacy modes
    }
  }, 140);
}

async function fetchInitialClientSnapshot(): Promise<{
  me: MeResponse;
  saved: SavedRecipeRecord[];
} | null> {
  const res = await fetch("/api/me", { cache: "no-store" });
  if (!res.ok) {
    return null;
  }
  const me = (await res.json()) as MeResponse;
  if (!me.user) {
    return { me, saved: [] };
  }
  const savedRes = await fetch(SAVED_RECIPES_ENDPOINT);
  if (!savedRes.ok) {
    return { me, saved: [] };
  }
  const savedData = (await savedRes.json()) as { recipes: SavedRecipeRecord[] };
  return { me, saved: savedData.recipes ?? [] };
}

const EMPTY_INITIAL_DATA: InitialAppData = {
  user: null,
  rateLimit: null,
  savedRecipes: [],
  mockMode: false,
  stripeTestMode: false,
  testTopUpClaimed: false,
  packCredits: 10,
  services: DEFAULT_SERVICES,
};

function hasUnsentPantryChanges(
  lastSearchedSignature: string | null,
  currentSignature: string,
  draft: string
): boolean {
  if (lastSearchedSignature === null) {
    return false;
  }
  return currentSignature !== lastSearchedSignature || draft.trim().length > 0;
}

export function FridgeMatchApp({
  initialData,
}: {
  initialData?: InitialAppData;
}) {
  const { locale, messages } = useLocale();
  const seed = initialData ?? EMPTY_INITIAL_DATA;
  const [user, setUser] = useState<SessionUser | null>(seed.user);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(
    seed.rateLimit
  );
  const [mockMode, setMockMode] = useState(seed.mockMode);
  const [stripeTestMode, setStripeTestMode] = useState(seed.stripeTestMode);
  const [testTopUpClaimed, setTestTopUpClaimed] = useState(
    seed.testTopUpClaimed
  );
  const [packCredits, setPackCredits] = useState(seed.packCredits);
  const [services, setServices] = useState<AppServices>(seed.services);

  const [ingredients, setIngredients] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [dietaryFilters, setDietaryFilters] = useState<DietaryFilter[]>([]);
  const includeHerbsAndSpices = useSyncExternalStore(
    subscribeIncludeHerbsAndSpices,
    getIncludeHerbsAndSpicesSnapshot,
    getIncludeHerbsAndSpicesServerSnapshot
  );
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
    seed.savedRecipes
  );
  const [savingUrls, setSavingUrls] = useState<Set<string>>(new Set());

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [introModalOpen, setIntroModalOpen] = useState(false);

  const resultsAnchorRef = useRef<HTMLDivElement>(null);
  const checkoutStatusRef = useRef<
    "success" | "cancelled" | null | undefined
  >(undefined);
  const checkoutToastShownRef = useRef(false);
  const creditsAddedMessageRef = useRef(messages.toasts.creditsAdded);

  useEffect(() => {
    creditsAddedMessageRef.current = messages.toasts.creditsAdded;
  }, [messages.toasts.creditsAdded]);

  const applyMeResponse = useCallback((data: MeResponse) => {
    setUser(data.user);
    setRateLimit(data.rateLimit);
    setMockMode(data.mockMode);
    setStripeTestMode(Boolean(data.stripeTestMode));
    setTestTopUpClaimed(Boolean(data.testTopUpClaimed));
    if (typeof data.packCredits === "number") {
      setPackCredits(data.packCredits);
    }
    setServices(data.services);
  }, []);

  const markIntroSeen = useCallback(() => {
    try {
      window.localStorage.setItem(INTRO_SEEN_STORAGE_KEY, "1");
    } catch {
      // Ignore storage access errors in restricted privacy modes
    }
  }, []);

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
      applyMeResponse(data);
      if (data.user) {
        await fetchSavedRecipes();
      } else {
        setSavedRecipes([]);
      }
      return data;
    } catch {
      return null;
    }
  }, [applyMeResponse, fetchSavedRecipes]);

  useEffect(() => {
    if (checkoutStatusRef.current === undefined) {
      checkoutStatusRef.current = consumeCheckoutQueryParam();
    }
    const checkoutStatus = checkoutStatusRef.current;
    const timeouts: number[] = [];
    let active = true;
    const isActive = () => active;

    if (checkoutStatus === "success") {
      if (!checkoutToastShownRef.current) {
        checkoutToastShownRef.current = true;
        toast.success(creditsAddedMessageRef.current);
      }
      timeouts.push(
        ...scheduleCheckoutRefreshPolls(
          initialData?.user?.credits ?? null,
          refreshMe,
          isActive
        )
      );
    } else if (checkoutStatus !== "cancelled" && !initialData?.user) {
      timeouts.push(
        scheduleFirstVisitIntro(() => setIntroModalOpen(true), isActive)
      );
    }

    if (!initialData) {
      void fetchInitialClientSnapshot()
        .then((snapshot) => {
          if (active && snapshot) {
            applyMeResponse(snapshot.me);
            setSavedRecipes(snapshot.saved);
          }
        })
        .catch(() => {
          // Ignore network errors during optional client bootstrap
        });
    }

    return () => {
      active = false;
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, [applyMeResponse, initialData, refreshMe]);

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
      document.getElementById(PANTRY_INPUT_ID)?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleFailedSearchStatus = useCallback(
    (status: number, resetAt?: string) => {
      if (status === 429) {
        setRateLimit((prev) =>
          prev
            ? { ...prev, remaining: 0 }
            : { limit: 3, remaining: 0, resetAt: resetAt ?? null }
        );
      } else if (status === 402) {
        setUpgradeModalOpen(true);
      } else if (status === 401) {
        setAuthModalOpen(true);
      }
    },
    []
  );

  const executeSearch = useCallback(
    async (nextIngredients: string[], nextFilters: DietaryFilter[]) => {
      if (nextIngredients.length === 0) {
        return;
      }

      setSearching(true);
      setSearchError(null);
      setView("search");
      setLastSearchedSignature(
        buildQuerySignature(nextIngredients, nextFilters, locale)
      );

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
            locale,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          const errInfo: SearchErrorState = {
            code: data.error?.code,
            message: data.error?.message ?? messages.toasts.searchFailed,
            resetAt: data.error?.resetAt,
          };
          setSearchError(errInfo);
          handleFailedSearchStatus(res.status, errInfo.resetAt);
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
        setSearchError({ message: messages.toasts.searchNetworkError });
      } finally {
        setSearching(false);
      }
    },
    [
      handleFailedSearchStatus,
      locale,
      messages.toasts.searchFailed,
      messages.toasts.searchNetworkError,
    ]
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

  const handleToggleIncludeHerbsAndSpices = useCallback(() => {
    const next = !getIncludeHerbsAndSpicesSnapshot();
    try {
      window.localStorage.setItem(INCLUDE_SPICES_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage access errors in restricted privacy modes
    }
    includeSpicesListeners.forEach((listener) => listener());
  }, []);

  const handleToggleStaple = (staple: string) => {
    setIngredients((prev) =>
      toggleIngredientInPantry(prev, staple, MAX_INGREDIENTS)
    );
  };

  const handleFocusPantry = () => {
    const panel = document.getElementById("pantry-panel");
    panel?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => {
      document.getElementById(PANTRY_INPUT_ID)?.focus();
    }, 220);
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
        toast.error(messages.toasts.removeRecipeFailed);
        return;
      }
      setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
    } catch {
      toast.error(messages.toasts.networkError);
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
        toast.error(data.error?.message ?? messages.toasts.saveRecipeFailed);
        return;
      }
      setSavedRecipes((prev) => [data.recipe, ...prev]);
    } catch {
      toast.error(messages.toasts.networkError);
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
  const currentSignature = buildQuerySignature(
    ingredients,
    dietaryFilters,
    locale
  );
  const hasUnsentChanges = hasUnsentPantryChanges(
    lastSearchedSignature,
    currentSignature,
    draft
  );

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
              hasUnsentChanges={hasUnsentChanges}
              includeHerbsAndSpices={includeHerbsAndSpices}
              searchResponse={searchResponse}
              searchError={searchError}
              savedRecipes={savedRecipes}
              savedUrlSet={savedUrlSet}
              savingUrls={savingUrls}
              onToggleIncludeHerbsAndSpices={handleToggleIncludeHerbsAndSpices}
              onToggleSave={handleToggleSaveRecipe}
              onToggleIngredient={handleToggleStaple}
              onResubmit={handleSubmit}
              onFocusPantry={handleFocusPantry}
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
          handleSelectPreset(messages.sampleFridges[0].ingredients);
        }}
        onStartOwn={() => {
          markIntroSeen();
          setIntroModalOpen(false);
          requestAnimationFrame(() => {
            document.getElementById(PANTRY_INPUT_ID)?.focus();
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
