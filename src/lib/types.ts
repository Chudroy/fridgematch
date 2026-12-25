import { z } from "zod";
import { DIETARY_FILTERS, type DietaryFilter } from "@/lib/dietary";
import { SUPPORTED_LOCALES } from "@/lib/i18n/locale";

export { DIETARY_FILTERS, type DietaryFilter };

export type SearchProvider = "tavily" | "serper" | "brave" | "mock";

const dietaryFilterSchema = z.enum(DIETARY_FILTERS);

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const httpUrlSchema = z
  .string()
  .url("Valid recipe URL is required.")
  .refine(isSafeHttpUrl, "Recipe URL must use http or https.");

const recipeResultSchema = z.object({
  title: z.string().min(1).max(200),
  url: httpUrlSchema,
  sourceDomain: z.string().min(1).max(120),
  rating: z.number().min(0).max(5).nullable(),
  reviewCount: z.number().int().nonnegative().nullable().optional(),
  cookTime: z.string().max(60).nullable(),
  matchedIngredients: z.array(z.string().min(1).max(80)).min(1),
  missingIngredients: z.array(z.string().min(1).max(80)),
  missingHerbsAndSpices: z.array(z.string().min(1).max(80)).optional(),
  summary: z.string().max(320).optional(),
});

export type RecipeResult = z.infer<typeof recipeResultSchema>;

export const extractedRecipesSchema = z.object({
  recipes: z.array(recipeResultSchema).max(10),
});

export const searchRequestSchema = z.object({
  ingredients: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Ingredient cannot be empty.")
        .max(40, "Each ingredient must be 40 characters or fewer.")
        .regex(
          /^[\p{L}\p{N}\s,'-]+$/u,
          "Ingredients may only contain letters, numbers, spaces, commas, apostrophes, and hyphens."
        )
    )
    .min(1, "Enter at least 1 ingredient from your fridge.")
    .max(15, "You can search with up to 15 ingredients at a time."),
  dietaryFilters: z.array(dietaryFilterSchema).max(5).default([]),
  locale: z.enum(SUPPORTED_LOCALES).optional(),
});

export interface SearchResponse {
  cacheKey: string;
  cacheHit: boolean;
  latencyMs: number;
  normalizedIngredients: string[];
  dietaryFilters: DietaryFilter[];
  recipes: RecipeResult[];
  provider: string;
  aiProvider: string;
  creditsRemaining: number | null;
  creditDeducted: boolean;
  rateLimit: {
    limit: number;
    remaining: number;
    resetAt: string | null;
  } | null;
}

export const saveRecipeSchema = z.object({
  recipeUrl: httpUrlSchema,
  title: z.string().trim().min(1).max(200),
  sourceDomain: z.string().trim().min(1).max(120),
  rating: z.number().min(0).max(5).nullable().optional(),
  cookTime: z.string().max(60).nullable().optional(),
  matchedIngredients: z.array(z.string().max(80)).max(30).default([]),
  missingIngredients: z.array(z.string().max(80)).max(30).default([]),
});

export interface SavedRecipeRecord {
  id: string;
  userId: string;
  recipeUrl: string;
  title: string;
  sourceDomain: string;
  rating: number | null;
  cookTime: string | null;
  matchedIngredients: string[];
  missingIngredients: string[];
  createdAt: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  credits: number;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: string | null;
}

export interface AppServices {
  database: "postgres" | "pglite-test";
  search: SearchProvider;
  ai: "openai" | "mock";
  stripe: "stripe" | "mock";
  oauthGithub: boolean;
  oauthGoogle: boolean;
}

export interface MeResponse {
  user: SessionUser | null;
  rateLimit: RateLimitInfo | null;
  mockMode: boolean;
  stripeTestMode: boolean;
  testTopUpClaimed: boolean;
  packCredits: number;
  services: AppServices;
}

export interface InitialAppData extends MeResponse {
  savedRecipes: SavedRecipeRecord[];
}
