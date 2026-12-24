import type { DietaryFilter, SearchProvider } from "@/lib/types";
import type { StructuredRecipeMeta } from "@/lib/search/recipe-jsonld";

export interface WebSearchSnippet {
  title: string;
  url: string;
  sourceDomain: string;
  snippet: string;
  // Verified Schema.org JSON-LD metadata parsed directly from the recipe page
  structuredMeta?: StructuredRecipeMeta;
  // Optional structured hints used by mock extractor when OPENAI_API_KEY is unset
  mockMeta?: {
    ingredients: string[];
    dietaryTags: DietaryFilter[];
    rating: number;
    reviewCount: number;
    cookTime: string;
  };
}

export interface WebSearchOutput {
  provider: SearchProvider;
  results: WebSearchSnippet[];
}
