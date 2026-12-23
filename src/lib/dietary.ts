export const DIETARY_FILTERS = [
  "Vegan",
  "Vegetarian",
  "Gluten-Free",
  "Dairy-Free",
  "Low-FODMAP",
  "Keto",
  "High-Protein",
] as const;

export type DietaryFilter = (typeof DIETARY_FILTERS)[number];
