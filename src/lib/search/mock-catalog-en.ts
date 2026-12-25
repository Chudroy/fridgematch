import type { DietaryFilter } from "@/lib/types";
import type { WebSearchSnippet } from "@/lib/search/types";

const DIET_VEGAN: DietaryFilter = "Vegan";
const DIET_VEGETARIAN: DietaryFilter = "Vegetarian";
const DIET_GLUTEN_FREE: DietaryFilter = "Gluten-Free";
const DIET_DAIRY_FREE: DietaryFilter = "Dairy-Free";
const DIET_HIGH_PROTEIN: DietaryFilter = "High-Protein";
const DIET_LOW_FODMAP: DietaryFilter = "Low-FODMAP";
const DIET_KETO: DietaryFilter = "Keto";

const COOK_15_MINS = "15 mins";
const COOK_20_MINS = "20 mins";
const COOK_25_MINS = "25 mins";
const COOK_30_MINS = "30 mins";
const SERIOUS_EATS_DOMAIN = "seriouseats.com";

// Curated real-world recipe catalog used in MOCK_MODE when no search API key is set.
export const MOCK_RECIPE_CATALOG_EN: WebSearchSnippet[] = [
  {
    title: "Warm Moroccan Chickpea, Spinach & Tomato Skillet",
    url: "https://minimalistbaker.com/moroccan-spiced-chickpea-spinach-skillet/",
    sourceDomain: "minimalistbaker.com",
    snippet:
      "A 25-minute one-pan stew simmered with chickpeas, baby spinach, diced tomatoes, garlic, cumin, and olive oil. Rated 4.9/5 across 412 reviews.",
    mockMeta: {
      ingredients: [
        "chickpeas",
        "spinach",
        "tomatoes",
        "garlic",
        "olive oil",
        "cumin",
        "paprika",
      ],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
        DIET_HIGH_PROTEIN,
      ],
      rating: 4.9,
      reviewCount: 412,
      cookTime: COOK_25_MINS,
    },
  },
  {
    title: "Mediterranean Chickpea & Spinach Shakshuka",
    url: "https://cookieandkate.com/chickpea-spinach-shakshuka-recipe/",
    sourceDomain: "cookieandkate.com",
    snippet:
      "Spiced tomato and chickpea sauce wilted with fresh spinach and topped with jammy poached eggs and crumbled feta. Ready in 30 minutes. 4.8 stars (289 reviews).",
    mockMeta: {
      ingredients: [
        "chickpeas",
        "spinach",
        "tomatoes",
        "eggs",
        "garlic",
        "feta",
        "olive oil",
      ],
      dietaryTags: [DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_HIGH_PROTEIN],
      rating: 4.8,
      reviewCount: 289,
      cookTime: COOK_30_MINS,
    },
  },
  {
    title: "Crispy Lemon Garlic Chickpeas with Wilted Spinach",
    url: "https://www.loveandlemons.com/crispy-garlic-chickpeas-spinach/",
    sourceDomain: "loveandlemons.com",
    snippet:
      "Pan-roasted chickpeas tossed with baby spinach, fresh lemon juice, garlic, and flaky salt. 20 minutes start to finish. 4.7/5 (198 reviews).",
    mockMeta: {
      ingredients: ["chickpeas", "spinach", "garlic", "lemon", "olive oil"],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
      ],
      rating: 4.7,
      reviewCount: 198,
      cookTime: COOK_20_MINS,
    },
  },
  {
    title: "15-Minute Tomato Spinach Pasta with Roasted Chickpeas",
    url: "https://www.budgetbytes.com/tomato-spinach-chickpea-pasta/",
    sourceDomain: "budgetbytes.com",
    snippet:
      "Weeknight pasta tossed in a silky blistered tomato sauce with baby spinach, crispy chickpeas, garlic, and olive oil. 4.8/5 (530 reviews).",
    mockMeta: {
      ingredients: [
        "pasta",
        "tomatoes",
        "spinach",
        "chickpeas",
        "garlic",
        "olive oil",
      ],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 530,
      cookTime: COOK_15_MINS,
    },
  },
  {
    title: "Creamy Tuscan Garlic Chicken with Spinach & Tomatoes",
    url: "https://www.recipetineats.com/creamy-tuscan-chicken-spinach-tomatoes/",
    sourceDomain: "recipetineats.com",
    snippet:
      "Golden pan-seared chicken breasts in a garlicky parmesan cream sauce with wilted spinach and cherry tomatoes. 30 minutes. 4.9/5 (1,240 reviews).",
    mockMeta: {
      ingredients: [
        "chicken",
        "spinach",
        "tomatoes",
        "garlic",
        "heavy cream",
        "parmesan",
      ],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_KETO, DIET_HIGH_PROTEIN],
      rating: 4.9,
      reviewCount: 1240,
      cookTime: COOK_30_MINS,
    },
  },
  {
    title: "Low-FODMAP Herb Chicken, Spinach & Rice Bowl",
    url: "https://www.monashfodmap.com/recipe/herb-chicken-spinach-rice-bowl/",
    sourceDomain: "monashfodmap.com",
    snippet:
      "Gentle, gut-friendly skillet with chicken breast, baby spinach, tomatoes, jasmine rice, lemon, and garlic-infused olive oil. 25 mins. 4.6/5 (142 reviews).",
    mockMeta: {
      ingredients: [
        "chicken",
        "spinach",
        "tomatoes",
        "rice",
        "lemon",
        "olive oil",
      ],
      dietaryTags: [
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
        DIET_LOW_FODMAP,
        DIET_HIGH_PROTEIN,
      ],
      rating: 4.6,
      reviewCount: 142,
      cookTime: COOK_25_MINS,
    },
  },
  {
    title: "Sizzling Lemon Butter Salmon with Garlic Spinach",
    url: "https://www.seriouseats.com/pan-seared-salmon-lemon-garlic-spinach",
    sourceDomain: SERIOUS_EATS_DOMAIN,
    snippet:
      "Crisp-skinned salmon fillets finished with browned butter, lemon zest, and quickly sautéed spinach. 18 mins. 4.9/5 (640 reviews).",
    mockMeta: {
      ingredients: ["salmon", "spinach", "lemon", "butter", "garlic"],
      dietaryTags: [
        DIET_GLUTEN_FREE,
        DIET_KETO,
        DIET_HIGH_PROTEIN,
        DIET_LOW_FODMAP,
      ],
      rating: 4.9,
      reviewCount: 640,
      cookTime: "18 mins",
    },
  },
  {
    title: "5-Ingredient Egg & Spinach Cheese Frittata",
    url: "https://smittenkitchen.com/2020/04/spinach-tomato-feta-frittata/",
    sourceDomain: "smittenkitchen.com",
    snippet:
      "Fluffy oven-finished frittata packed with eggs, baby spinach, sweet tomatoes, and tangy cheese. Great for breakfast or dinner. 22 mins. 4.8/5 (315 reviews).",
    mockMeta: {
      ingredients: ["eggs", "spinach", "tomatoes", "cheese", "olive oil"],
      dietaryTags: [
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_KETO,
        DIET_LOW_FODMAP,
        DIET_HIGH_PROTEIN,
      ],
      rating: 4.8,
      reviewCount: 315,
      cookTime: "22 mins",
    },
  },
  {
    title: "Spicy Garlic Fried Rice with Eggs & Scallions",
    url: "https://www.seriouseats.com/easy-vegetable-fried-rice-recipe",
    sourceDomain: SERIOUS_EATS_DOMAIN,
    snippet:
      "High-heat wok fried rice with leftover rice, scrambled eggs, garlic, soy sauce, and crisp greens. 15 mins. 4.8/5 (890 reviews).",
    mockMeta: {
      ingredients: [
        "rice",
        "eggs",
        "garlic",
        "soy sauce",
        "scallions",
        "carrots",
      ],
      dietaryTags: [DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 890,
      cookTime: COOK_15_MINS,
    },
  },
  {
    title: "Crispy Roasted Chickpea & Avocado Grain Bowl",
    url: "https://www.bonappetit.com/recipe/crispy-chickpea-avocado-tomato-bowl",
    sourceDomain: "bonappetit.com",
    snippet:
      "Spiced roasted chickpeas layered over greens, tomatoes, ripe avocado, and a bright lemon-tahini drizzle. 25 mins. 4.7/5 (224 reviews).",
    mockMeta: {
      ingredients: [
        "chickpeas",
        "avocado",
        "tomatoes",
        "spinach",
        "lemon",
        "tahini",
      ],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
      ],
      rating: 4.7,
      reviewCount: 224,
      cookTime: COOK_25_MINS,
    },
  },
  {
    title: "One-Pot Coconut Tomato Chickpea Curry",
    url: "https://rainbowplantlife.com/chickpea-spinach-coconut-curry/",
    sourceDomain: "rainbowplantlife.com",
    snippet:
      "Rich, aromatic curry with chickpeas, crushed tomatoes, baby spinach, garlic, ginger, and coconut milk. 30 mins. 4.9/5 (910 reviews).",
    mockMeta: {
      ingredients: [
        "chickpeas",
        "tomatoes",
        "spinach",
        "coconut milk",
        "garlic",
        "ginger",
      ],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
      ],
      rating: 4.9,
      reviewCount: 910,
      cookTime: COOK_30_MINS,
    },
  },
  {
    title: "Low-FODMAP Lemon Olive Oil Pasta with Tomatoes & Spinach",
    url: "https://funwithoutfodmaps.com/low-fodmap-tomato-spinach-pasta/",
    sourceDomain: "funwithoutfodmaps.com",
    snippet:
      "Gluten-free pasta tossed with cherry tomatoes, fresh spinach, olive oil, lemon zest, and basil — zero onion or garlic bulbs. 20 mins. 4.7/5 (112 reviews).",
    mockMeta: {
      ingredients: [
        "pasta",
        "tomatoes",
        "spinach",
        "olive oil",
        "lemon",
        "basil",
      ],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
        DIET_LOW_FODMAP,
      ],
      rating: 4.7,
      reviewCount: 112,
      cookTime: COOK_20_MINS,
    },
  },
  {
    title: "Black Bean, Corn & Tomato Skillet Tacos",
    url: "https://cookieandkate.com/quick-black-bean-tomato-tacos/",
    sourceDomain: "cookieandkate.com",
    snippet:
      "Fast weeknight tacos loaded with black beans, diced tomatoes, avocado, lime, and cilantro. 20 mins. 4.8/5 (340 reviews).",
    mockMeta: {
      ingredients: [
        "black beans",
        "tomatoes",
        "avocado",
        "lime",
        "tortillas",
        "onion",
        "cilantro",
        "cumin",
      ],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 340,
      cookTime: COOK_20_MINS,
    },
  },
  {
    title: "Garlic Herb Roasted Potatoes, Chicken & Broccoli Sheet Pan",
    url: "https://www.budgetbytes.com/sheet-pan-garlic-chicken-potatoes-broccoli/",
    sourceDomain: "budgetbytes.com",
    snippet:
      "One-pan roasted chicken thighs with crispy baby potatoes, broccoli florets, garlic, and olive oil. 35 mins. 4.8/5 (620 reviews).",
    mockMeta: {
      ingredients: [
        "chicken",
        "potatoes",
        "broccoli",
        "garlic",
        "olive oil",
        "rosemary",
        "thyme",
        "paprika",
      ],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_DAIRY_FREE, DIET_HIGH_PROTEIN],
      rating: 4.8,
      reviewCount: 620,
      cookTime: "35 mins",
    },
  },
];

export function buildEnglishFallbackSnippets(
  primary: string[],
  dietaryFilters: DietaryFilter[]
): WebSearchSnippet[] {
  const titleIngredients = primary
    .map((i) => i.charAt(0).toUpperCase() + i.slice(1))
    .join(", ");
  const slug = primary.join("-").replace(/\s+/g, "-");

  return [
    {
      title: `20-Minute Skillet with ${titleIngredients}`,
      url: `https://www.seriouseats.com/quick-skillet-${slug}`,
      sourceDomain: SERIOUS_EATS_DOMAIN,
      snippet: `A flexible weeknight sauté featuring ${primary.join(", ")} finished with olive oil, sea salt, and cracked black pepper. 20 mins. 4.8/5.`,
      mockMeta: {
        ingredients: [...primary, "olive oil", "salt"],
        dietaryTags: dietaryFilters,
        rating: 4.8,
        reviewCount: 184,
        cookTime: COOK_20_MINS,
      },
    },
    {
      title: `Sheet-Pan Roasted ${titleIngredients} Bowl`,
      url: `https://www.loveandlemons.com/roasted-${slug}-bowl`,
      sourceDomain: "loveandlemons.com",
      snippet: `Caramelized oven-roasted ${primary.join(", ")} served warm with herbs and a bright citrus drizzle. 30 mins. 4.7/5.`,
      mockMeta: {
        ingredients: [...primary, "olive oil", "lemon", "herbs"],
        dietaryTags: dietaryFilters,
        rating: 4.7,
        reviewCount: 129,
        cookTime: COOK_30_MINS,
      },
    },
  ];
}
