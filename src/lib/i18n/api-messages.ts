import type { Locale } from "@/lib/i18n/locale";

export interface ApiMessages {
  invalidJson: string;
  minOneIngredient: string;
  dietaryRequiresAccount: string;
  dailyCapacityReached: string;
  signInToBuyPack: string;
  demoTopUpAlreadyClaimed: string;
  billingUnavailable: string;
  signInToViewSaved: string;
  signInToSave: string;
  signInToManageSaved: string;
  signInToRemoveSaved: string;
  recipeAlreadySaved: string;
  savedRecipeCapReached: (max: number) => string;
  missingDeleteParam: string;
  savedRecipeNotFound: string;
  rateLimitExceeded: (limit: number) => string;
  insufficientCredits: string;
  upstreamUnavailable: (service: string) => string;
  invalidPayload: string;
  unexpectedError: string;
  packName: (isDemo: boolean, credits: number) => string;
  packDescription: (isDemo: boolean, credits: number) => string;
  authEmails: {
    verifySubject: string;
    verifyText: (url: string) => string;
    verifyHtml: (url: string) => string;
    magicSubject: string;
    magicText: (url: string) => string;
    magicHtml: (url: string) => string;
  };
}

const EN_API_MESSAGES: ApiMessages = {
  invalidJson: "Request body must be valid JSON.",
  minOneIngredient: "Enter at least 1 valid ingredient.",
  dietaryRequiresAccount:
    "Dietary filters require an account. Sign in for 5 free credits.",
  dailyCapacityReached:
    "Daily live recipe search capacity has been reached. Cached searches still work—please try again tomorrow.",
  signInToBuyPack: "Sign in to purchase the Chef Pack.",
  demoTopUpAlreadyClaimed:
    "You have already claimed the one-time demo top-up for this account.",
  billingUnavailable: "Billing is temporarily unavailable.",
  signInToViewSaved: "Sign in to view your saved recipes.",
  signInToSave: "Sign in to save recipes.",
  signInToManageSaved: "Sign in to manage saved recipes.",
  signInToRemoveSaved: "Sign in to remove saved recipes.",
  recipeAlreadySaved: "This recipe is already in your saved list.",
  savedRecipeCapReached: (max) =>
    `You can save up to ${max} recipes. Remove an older one to save more.`,
  missingDeleteParam: "Provide either 'id' or 'recipeUrl' query parameter.",
  savedRecipeNotFound: "Saved recipe not found.",
  rateLimitExceeded: (limit) =>
    `Anonymous search limit reached (${limit} searches per 24 hours). Sign in for 5 free credits or try again later.`,
  insufficientCredits:
    "You are out of search credits. Top up with the Chef Pack to continue.",
  upstreamUnavailable: (service) =>
    `Upstream ${service} service is temporarily unavailable.`,
  invalidPayload: "Invalid request payload.",
  unexpectedError: "An unexpected server error occurred. Please try again.",
  packName: (isDemo, credits) =>
    isDemo
      ? `Chef Pack (Demo) (${credits} Credits)`
      : `Chef Pack (${credits} Credits)`,
  packDescription: (isDemo, credits) =>
    isDemo
      ? `${credits} live FridgeMatch recipe searches (one-time test top-up per account)`
      : `${credits} live FridgeMatch recipe searches (cached repeats are always free)`,
  authEmails: {
    verifySubject: "Verify your FridgeMatch email",
    verifyText: (url) =>
      `Verify your email address to activate your FridgeMatch account:\n\n${url}\n\nThis link expires in 1 hour. If you did not create an account, you can safely ignore this email.`,
    verifyHtml: (url) =>
      `<p>Welcome to <strong>FridgeMatch</strong>! Click below to verify your email address:</p><p><a href="${url}">Verify email address</a></p><p>This link expires in 1 hour. If you did not create an account, you can safely ignore this email.</p>`,
    magicSubject: "Sign in to FridgeMatch",
    magicText: (url) =>
      `Sign in to FridgeMatch using this link:\n\n${url}\n\nIf you did not request this, you can safely ignore this email.`,
    magicHtml: (url) =>
      `<p>Click below to sign in to <strong>FridgeMatch</strong>:</p><p><a href="${url}">Sign in to FridgeMatch</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
  },
};

const ES_API_MESSAGES: ApiMessages = {
  invalidJson: "El cuerpo de la petición debe ser un JSON válido.",
  minOneIngredient: "Introduce al menos 1 ingrediente válido.",
  dietaryRequiresAccount:
    "Los filtros de dieta requieren cuenta. Inicia sesión para conseguir 5 créditos gratis.",
  dailyCapacityReached:
    "Se ha alcanzado la capacidad diaria de búsquedas en vivo. Las búsquedas en caché siguen funcionando; vuelve a intentarlo mañana.",
  signInToBuyPack: "Inicia sesión para adquirir el Pack Chef.",
  demoTopUpAlreadyClaimed:
    "Ya has utilizado la recarga única de demostración en esta cuenta.",
  billingUnavailable:
    "Los pagos no están disponibles temporalmente.",
  signInToViewSaved: "Inicia sesión para ver tus recetas guardadas.",
  signInToSave: "Inicia sesión para guardar recetas.",
  signInToManageSaved: "Inicia sesión para gestionar tus recetas guardadas.",
  signInToRemoveSaved: "Inicia sesión para eliminar recetas guardadas.",
  recipeAlreadySaved: "Esta receta ya está en tu lista de guardadas.",
  savedRecipeCapReached: (max) =>
    `Puedes guardar hasta ${max} recetas. Elimina alguna anterior para guardar más.`,
  missingDeleteParam: "Indica el parámetro 'id' o 'recipeUrl'.",
  savedRecipeNotFound: "Receta guardada no encontrada.",
  rateLimitExceeded: (limit) =>
    `Has alcanzado el límite de búsquedas sin cuenta (${limit} búsquedas cada 24 horas). Inicia sesión para conseguir 5 créditos gratis o inténtalo más tarde.`,
  insufficientCredits:
    "Te has quedado sin créditos de búsqueda. Recarga con el Pack Chef para continuar.",
  upstreamUnavailable: (service) =>
    `El servicio externo (${service}) no está disponible temporalmente.`,
  invalidPayload: "Los datos de la petición no son válidos.",
  unexpectedError:
    "Se ha producido un error inesperado en el servidor. Vuelve a intentarlo.",
  packName: (isDemo, credits) =>
    isDemo
      ? `Pack Chef (Demo) (${credits} créditos)`
      : `Pack Chef (${credits} créditos)`,
  packDescription: (isDemo, credits) =>
    isDemo
      ? `${credits} búsquedas de recetas en vivo en FridgeMatch (recarga de prueba única por cuenta)`
      : `${credits} búsquedas de recetas en vivo en FridgeMatch (las repeticiones en caché siempre son gratis)`,
  authEmails: {
    verifySubject: "Verifica tu correo en FridgeMatch",
    verifyText: (url) =>
      `Verifica tu dirección de correo electrónico para activar tu cuenta de FridgeMatch:\n\n${url}\n\nEste enlace caduca en 1 hora. Si no has creado esta cuenta, puedes ignorar este mensaje.`,
    verifyHtml: (url) =>
      `<p>¡Te damos la bienvenida a <strong>FridgeMatch</strong>! Haz clic abajo para verificar tu correo electrónico:</p><p><a href="${url}">Verificar correo electrónico</a></p><p>Este enlace caduca en 1 hora. Si no has creado esta cuenta, puedes ignorar este mensaje.</p>`,
    magicSubject: "Inicia sesión en FridgeMatch",
    magicText: (url) =>
      `Inicia sesión en FridgeMatch mediante este enlace:\n\n${url}\n\nSi no lo has solicitado, puedes ignorar este correo.`,
    magicHtml: (url) =>
      `<p>Haz clic abajo para iniciar sesión en <strong>FridgeMatch</strong>:</p><p><a href="${url}">Iniciar sesión en FridgeMatch</a></p><p>Si no lo has solicitado, puedes ignorar este correo.</p>`,
  },
};

export function getApiMessages(locale: Locale): ApiMessages {
  return locale === "es" ? ES_API_MESSAGES : EN_API_MESSAGES;
}
