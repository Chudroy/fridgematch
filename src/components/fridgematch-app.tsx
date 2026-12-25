"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import type { DietaryFilter } from "@/lib/dietary";
import { toggleIngredientInPantry } from "@/lib/ingredient-match";
import type {
  AppServices,
  InitialAppData,
  MeResponse,
  RateLimitInfo,
  SavedRecipeRecord,
  SessionUser,
} from "@/lib/types";
import {
  MAX_INGREDIENTS,
  mergeIngredientTokens,
} from "@/components/ingredient-tag-input";
import { AppFooter, AppHeader } from "@/components/app-chrome";
import { useLocale } from "@/components/locale-provider";
import { PantryPanel } from "@/components/pantry-panel";
import { ResultsColumn } from "@/components/search-results-column";
import { UpgradeModal } from "@/components/upgrade-modal";
import { AuthModal } from "@/components/auth-modal";
import { IntroModal } from "@/components/intro-modal";
import {
  markIntroSeen,
  scheduleFirstVisitIntro,
  useIncludeHerbsAndSpices,
} from "@/components/use-pantry-preferences";
import {
  buildQuerySignature,
  hasUnsentPantryChanges,
  useRecipeSearch,
} from "@/components/use-recipe-search";
import {
  SAVED_RECIPES_ENDPOINT,
  useSavedRecipes,
} from "@/components/use-saved-recipes";

const PANTRY_INPUT_ID = "pantry-ingredient-input";

const DEFAULT_SERVICES: AppServices = {
  database: "postgres",
  search: "mock",
  ai: "mock",
  stripe: "mock",
  oauthGithub: false,
  oauthGoogle: false,
};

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

function consumeCheckoutQueryParam(): "success" | "cancelled" | null {
  const params = new URLSearchParams(window.location.search);
  const checkout = params.get("checkout");
  if (checkout === "success" || checkout === "cancelled") {
    window.history.replaceState({}, "", "/");
    return checkout;
  }
  return null;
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
  const savedData = (await savedRes.json()) as {
    recipes?: SavedRecipeRecord[];
  };
  return { me, saved: savedData.recipes ?? [] };
}

function focusPantryInput(): void {
  const panel = document.getElementById("pantry-panel");
  panel?.scrollIntoView({ behavior: "smooth", block: "start" });
  window.setTimeout(() => {
    document.getElementById(PANTRY_INPUT_ID)?.focus();
  }, 220);
}

function useAppAccountState(seed: InitialAppData) {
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

  const updateUserCredits = useCallback((nextCredits: number) => {
    setUser((prev) => (prev ? { ...prev, credits: nextCredits } : prev));
  }, []);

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

  return {
    user,
    setUser,
    rateLimit,
    setRateLimit,
    mockMode,
    stripeTestMode,
    testTopUpClaimed,
    setTestTopUpClaimed,
    packCredits,
    services,
    updateUserCredits,
    applyMeResponse,
  };
}

function useSessionBootstrap(
  initialData: InitialAppData | undefined,
  creditsAddedMessage: string,
  applyMeResponse: (data: MeResponse) => void,
  fetchSavedRecipes: () => Promise<void>,
  setSavedRecipes: (recipes: SavedRecipeRecord[]) => void,
  openIntro: () => void
) {
  const checkoutStatusRef = useRef<"success" | "cancelled" | null | undefined>(
    undefined
  );
  const checkoutToastShownRef = useRef(false);
  const creditsAddedMessageRef = useRef(creditsAddedMessage);

  useEffect(() => {
    creditsAddedMessageRef.current = creditsAddedMessage;
  }, [creditsAddedMessage]);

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
  }, [applyMeResponse, fetchSavedRecipes, setSavedRecipes]);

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
      timeouts.push(scheduleFirstVisitIntro(openIntro, isActive));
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
  }, [applyMeResponse, initialData, openIntro, refreshMe, setSavedRecipes]);

  return refreshMe;
}

function usePantryFocusShortcut() {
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
}

function FridgeMatchModals({
  introModalOpen,
  authModalOpen,
  upgradeModalOpen,
  user,
  mockMode,
  services,
  stripeTestMode,
  testTopUpClaimed,
  packCredits,
  onIntroOpenChange,
  onTrySample,
  onAuthOpenChange,
  onAuthSuccess,
  onUpgradeOpenChange,
  onCreditsUpdated,
}: {
  introModalOpen: boolean;
  authModalOpen: boolean;
  upgradeModalOpen: boolean;
  user: SessionUser | null;
  mockMode: boolean;
  services: AppServices;
  stripeTestMode: boolean;
  testTopUpClaimed: boolean;
  packCredits: number;
  onIntroOpenChange: (nextOpen: boolean) => void;
  onTrySample: () => void;
  onAuthOpenChange: (nextOpen: boolean) => void;
  onAuthSuccess: () => Promise<void>;
  onUpgradeOpenChange: (nextOpen: boolean) => void;
  onCreditsUpdated: (newCredits: number, claimed?: boolean) => void;
}) {
  return (
    <>
      <IntroModal
        open={introModalOpen}
        onOpenChange={onIntroOpenChange}
        onTrySample={onTrySample}
        onStartOwn={() => {
          markIntroSeen();
          onIntroOpenChange(false);
          requestAnimationFrame(() => {
            document.getElementById(PANTRY_INPUT_ID)?.focus();
          });
        }}
      />

      <AuthModal
        open={authModalOpen}
        onOpenChange={onAuthOpenChange}
        mockMode={mockMode}
        oauthGithub={services.oauthGithub}
        oauthGoogle={services.oauthGoogle}
        onAuthSuccess={onAuthSuccess}
      />

      {user && (
        <UpgradeModal
          open={upgradeModalOpen}
          onOpenChange={onUpgradeOpenChange}
          stripeMode={services.stripe}
          stripeTestMode={stripeTestMode}
          testTopUpClaimed={testTopUpClaimed}
          packCredits={packCredits}
          currentCredits={user.credits}
          onCreditsUpdated={onCreditsUpdated}
        />
      )}
    </>
  );
}

function useModalStates() {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [introModalOpen, setIntroModalOpen] = useState(false);

  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const openUpgradeModal = useCallback(() => setUpgradeModalOpen(true), []);
  const openIntroModal = useCallback(() => setIntroModalOpen(true), []);

  return {
    authModalOpen,
    setAuthModalOpen,
    upgradeModalOpen,
    setUpgradeModalOpen,
    introModalOpen,
    setIntroModalOpen,
    openAuthModal,
    openUpgradeModal,
    openIntroModal,
  };
}

function usePantryState(
  user: SessionUser | null,
  openAuthModal: () => void,
  executeSearch: (
    nextIngredients: string[],
    nextFilters: DietaryFilter[]
  ) => Promise<void>
) {
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [dietaryFilters, setDietaryFilters] = useState<DietaryFilter[]>([]);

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

  const handleToggleStaple = (staple: string) => {
    setIngredients((prev) =>
      toggleIngredientInPantry(prev, staple, MAX_INGREDIENTS)
    );
  };

  const handleToggleDietary = (filter: DietaryFilter) => {
    if (!user) {
      openAuthModal();
      return;
    }
    setDietaryFilters((prev) =>
      prev.includes(filter)
        ? prev.filter((f) => f !== filter)
        : [...prev, filter]
    );
  };

  const handleClear = () => {
    setIngredients([]);
    setDraft("");
    setDietaryFilters([]);
  };

  return {
    ingredients,
    setIngredients,
    draft,
    setDraft,
    dietaryFilters,
    setDietaryFilters,
    handleSubmit,
    handleSelectPreset,
    handleToggleStaple,
    handleToggleDietary,
    handleClear,
  };
}

function FridgeMatchWorkspace({
  isSplit,
  user,
  rateLimit,
  view,
  ingredients,
  draft,
  dietaryFilters,
  includeHerbsAndSpices,
  hasUnsentChanges,
  searching,
  searchResponse,
  searchError,
  savedRecipes,
  savedUrlSet,
  savingUrls,
  resultsAnchorRef,
  onIngredientsChange,
  onDraftChange,
  onToggleStaple,
  onToggleDietary,
  onSelectPreset,
  onClear,
  onSubmit,
  onToggleIncludeHerbsAndSpices,
  onToggleSave,
  onDeleteSaved,
  onBackToSearch,
  onOpenAuth,
  onOpenUpgrade,
}: {
  isSplit: boolean;
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  view: "search" | "saved";
  ingredients: string[];
  draft: string;
  dietaryFilters: DietaryFilter[];
  includeHerbsAndSpices: boolean;
  hasUnsentChanges: boolean;
  searching: boolean;
  searchResponse: ReturnType<typeof useRecipeSearch>["searchResponse"];
  searchError: ReturnType<typeof useRecipeSearch>["searchError"];
  savedRecipes: SavedRecipeRecord[];
  savedUrlSet: Set<string>;
  savingUrls: Set<string>;
  resultsAnchorRef: RefObject<HTMLDivElement | null>;
  onIngredientsChange: (next: string[]) => void;
  onDraftChange: (value: string) => void;
  onToggleStaple: (item: string) => void;
  onToggleDietary: (filter: DietaryFilter) => void;
  onSelectPreset: (presetIngredients: readonly string[]) => void;
  onClear: () => void;
  onSubmit: () => void;
  onToggleIncludeHerbsAndSpices: () => void;
  onToggleSave: ReturnType<typeof useSavedRecipes>["handleToggleSaveRecipe"];
  onDeleteSaved: ReturnType<typeof useSavedRecipes>["handleDeleteSaved"];
  onBackToSearch: () => void;
  onOpenAuth: () => void;
  onOpenUpgrade: () => void;
}) {
  return (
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
        onIngredientsChange={onIngredientsChange}
        onDraftChange={onDraftChange}
        onToggleStaple={onToggleStaple}
        onToggleDietary={onToggleDietary}
        onSelectPreset={onSelectPreset}
        onClear={onClear}
        onSubmit={onSubmit}
        onOpenAuth={onOpenAuth}
        onOpenUpgrade={onOpenUpgrade}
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
            onToggleIncludeHerbsAndSpices={onToggleIncludeHerbsAndSpices}
            onToggleSave={onToggleSave}
            onToggleIngredient={onToggleStaple}
            onResubmit={onSubmit}
            onFocusPantry={focusPantryInput}
            onDeleteSaved={onDeleteSaved}
            onBackToSearch={onBackToSearch}
            onOpenAuth={onOpenAuth}
            onOpenUpgrade={onOpenUpgrade}
          />
        </div>
      )}
    </main>
  );
}

function useFridgeMatchController(initialData?: InitialAppData) {
  const { locale, messages } = useLocale();
  const seed = initialData ?? EMPTY_INITIAL_DATA;
  const account = useAppAccountState(seed);
  const modals = useModalStates();
  const [includeHerbsAndSpices, handleToggleIncludeHerbsAndSpices] =
    useIncludeHerbsAndSpices();
  const [view, setView] = useState<"search" | "saved">("search");
  const resultsAnchorRef = useRef<HTMLDivElement>(null);

  const showSearchView = useCallback(() => setView("search"), []);
  const scrollMobileToResults = useCallback(() => {
    if (window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        resultsAnchorRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }, []);

  const saved = useSavedRecipes({
    initialRecipes: seed.savedRecipes,
    user: account.user,
    toasts: messages.toasts,
    onRequireAuth: modals.openAuthModal,
  });

  const search = useRecipeSearch({
    locale,
    toasts: messages.toasts,
    onCreditsUpdated: account.updateUserCredits,
    onRateLimitUpdated: account.setRateLimit,
    onShowSearchView: showSearchView,
    onRequireAuth: modals.openAuthModal,
    onRequireUpgrade: modals.openUpgradeModal,
    onMobileSearchStart: scrollMobileToResults,
  });

  const pantry = usePantryState(
    account.user,
    modals.openAuthModal,
    search.executeSearch
  );

  const refreshMe = useSessionBootstrap(
    initialData,
    messages.toasts.creditsAdded,
    account.applyMeResponse,
    saved.fetchSavedRecipes,
    saved.setSavedRecipes,
    modals.openIntroModal
  );

  usePantryFocusShortcut();

  const handleSignOut = async () => {
    await authClient.signOut();
    account.setUser(null);
    saved.setSavedRecipes([]);
    pantry.setDietaryFilters([]);
    showSearchView();
    await refreshMe();
  };

  const isSplit =
    view === "saved" ||
    Boolean(search.searching || search.searchResponse || search.searchError);
  const hasUnsentChanges = hasUnsentPantryChanges(
    search.lastSearchedSignature,
    buildQuerySignature(pantry.ingredients, pantry.dietaryFilters, locale),
    pantry.draft
  );

  return {
    messages,
    account,
    modals,
    includeHerbsAndSpices,
    handleToggleIncludeHerbsAndSpices,
    view,
    setView,
    showSearchView,
    resultsAnchorRef,
    saved,
    search,
    pantry,
    refreshMe,
    handleSignOut,
    isSplit,
    hasUnsentChanges,
  };
}

export function FridgeMatchApp({
  initialData,
}: {
  initialData?: InitialAppData;
}) {
  const {
    messages,
    account,
    modals,
    includeHerbsAndSpices,
    handleToggleIncludeHerbsAndSpices,
    view,
    setView,
    showSearchView,
    resultsAnchorRef,
    saved,
    search,
    pantry,
    refreshMe,
    handleSignOut,
    isSplit,
    hasUnsentChanges,
  } = useFridgeMatchController(initialData);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        user={account.user}
        view={view}
        savedCount={saved.savedRecipes.length}
        onSelectHome={() => {
          showSearchView();
          search.clearSearchResults();
        }}
        onToggleSaved={() =>
          setView((prev) => (prev === "saved" ? "search" : "saved"))
        }
        onOpenIntro={modals.openIntroModal}
        onOpenUpgrade={modals.openUpgradeModal}
        onOpenAuth={modals.openAuthModal}
        onSignOut={() => void handleSignOut()}
      />

      <FridgeMatchWorkspace
        isSplit={isSplit}
        user={account.user}
        rateLimit={account.rateLimit}
        view={view}
        ingredients={pantry.ingredients}
        draft={pantry.draft}
        dietaryFilters={pantry.dietaryFilters}
        includeHerbsAndSpices={includeHerbsAndSpices}
        hasUnsentChanges={hasUnsentChanges}
        searching={search.searching}
        searchResponse={search.searchResponse}
        searchError={search.searchError}
        savedRecipes={saved.savedRecipes}
        savedUrlSet={saved.savedUrlSet}
        savingUrls={saved.savingUrls}
        resultsAnchorRef={resultsAnchorRef}
        onIngredientsChange={pantry.setIngredients}
        onDraftChange={pantry.setDraft}
        onToggleStaple={pantry.handleToggleStaple}
        onToggleDietary={pantry.handleToggleDietary}
        onSelectPreset={pantry.handleSelectPreset}
        onClear={pantry.handleClear}
        onSubmit={pantry.handleSubmit}
        onToggleIncludeHerbsAndSpices={handleToggleIncludeHerbsAndSpices}
        onToggleSave={saved.handleToggleSaveRecipe}
        onDeleteSaved={saved.handleDeleteSaved}
        onBackToSearch={showSearchView}
        onOpenAuth={modals.openAuthModal}
        onOpenUpgrade={modals.openUpgradeModal}
      />

      <AppFooter />

      <FridgeMatchModals
        introModalOpen={modals.introModalOpen}
        authModalOpen={modals.authModalOpen}
        upgradeModalOpen={modals.upgradeModalOpen}
        user={account.user}
        mockMode={account.mockMode}
        services={account.services}
        stripeTestMode={account.stripeTestMode}
        testTopUpClaimed={account.testTopUpClaimed}
        packCredits={account.packCredits}
        onIntroOpenChange={(nextOpen) => {
          modals.setIntroModalOpen(nextOpen);
          if (!nextOpen) {
            markIntroSeen();
          }
        }}
        onTrySample={() => {
          markIntroSeen();
          modals.setIntroModalOpen(false);
          const firstPreset = messages.sampleFridges[0];
          if (firstPreset) {
            pantry.handleSelectPreset(firstPreset.ingredients);
          }
        }}
        onAuthOpenChange={modals.setAuthModalOpen}
        onAuthSuccess={async () => {
          await refreshMe();
        }}
        onUpgradeOpenChange={modals.setUpgradeModalOpen}
        onCreditsUpdated={(newCredits, claimed) => {
          account.updateUserCredits(newCredits);
          if (claimed) {
            account.setTestTopUpClaimed(true);
          }
        }}
      />
    </div>
  );
}
