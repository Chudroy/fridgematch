const DISALLOWED_INGREDIENT_CHARS = /[^\p{L}\p{N}\s,'-]/gu;

export function sanitizeIngredientToken(raw: string): string {
  return raw
    .replace(DISALLOWED_INGREDIENT_CHARS, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, 40)
    .trim();
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (haystack === needle) {
    return true;
  }
  return (
    haystack.startsWith(`${needle} `) ||
    haystack.endsWith(` ${needle}`) ||
    haystack.includes(` ${needle} `)
  );
}

/**
 * Checks whether two ingredient labels refer to the same item using whole-word
 * phrase boundaries (so "aceite de oliva" matches "aceite de oliva virgen extra",
 * while "sal" never falsely matches "salmón").
 */
export function ingredientsMatch(a: string, b: string): boolean {
  const left = sanitizeIngredientToken(a);
  const right = sanitizeIngredientToken(b);
  if (!left || !right) {
    return false;
  }
  return containsWholePhrase(left, right) || containsWholePhrase(right, left);
}

export function isIngredientInPantry(
  item: string,
  pantry: readonly string[] | undefined
): boolean {
  if (!pantry || pantry.length === 0) {
    return false;
  }
  return pantry.some((existing) => ingredientsMatch(existing, item));
}

export function toggleIngredientInPantry(
  pantry: readonly string[],
  rawItem: string,
  maxIngredients = 15
): string[] {
  const cleaned = sanitizeIngredientToken(rawItem);
  if (!cleaned) {
    return [...pantry];
  }

  const remaining = pantry.filter((existing) => !ingredientsMatch(existing, cleaned));
  if (remaining.length !== pantry.length) {
    return remaining;
  }

  if (pantry.length >= maxIngredients) {
    return [...pantry];
  }
  return [...pantry, cleaned];
}
