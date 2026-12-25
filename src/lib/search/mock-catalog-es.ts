import type { DietaryFilter } from "@/lib/types";
import type { WebSearchSnippet } from "@/lib/search/types";

const DIET_VEGAN: DietaryFilter = "Vegan";
const DIET_VEGETARIAN: DietaryFilter = "Vegetarian";
const DIET_GLUTEN_FREE: DietaryFilter = "Gluten-Free";
const DIET_DAIRY_FREE: DietaryFilter = "Dairy-Free";
const DIET_HIGH_PROTEIN: DietaryFilter = "High-Protein";
const DIET_LOW_FODMAP: DietaryFilter = "Low-FODMAP";
const DIET_KETO: DietaryFilter = "Keto";

const COOK_15_MIN = "15 min";
const COOK_20_MIN = "20 min";
const COOK_25_MIN = "25 min";
const COOK_30_MIN = "30 min";
const DIRECTO_AL_PALADAR = "directoalpaladar.com";
const RECETAS_DE_RECHUPETE = "recetasderechupete.com";
const BON_VIVEUR = "bonviveur.es";
const ING_OLIVE_OIL = "aceite de oliva";

export const MOCK_RECIPE_CATALOG_ES: WebSearchSnippet[] = [
  {
    title: "Salteado de garbanzos con espinacas y tomate al comino",
    url: "https://www.directoalpaladar.com/recetas-de-legumbres-y-verduras/garbanzos-salteados-espinacas-tomate",
    sourceDomain: DIRECTO_AL_PALADAR,
    snippet:
      "Un plato rápido en sartén con garbanzos cocidos, espinacas frescas, tomate triturado, ajo, comino y aceite de oliva virgen extra. 25 min. 4.9/5 (412 reseñas).",
    mockMeta: {
      ingredients: [
        "garbanzos",
        "espinacas",
        "tomates",
        "ajo",
        ING_OLIVE_OIL,
        "comino",
        "pimentón",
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
      cookTime: COOK_25_MIN,
    },
  },
  {
    title: "Garbanzos con espinacas y huevo escalfado a la cazuela",
    url: "https://www.recetasderechupete.com/garbanzos-con-espinacas-y-huevo/",
    sourceDomain: RECETAS_DE_RECHUPETE,
    snippet:
      "Salsa especiada de tomate y garbanzos con espinacas salteadas, huevos cuajados en la cazuela y queso feta desmigado. Lista en 30 min. 4.8/5 (289 reseñas).",
    mockMeta: {
      ingredients: [
        "garbanzos",
        "espinacas",
        "tomates",
        "huevos",
        "ajo",
        "queso feta",
        ING_OLIVE_OIL,
      ],
      dietaryTags: [DIET_VEGETARIAN, DIET_GLUTEN_FREE, DIET_HIGH_PROTEIN],
      rating: 4.8,
      reviewCount: 289,
      cookTime: COOK_30_MIN,
    },
  },
  {
    title: "Garbanzos crujientes al limón con ajo y espinacas",
    url: "https://www.bonviveur.es/recetas/garbanzos-crujientes-ajo-limon-espinacas",
    sourceDomain: BON_VIVEUR,
    snippet:
      "Garbanzos dorados en sartén con espinacas tiernas, zumo de limón recién exprimido, ajo laminado y aceite de oliva. 20 min. 4.7/5 (198 reseñas).",
    mockMeta: {
      ingredients: ["garbanzos", "espinacas", "ajo", "limón", ING_OLIVE_OIL],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
      ],
      rating: 4.7,
      reviewCount: 198,
      cookTime: COOK_20_MIN,
    },
  },
  {
    title: "Pasta rápida con tomate, espinacas y garbanzos tostados",
    url: "https://www.directoalpaladar.com/recetas-de-pasta/pasta-tomate-espinacas-garbanzos",
    sourceDomain: DIRECTO_AL_PALADAR,
    snippet:
      "Pasta de diario con salsa de tomate natural, espinacas frescas, garbanzos crujientes, ajo y un buen chorro de aceite de oliva. 15 min. 4.8/5 (530 reseñas).",
    mockMeta: {
      ingredients: [
        "pasta",
        "tomates",
        "espinacas",
        "garbanzos",
        "ajo",
        ING_OLIVE_OIL,
      ],
      dietaryTags: [DIET_VEGAN, DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 530,
      cookTime: COOK_15_MIN,
    },
  },
  {
    title: "Pechuga de pollo a la toscana con espinacas, tomate y parmesano",
    url: "https://www.bonviveur.es/recetas/pollo-a-la-toscana-con-espinacas",
    sourceDomain: BON_VIVEUR,
    snippet:
      "Pechugas de pollo doradas en salsa cremosa de nata, ajo y parmesano con espinacas y tomates cherry. 30 min. 4.9/5 (940 reseñas).",
    mockMeta: {
      ingredients: [
        "pollo",
        "espinacas",
        "tomates",
        "ajo",
        "nata",
        "parmesano",
      ],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_KETO, DIET_HIGH_PROTEIN],
      rating: 4.9,
      reviewCount: 940,
      cookTime: COOK_30_MIN,
    },
  },
  {
    title: "Pollo al horno en bandeja con patatas y brócoli al ajillo",
    url: "https://www.recetasderechupete.com/pollo-al-horno-con-patatas-y-brocoli/",
    sourceDomain: RECETAS_DE_RECHUPETE,
    snippet:
      "Contramuslos de pollo asados en una sola bandeja con patatas crujientes, ramilletes de brócoli, ajo y aceite de oliva virgen extra. 35 min. 4.8/5 (620 reseñas).",
    mockMeta: {
      ingredients: [
        "pollo",
        "patatas",
        "brócoli",
        "ajo",
        ING_OLIVE_OIL,
        "romero",
        "tomillo",
        "pimentón",
      ],
      dietaryTags: [DIET_GLUTEN_FREE, DIET_DAIRY_FREE, DIET_HIGH_PROTEIN],
      rating: 4.8,
      reviewCount: 620,
      cookTime: "35 min",
    },
  },
  {
    title: "Salmón a la plancha con mantequilla al limón y espinacas",
    url: "https://www.directoalpaladar.com/recetas-de-pescados-y-mariscos/salmon-mantequilla-limon-espinacas",
    sourceDomain: DIRECTO_AL_PALADAR,
    snippet:
      "Lomos de salmón con piel crujiente terminados con mantequilla tostada, ralladura de limón y espinacas salteadas al ajo. 18 min. 4.9/5 (640 reseñas).",
    mockMeta: {
      ingredients: ["salmón", "espinacas", "limón", "mantequilla", "ajo"],
      dietaryTags: [
        DIET_GLUTEN_FREE,
        DIET_KETO,
        DIET_HIGH_PROTEIN,
        DIET_LOW_FODMAP,
      ],
      rating: 4.9,
      reviewCount: 640,
      cookTime: "18 min",
    },
  },
  {
    title: "Tortilla jugosa de espinacas, tomate y queso",
    url: "https://www.recetasderechupete.com/tortilla-espinacas-tomate-queso/",
    sourceDomain: RECETAS_DE_RECHUPETE,
    snippet:
      "Tortilla esponjosa en sartén con huevos camperos, espinacas frescas, tomate picado y queso fundido. Ideal para una cena rápida. 20 min. 4.8/5 (315 reseñas).",
    mockMeta: {
      ingredients: ["huevos", "espinacas", "tomates", "queso", ING_OLIVE_OIL],
      dietaryTags: [
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_KETO,
        DIET_LOW_FODMAP,
        DIET_HIGH_PROTEIN,
      ],
      rating: 4.8,
      reviewCount: 315,
      cookTime: COOK_20_MIN,
    },
  },
  {
    title: "Revuelto de champiñones con ajo, huevos y parmesano",
    url: "https://www.bonviveur.es/recetas/revuelto-de-champinones-al-ajillo",
    sourceDomain: BON_VIVEUR,
    snippet:
      "Champiñones laminados salteados a fuego vivo con ajo, mantequilla, huevos batidos y lascas de parmesano. 15 min. 4.8/5 (410 reseñas).",
    mockMeta: {
      ingredients: ["champiñones", "huevos", "ajo", "mantequilla", "parmesano"],
      dietaryTags: [
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_KETO,
        DIET_HIGH_PROTEIN,
      ],
      rating: 4.8,
      reviewCount: 410,
      cookTime: COOK_15_MIN,
    },
  },
  {
    title: "Patatas guisadas con pimiento, tomate y aceite de oliva",
    url: "https://www.directoalpaladar.com/recetas-de-verduras/patatas-guisadas-tomate-pimiento",
    sourceDomain: DIRECTO_AL_PALADAR,
    snippet:
      "Guiso casero de patatas chascadas en salsa de tomate natural, pimiento verde, ajo, cebolla y laurel. 30 min. 4.7/5 (275 reseñas).",
    mockMeta: {
      ingredients: [
        "patatas",
        "tomates",
        "pimiento",
        "ajo",
        "cebolla",
        ING_OLIVE_OIL,
        "laurel",
        "pimentón",
      ],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
      ],
      rating: 4.7,
      reviewCount: 275,
      cookTime: COOK_30_MIN,
    },
  },
  {
    title: "Arroz salteado con huevo, zanahoria y cebolleta",
    url: "https://www.bonviveur.es/recetas/arroz-salteado-con-huevo-y-verduras",
    sourceDomain: BON_VIVEUR,
    snippet:
      "Arroz cocido salteado al wok con huevo revuelto, ajo, salsa de soja, zanahoria y cebolleta tierna. 15 min. 4.8/5 (520 reseñas).",
    mockMeta: {
      ingredients: [
        "arroz",
        "huevos",
        "ajo",
        "salsa de soja",
        "cebolleta",
        "zanahoria",
      ],
      dietaryTags: [DIET_VEGETARIAN, DIET_DAIRY_FREE],
      rating: 4.8,
      reviewCount: 520,
      cookTime: COOK_15_MIN,
    },
  },
  {
    title: "Curry cremoso de garbanzos con tomate, espinacas y leche de coco",
    url: "https://www.directoalpaladar.com/recetas-vegetarianas/curry-garbanzos-espinacas-coco",
    sourceDomain: DIRECTO_AL_PALADAR,
    snippet:
      "Curry aromático en una sola cazuela con garbanzos, tomate triturado, espinacas frescas, ajo, jengibre y leche de coco. 30 min. 4.9/5 (710 reseñas).",
    mockMeta: {
      ingredients: [
        "garbanzos",
        "tomates",
        "espinacas",
        "leche de coco",
        "ajo",
        "jengibre",
      ],
      dietaryTags: [
        DIET_VEGAN,
        DIET_VEGETARIAN,
        DIET_GLUTEN_FREE,
        DIET_DAIRY_FREE,
      ],
      rating: 4.9,
      reviewCount: 710,
      cookTime: COOK_30_MIN,
    },
  },
];

export function buildSpanishFallbackSnippets(
  primary: string[],
  dietaryFilters: DietaryFilter[]
): WebSearchSnippet[] {
  const titleIngredients = primary
    .map((i) => i.charAt(0).toUpperCase() + i.slice(1))
    .join(", ");
  const slug = primary.join("-").replace(/\s+/g, "-");

  return [
    {
      title: `Salteado rápido de ${titleIngredients} en 20 minutos`,
      url: `https://www.directoalpaladar.com/recetas/salteado-rapido-${slug}`,
      sourceDomain: DIRECTO_AL_PALADAR,
      snippet: `Un salteado sencillo para cualquier noche con ${primary.join(", ")}, aceite de oliva virgen extra, sal en escamas y pimienta negra. 20 min. 4.8/5.`,
      mockMeta: {
        ingredients: [...primary, ING_OLIVE_OIL, "sal"],
        dietaryTags: dietaryFilters,
        rating: 4.8,
        reviewCount: 184,
        cookTime: COOK_20_MIN,
      },
    },
    {
      title: `Bandeja al horno de ${titleIngredients} con hierbas`,
      url: `https://www.bonviveur.es/recetas/asado-al-horno-${slug}`,
      sourceDomain: BON_VIVEUR,
      snippet: `Asado al horno de ${primary.join(", ")} bien dorado con aceite de oliva, hierbas aromáticas y un toque de limón. 30 min. 4.7/5.`,
      mockMeta: {
        ingredients: [...primary, ING_OLIVE_OIL, "limón", "hierbas"],
        dietaryTags: dietaryFilters,
        rating: 4.7,
        reviewCount: 129,
        cookTime: COOK_30_MIN,
      },
    },
  ];
}
