const DISALLOWED_INGREDIENT_CHARS = /[^\p{L}\p{N}\s,'-]/gu;
const INGREDIENT_DELIMITER_PATTERN = /[,;\r\n•·|]+/;
const LEADING_BULLET_PATTERN = /^[-*•·]+\s*/;
const LEADING_NUMBERED_LIST_PATTERN = /^\d{1,2}[.)]\s+/;

export const MAX_PANTRY_INGREDIENTS = 15;

export function hasIngredientDelimiter(raw: string): boolean {
  return INGREDIENT_DELIMITER_PATTERN.test(raw);
}

export function sanitizeIngredientToken(raw: string): string {
  const withoutListMarker = raw
    .trimStart()
    .replace(LEADING_BULLET_PATTERN, "")
    .replace(LEADING_NUMBERED_LIST_PATTERN, "");

  return withoutListMarker
    .replace(DISALLOWED_INGREDIENT_CHARS, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, 40)
    .trim();
}

export function parseIngredientList(raw: string): string[] {
  return raw
    .split(INGREDIENT_DELIMITER_PATTERN)
    .map(sanitizeIngredientToken)
    .filter((token) => token.length > 0);
}

export function mergeIngredientTokens(
  existing: readonly string[],
  raw: string,
  maxIngredients = MAX_PANTRY_INGREDIENTS
): string[] {
  const tokens = parseIngredientList(raw);
  if (tokens.length === 0) {
    return [...existing];
  }

  const seen = new Set(existing.map((i) => i.trim().toLowerCase()));
  const next = [...existing];
  let changed = false;

  for (const token of tokens) {
    if (next.length >= maxIngredients) {
      break;
    }
    if (!seen.has(token)) {
      seen.add(token);
      next.push(token);
      changed = true;
    }
  }

  return changed ? next : [...existing];
}

export function combineDraftAndPaste(
  draft: string,
  pasted: string,
  selectionStart: number | null,
  selectionEnd: number | null
): string {
  const start = selectionStart ?? draft.length;
  const end = selectionEnd ?? draft.length;
  const before = draft.slice(0, start);
  const after = draft.slice(end);

  const needsLeftComma =
    before.trim().length > 0 && !/[\s,;]$/.test(before);
  const needsRightComma =
    after.trim().length > 0 && !/^[\s,;]/.test(after);

  return [
    before,
    needsLeftComma ? "," : "",
    pasted,
    needsRightComma ? "," : "",
    after,
  ].join("");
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
