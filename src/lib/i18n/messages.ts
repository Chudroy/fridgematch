import type { DietaryFilter } from "@/lib/dietary";
import type { Locale } from "@/lib/i18n/locale";
import enMessagesJson from "@/lib/i18n/dictionaries/en.json";
import esMessagesJson from "@/lib/i18n/dictionaries/es.json";

interface SampleFridgePreset {
  readonly label: string;
  readonly ingredients: readonly string[];
}

interface LoadingStageMessage {
  readonly label: string;
  readonly detail: string;
}

interface IntroStepMessage {
  readonly num: string;
  readonly title: string;
  readonly detail: string;
}

export interface AppMessages {
  common: {
    close: string;
  };
  meta: {
    title: string;
    description: string;
  };
  dietaryLabels: Record<DietaryFilter, string>;
  dietaryQueryTerms: Record<DietaryFilter, string>;
  quickStaples: readonly string[];
  sampleFridges: readonly SampleFridgePreset[];
  header: {
    saved: string;
    savedWithCount: string;
    creditSingular: string;
    creditPlural: string;
    signOut: string;
    signIn: string;
    howItWorks: string;
    languageLabel: string;
    languageShort: string;
    accountMenuLabel: string;
  };
  footer: {
    tagline: string;
    builtBy: string;
  };
  pantry: {
    eyebrow: string;
    headingIdle: string;
    headingSplit: string;
    clear: string;
    subtitle: string;
    quickAdd: string;
    dietary: string;
    freeAccount: string;
    trySample: string;
    submitSearching: string;
    submitUpdate: string;
    submitFind: string;
    zeroCreditsCta: string;
    creditsLeftSingular: string;
    creditsLeftPlural: string;
    dailyLimitReachedCta: string;
    freeSearchLeftSingular: string;
    freeSearchLeftPlural: string;
    placeholderEmpty: string;
    placeholderMax: string;
    placeholderMore: string;
    inputAriaLabel: string;
    removeIngredientPrefix: string;
    photoPromptTrigger: string;
  };
  results: {
    loadingTitle: string;
    loadingStages: readonly LoadingStageMessage[];
    checkingRecipesFor: string;
    rateLimitCta: string;
    insufficientCreditsCta: string;
    savedHeading: string;
    backToSearch: string;
    noSavedRecipes: string;
    recipeSingular: string;
    recipePlural: string;
    recipesYouCanCookSuffix: string;
    cacheHitCaption: string;
    sortedByFewestMissing: string;
    noMatchingRecipes: string;
    ingredientTip: string;
    includeHerbsAndSpices: string;
    includeHerbsAndSpicesHint: string;
    editPantry: string;
    pantryUpdatedBar: string;
    pantryUpdatedSummary: string;
    updateSearchCta: string;
  };
  recipeCard: {
    readyToCook: string;
    matchMissingOne: string;
    matchMissingMany: string;
    save: string;
    saved: string;
    saveAria: string;
    removeSavedAria: string;
    addToFridgeAria: string;
    removeFromFridgeAria: string;
    herbOrSpiceChipTitle: string;
    herbOrSpiceBadgeTitle: string;
  };
  intro: {
    eyebrow: string;
    title: string;
    description: string;
    yourFridge: string;
    previewIngredients: readonly string[];
    previewArrow: string;
    previewBadge: string;
    previewDomain: string;
    previewTitle: string;
    previewMissing: string;
    steps: readonly IntroStepMessage[];
    trySampleCta: string;
    startOwnCta: string;
    footnote: string;
  };
  auth: {
    title: string;
    descriptionPrefix: string;
    descriptionHighlight: string;
    descriptionSuffix: string;
    continueWithGoogle: string;
    continueWithGithub: string;
    dividerOr: string;
    tabEmailPassword: string;
    tabMagicLink: string;
    namePlaceholder: string;
    emailPlaceholder: string;
    passwordPlaceholder: string;
    pleaseWait: string;
    createAccountCta: string;
    signInCta: string;
    alreadyHaveAccount: string;
    newToFridgeMatch: string;
    createFreeAccount: string;
    checkInboxTitle: string;
    verificationSentPrefix: string;
    verificationSentSuffix: string;
    openLocalVerification: string;
    resendEmail: string;
    resent: string;
    backToSignIn: string;
    sending: string;
    sendMagicLinkCta: string;
    magicSentPrefix: string;
    openLocalMagicLink: string;
    useDifferentEmail: string;
    errors: {
      createAccountFailed: string;
      invalidCredentials: string;
      authRequestFailed: string;
      resendFailed: string;
      magicLinkFailed: string;
      socialFailedPrefix: string;
      userAlreadyExists: string;
      passwordTooShort: string;
      passwordTooLong: string;
      invalidEmail: string;
      tooManyRequests: string;
    };
  };
  upgrade: {
    badge: string;
    modeTest: string;
    modeLocalMock: string;
    titleTemplate: string;
    descriptionPrefix: string;
    descriptionVerbSingular: string;
    descriptionVerbPlural: string;
    descriptionSuffix: string;
    bulletLiveSearches: string;
    bulletFreeRepeats: string;
    bulletDemoCap: string;
    bulletNeverExpire: string;
    demoAlreadyClaimedNotice: string;
    testCardTitle: string;
    copy: string;
    copied: string;
    cardLabel: string;
    expLabel: string;
    cvcLabel: string;
    zipLabel: string;
    ctaBlocked: string;
    ctaOpening: string;
    ctaStripe: string;
    ctaMockTemplate: string;
    stripeSecurityNote: string;
    checkoutStartFailed: string;
    checkoutNetworkError: string;
  };
  fridgePrompt: {
    eyebrow: string;
    title: string;
    description: string;
    steps: readonly IntroStepMessage[];
    promptLabel: string;
    promptText: string;
    copyCta: string;
    copiedCta: string;
    copyError: string;
  };
  toasts: {
    creditsAdded: string;
    removeRecipeFailed: string;
    saveRecipeFailed: string;
    networkError: string;
    searchNetworkError: string;
    searchFailed: string;
  };
}

const EN_MESSAGES: AppMessages = enMessagesJson;
const ES_MESSAGES: AppMessages = esMessagesJson;

export function getMessages(locale: Locale): AppMessages {
  return locale === "es" ? ES_MESSAGES : EN_MESSAGES;
}

export function formatTemplate(
  template: string,
  values: Record<string, string | number>
): string {
  let result = template;
  for (const [key, val] of Object.entries(values)) {
    result = result.replaceAll(`{${key}}`, String(val));
  }
  return result;
}
