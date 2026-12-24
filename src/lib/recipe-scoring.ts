import type { RecipeResult } from "@/lib/types";

const HERB_AND_SPICE_PHRASES = new Set([
  // English phrases
  "garlic powder",
  "onion powder",
  "ginger powder",
  "ground ginger",
  "chili powder",
  "chilli powder",
  "chili flakes",
  "chilli flakes",
  "red pepper flakes",
  "crushed red pepper",
  "cayenne pepper",
  "curry powder",
  "curry leaves",
  "garam masala",
  "ras el hanout",
  "five spice",
  "chinese five spice",
  "italian seasoning",
  "herbes de provence",
  "taco seasoning",
  "cajun seasoning",
  "bay leaf",
  "bay leaves",
  "star anise",
  "fennel seeds",
  "coriander seeds",
  "cumin seeds",
  "mustard seeds",
  "caraway seeds",
  "celery seed",
  "celery seeds",
  "celery salt",
  "white pepper",
  "pink pepper",
  "black peppercorns",
  "peppercorns",
  "lemon pepper",
  "mixed herbs",
  "fresh herbs",
  "dried herbs",
  "flat-leaf parsley",
  "italian parsley",
  "whole cloves",
  "dried chili",
  "dried chilli",
  "chipotle powder",
  "ancho chili powder",
  // Spanish (es-ES) phrases
  "clavo de olor",
  "nuez moscada",
  "pimentón de la vera",
  "pimenton de la vera",
  "pimienta de cayena",
  "pimienta blanca",
  "pimienta en grano",
  "pimienta de jamaica",
  "copos de chile",
  "chile en polvo",
  "curry en polvo",
  "jengibre en polvo",
  "jengibre molido",
  "ajo en polvo",
  "cebolla en polvo",
  "hoja de laurel",
  "hojas de laurel",
  "semillas de hinojo",
  "semillas de cilantro",
  "semillas de comino",
  "semillas de mostaza",
  "anís estrellado",
  "anis estrellado",
  "hierbas provenzales",
  "hierbas aromáticas",
  "hierbas aromaticas",
  "hierbas frescas",
  "hierbas secas",
  "especias variadas",
  "sazonador italiano",
  "hierba limón",
  "hierba limon",
  "hojas de curry",
]);

const HERB_AND_SPICE_CANONICAL = new Set([
  // English herbs & spices
  "oregano",
  "thyme",
  "rosemary",
  "basil",
  "parsley",
  "cilantro",
  "coriander",
  "dill",
  "mint",
  "spearmint",
  "peppermint",
  "sage",
  "tarragon",
  "chives",
  "marjoram",
  "savory",
  "chervil",
  "lemongrass",
  "herbs",
  "paprika",
  "cumin",
  "turmeric",
  "cinnamon",
  "nutmeg",
  "cloves",
  "cardamom",
  "allspice",
  "cayenne",
  "saffron",
  "sumac",
  "za'atar",
  "zaatar",
  "caraway",
  "anise",
  "fenugreek",
  "mace",
  "asafoetida",
  "spices",
  "curry",
  // Spanish (es-ES) herbs & spices
  "orégano",
  "tomillo",
  "romero",
  "albahaca",
  "perejil",
  "eneldo",
  "menta",
  "hierbabuena",
  "salvia",
  "estragón",
  "estragon",
  "cebollino",
  "laurel",
  "mejorana",
  "ajedrea",
  "perifollo",
  "hierbas",
  "pimentón",
  "pimenton",
  "comino",
  "cúrcuma",
  "curcuma",
  "canela",
  "cardamomo",
  "cayena",
  "guindilla",
  "guindillas",
  "azafrán",
  "azafran",
  "zumaque",
  "alcaravea",
  "anís",
  "anis",
  "fenogreco",
  "clavo",
  "clavos",
  "especias",
]);

const CULINARY_MODIFIERS = new Set([
  "fresh",
  "dried",
  "ground",
  "smoked",
  "sweet",
  "hot",
  "chopped",
  "minced",
  "whole",
  "crushed",
  "flaked",
  "organic",
  "fresco",
  "fresca",
  "frescos",
  "frescas",
  "seco",
  "seca",
  "secos",
  "secas",
  "molido",
  "molida",
  "ahumado",
  "ahumada",
  "dulce",
  "picante",
  "picado",
  "picada",
  "entero",
  "entera",
  "triturado",
  "triturada",
]);

function normalizeLabel(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

function stripCulinaryModifiers(normalized: string): string {
  return normalized
    .split(" ")
    .filter((word) => word.length > 0 && !CULINARY_MODIFIERS.has(word))
    .join(" ");
}

/**
 * Classifies whether an ingredient label is strictly a culinary herb or spice
 * (English or es-ES). Intentionally excludes oils, vinegars, sauces, citrus,
 * broths, garlic cloves, onions, and fresh ginger root.
 */
export function isHerbOrSpice(raw: string): boolean {
  const normalized = normalizeLabel(raw);
  if (!normalized) {
    return false;
  }

  if (
    HERB_AND_SPICE_PHRASES.has(normalized) ||
    HERB_AND_SPICE_CANONICAL.has(normalized)
  ) {
    return true;
  }

  const stripped = stripCulinaryModifiers(normalized);
  if (!stripped || stripped === normalized) {
    return false;
  }

  return (
    HERB_AND_SPICE_PHRASES.has(stripped) ||
    HERB_AND_SPICE_CANONICAL.has(stripped)
  );
}

export function partitionMissingIngredients(items: readonly string[]): {
  missingIngredients: string[];
  missingHerbsAndSpices: string[];
} {
  const missingIngredients: string[] = [];
  const missingHerbsAndSpices: string[] = [];

  for (const item of items) {
    if (isHerbOrSpice(item)) {
      missingHerbsAndSpices.push(item);
    } else {
      missingIngredients.push(item);
    }
  }

  return { missingIngredients, missingHerbsAndSpices };
}

export interface RecipeMatchScore {
  matchedCount: number;
  countedMissingCount: number;
  herbsAndSpicesCount: number;
  matchPercent: number;
  matchRatio: number;
}

export function computeRecipeMatch(
  recipe: Pick<
    RecipeResult,
    "matchedIngredients" | "missingIngredients" | "missingHerbsAndSpices"
  >,
  includeHerbsAndSpices = false
): RecipeMatchScore {
  const matchedCount = recipe.matchedIngredients.length;
  const herbsAndSpicesCount = recipe.missingHerbsAndSpices?.length ?? 0;
  const countedMissingCount = includeHerbsAndSpices
    ? recipe.missingIngredients.length + herbsAndSpicesCount
    : recipe.missingIngredients.length;
  const total = matchedCount + countedMissingCount;
  const matchRatio = total > 0 ? matchedCount / total : 1;
  const matchPercent = total > 0 ? Math.round(matchRatio * 100) : 100;

  return {
    matchedCount,
    countedMissingCount,
    herbsAndSpicesCount,
    matchPercent,
    matchRatio,
  };
}

export function rankRecipes(
  recipes: readonly RecipeResult[],
  options?: { includeHerbsAndSpices?: boolean }
): RecipeResult[] {
  const includeHerbsAndSpices = options?.includeHerbsAndSpices ?? false;

  return [...recipes].sort((a, b) => {
    const scoreA = computeRecipeMatch(a, includeHerbsAndSpices);
    const scoreB = computeRecipeMatch(b, includeHerbsAndSpices);

    // Primary: fewest counted missing ingredients first
    if (scoreA.countedMissingCount !== scoreB.countedMissingCount) {
      return scoreA.countedMissingCount - scoreB.countedMissingCount;
    }

    // Secondary: highest match ratio
    if (Math.abs(scoreB.matchRatio - scoreA.matchRatio) > 0.001) {
      return scoreB.matchRatio - scoreA.matchRatio;
    }

    // Tertiary (tie-breaker): when herbs & spices are excluded, prefer fewer missing spices
    if (
      !includeHerbsAndSpices &&
      scoreA.herbsAndSpicesCount !== scoreB.herbsAndSpicesCount
    ) {
      return scoreA.herbsAndSpicesCount - scoreB.herbsAndSpicesCount;
    }

    // Quaternary: highest rating
    return (b.rating ?? 0) - (a.rating ?? 0);
  });
}
