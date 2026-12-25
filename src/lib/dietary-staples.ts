import type { DietaryFilter } from "@/lib/dietary";
import type { Locale } from "@/lib/i18n/locale";

const DIET_VEGAN: DietaryFilter = "Vegan";
const DIET_VEGETARIAN: DietaryFilter = "Vegetarian";
const DIET_GLUTEN_FREE: DietaryFilter = "Gluten-Free";
const DIET_DAIRY_FREE: DietaryFilter = "Dairy-Free";
const DIET_LOW_FODMAP: DietaryFilter = "Low-FODMAP";
const DIET_KETO: DietaryFilter = "Keto";
const DIET_HIGH_PROTEIN: DietaryFilter = "High-Protein";

interface StapleDefinition {
  readonly en: string;
  readonly es: string;
  readonly incompatibleWith: readonly DietaryFilter[];
  readonly boostedFor?: readonly DietaryFilter[];
}

const STAPLE_POOL: readonly StapleDefinition[] = [
  {
    en: "spinach",
    es: "espinacas",
    incompatibleWith: [],
    boostedFor: [DIET_VEGAN, DIET_VEGETARIAN, DIET_KETO, DIET_LOW_FODMAP],
  },
  {
    en: "chickpeas",
    es: "garbanzos",
    incompatibleWith: [DIET_KETO, DIET_LOW_FODMAP],
    boostedFor: [
      DIET_VEGAN,
      DIET_VEGETARIAN,
      DIET_HIGH_PROTEIN,
      DIET_GLUTEN_FREE,
    ],
  },
  {
    en: "tomatoes",
    es: "tomates",
    incompatibleWith: [],
    boostedFor: [DIET_VEGAN, DIET_VEGETARIAN, DIET_LOW_FODMAP],
  },
  {
    en: "garlic",
    es: "ajo",
    incompatibleWith: [DIET_LOW_FODMAP],
  },
  {
    en: "olive oil",
    es: "aceite de oliva",
    incompatibleWith: [],
    boostedFor: [DIET_KETO, DIET_LOW_FODMAP, DIET_DAIRY_FREE],
  },
  {
    en: "chicken",
    es: "pollo",
    incompatibleWith: [DIET_VEGAN, DIET_VEGETARIAN],
    boostedFor: [
      DIET_HIGH_PROTEIN,
      DIET_KETO,
      DIET_LOW_FODMAP,
      DIET_GLUTEN_FREE,
    ],
  },
  {
    en: "broccoli",
    es: "brócoli",
    incompatibleWith: [],
    boostedFor: [DIET_KETO, DIET_HIGH_PROTEIN],
  },
  {
    en: "potatoes",
    es: "patatas",
    incompatibleWith: [DIET_KETO],
    boostedFor: [DIET_GLUTEN_FREE, DIET_LOW_FODMAP],
  },
  {
    en: "eggs",
    es: "huevos",
    incompatibleWith: [DIET_VEGAN],
    boostedFor: [
      DIET_VEGETARIAN,
      DIET_HIGH_PROTEIN,
      DIET_KETO,
      DIET_LOW_FODMAP,
    ],
  },
  {
    en: "mushrooms",
    es: "champiñones",
    incompatibleWith: [DIET_LOW_FODMAP],
    boostedFor: [DIET_VEGAN, DIET_VEGETARIAN, DIET_KETO],
  },
  {
    en: "parmesan",
    es: "parmesano",
    incompatibleWith: [DIET_VEGAN, DIET_DAIRY_FREE],
    boostedFor: [DIET_VEGETARIAN, DIET_KETO, DIET_HIGH_PROTEIN],
  },
  {
    en: "butter",
    es: "mantequilla",
    incompatibleWith: [DIET_VEGAN, DIET_DAIRY_FREE],
    boostedFor: [DIET_KETO],
  },
  {
    en: "soy",
    es: "soja",
    incompatibleWith: [DIET_LOW_FODMAP],
    boostedFor: [
      DIET_VEGAN,
      DIET_VEGETARIAN,
      DIET_HIGH_PROTEIN,
      DIET_DAIRY_FREE,
    ],
  },
  {
    en: "tofu",
    es: "tofu",
    incompatibleWith: [],
    boostedFor: [
      DIET_VEGAN,
      DIET_VEGETARIAN,
      DIET_HIGH_PROTEIN,
      DIET_DAIRY_FREE,
      DIET_LOW_FODMAP,
    ],
  },
  {
    en: "lentils",
    es: "lentejas",
    incompatibleWith: [DIET_KETO, DIET_LOW_FODMAP],
    boostedFor: [
      DIET_VEGAN,
      DIET_VEGETARIAN,
      DIET_HIGH_PROTEIN,
      DIET_GLUTEN_FREE,
    ],
  },
  {
    en: "avocado",
    es: "aguacate",
    incompatibleWith: [DIET_LOW_FODMAP],
    boostedFor: [DIET_VEGAN, DIET_DAIRY_FREE, DIET_KETO],
  },
  {
    en: "courgette",
    es: "calabacín",
    incompatibleWith: [],
    boostedFor: [
      DIET_VEGAN,
      DIET_VEGETARIAN,
      DIET_KETO,
      DIET_LOW_FODMAP,
      DIET_DAIRY_FREE,
    ],
  },
  {
    en: "salmon",
    es: "salmón",
    incompatibleWith: [DIET_VEGAN, DIET_VEGETARIAN],
    boostedFor: [
      DIET_HIGH_PROTEIN,
      DIET_KETO,
      DIET_LOW_FODMAP,
      DIET_DAIRY_FREE,
    ],
  },
  {
    en: "tuna",
    es: "atún",
    incompatibleWith: [DIET_VEGAN, DIET_VEGETARIAN],
    boostedFor: [
      DIET_HIGH_PROTEIN,
      DIET_KETO,
      DIET_LOW_FODMAP,
      DIET_DAIRY_FREE,
    ],
  },
  {
    en: "rice",
    es: "arroz",
    incompatibleWith: [DIET_KETO],
    boostedFor: [DIET_GLUTEN_FREE, DIET_LOW_FODMAP, DIET_DAIRY_FREE],
  },
  {
    en: "carrots",
    es: "zanahoria",
    incompatibleWith: [DIET_KETO],
    boostedFor: [DIET_LOW_FODMAP, DIET_VEGAN, DIET_GLUTEN_FREE],
  },
  {
    en: "lemon",
    es: "limón",
    incompatibleWith: [],
    boostedFor: [DIET_LOW_FODMAP, DIET_DAIRY_FREE, DIET_KETO],
  },
  {
    en: "bell pepper",
    es: "pimiento",
    incompatibleWith: [],
    boostedFor: [DIET_VEGAN, DIET_VEGETARIAN, DIET_LOW_FODMAP, DIET_KETO],
  },
  {
    en: "coconut milk",
    es: "leche de coco",
    incompatibleWith: [],
    boostedFor: [DIET_DAIRY_FREE, DIET_VEGAN, DIET_KETO],
  },
  {
    en: "quinoa",
    es: "quinoa",
    incompatibleWith: [DIET_KETO],
    boostedFor: [
      DIET_GLUTEN_FREE,
      DIET_VEGAN,
      DIET_HIGH_PROTEIN,
      DIET_LOW_FODMAP,
    ],
  },
  {
    en: "edamame",
    es: "edamame",
    incompatibleWith: [],
    boostedFor: [DIET_VEGAN, DIET_HIGH_PROTEIN, DIET_KETO, DIET_LOW_FODMAP],
  },
  {
    en: "cucumber",
    es: "pepino",
    incompatibleWith: [],
    boostedFor: [DIET_LOW_FODMAP, DIET_KETO],
  },
];

function scoreStapleForFilters(
  staple: StapleDefinition,
  activeFilters: readonly DietaryFilter[]
): number {
  if (!staple.boostedFor || activeFilters.length === 0) {
    return 0;
  }
  let score = 0;
  for (const filter of activeFilters) {
    if (staple.boostedFor.includes(filter)) {
      score += 1;
    }
  }
  return score;
}

/**
 * Returns up to `limit` quick-add pantry staples compatible with every active
 * dietary filter, prioritizing ingredients tailored to the chosen diets.
 */
export function getQuickStaplesForFilters(
  dietaryFilters: readonly DietaryFilter[],
  locale: Locale,
  limit = 12
): string[] {
  const compatible = STAPLE_POOL.filter(
    (staple) =>
      !dietaryFilters.some((filter) => staple.incompatibleWith.includes(filter))
  );

  if (dietaryFilters.length === 0) {
    return compatible.slice(0, limit).map((s) => s[locale]);
  }

  return compatible
    .map((staple, index) => ({
      staple,
      index,
      score: scoreStapleForFilters(staple, dietaryFilters),
    }))
    .toSorted((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.index - b.index;
    })
    .slice(0, limit)
    .map((entry) => entry.staple[locale]);
}
