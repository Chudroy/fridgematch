import { describe, expect, it } from "vitest";
import { getQuickStaplesForFilters } from "@/lib/dietary-staples";
import {
  combineDraftAndPaste,
  hasIngredientDelimiter,
  ingredientsMatch,
  isIngredientInPantry,
  mergeIngredientTokens,
  parseIngredientList,
  sanitizeIngredientToken,
  toggleIngredientInPantry,
} from "@/lib/ingredient-match";
import { searchRequestSchema } from "@/lib/types";

describe("getQuickStaplesForFilters", () => {
  it("returns default Spanish and English staples when no filters are active", () => {
    const es = getQuickStaplesForFilters([], "es");
    const en = getQuickStaplesForFilters([], "en");

    expect(es).toHaveLength(12);
    expect(es).toContain("pollo");
    expect(es).toContain("patatas");
    expect(en).toContain("chicken");
    expect(en).toContain("potatoes");
  });

  it("replaces animal products with plant-based staples like soja & tofu for Vegan", () => {
    const esVegan = getQuickStaplesForFilters(["Vegan"], "es");
    expect(esVegan).toContain("soja");
    expect(esVegan).toContain("tofu");
    expect(esVegan).not.toContain("pollo");
    expect(esVegan).not.toContain("huevos");
    expect(esVegan).not.toContain("parmesano");
    expect(esVegan).not.toContain("mantequilla");

    const enVegan = getQuickStaplesForFilters(["Vegan"], "en");
    expect(enVegan).toContain("soy");
    expect(enVegan).toContain("tofu");
    expect(enVegan).not.toContain("chicken");
  });

  it("intersects multiple dietary filters strictly (e.g. Keto + Dairy-Free, Low-FODMAP)", () => {
    const ketoDairyFree = getQuickStaplesForFilters(
      ["Keto", "Dairy-Free"],
      "es"
    );
    expect(ketoDairyFree).not.toContain("patatas");
    expect(ketoDairyFree).not.toContain("garbanzos");
    expect(ketoDairyFree).not.toContain("parmesano");
    expect(ketoDairyFree).not.toContain("mantequilla");
    expect(ketoDairyFree).toContain("salmón");
    expect(ketoDairyFree).toContain("aguacate");

    const lowFodmap = getQuickStaplesForFilters(["Low-FODMAP"], "es");
    expect(lowFodmap).not.toContain("ajo");
    expect(lowFodmap).not.toContain("champiñones");
    expect(lowFodmap).not.toContain("garbanzos");
    expect(lowFodmap).toContain("tofu");
  });
});

describe("ingredient-match helpers", () => {
  it("sanitizes punctuation while keeping Spanish accents and ñ", () => {
    expect(sanitizeIngredientToken("  Aceite de oliva (virgen extra)!  ")).toBe(
      "aceite de oliva virgen extra"
    );
    expect(sanitizeIngredientToken("Champiñones & Piñón")).toBe(
      "champiñones piñón"
    );
    expect(sanitizeIngredientToken("!!!")).toBe("");
  });

  it("matches whole-word ingredient phrases with EN/ES singular/plural and accent folding without false collisions", () => {
    expect(
      ingredientsMatch("aceite de oliva", "aceite de oliva virgen extra")
    ).toBe(true);
    expect(ingredientsMatch("tomates cherry", "tomates")).toBe(true);
    expect(ingredientsMatch("tomates", "tomate")).toBe(true);
    expect(ingredientsMatch("tomates", "tomate triturado")).toBe(true);
    expect(ingredientsMatch("huevos", "huevo")).toBe(true);
    expect(ingredientsMatch("champiñones", "champiñón")).toBe(true);
    expect(ingredientsMatch("limones", "limón")).toBe(true);
    expect(ingredientsMatch("calabacines", "calabacín")).toBe(true);
    expect(ingredientsMatch("nueces", "nuez")).toBe(true);
    expect(ingredientsMatch("judías verdes", "judía verde")).toBe(true);
    expect(ingredientsMatch("tomatoes", "tomato")).toBe(true);
    expect(ingredientsMatch("potatoes", "potato")).toBe(true);
    expect(ingredientsMatch("eggs", "egg")).toBe(true);
    expect(ingredientsMatch("cherries", "cherry")).toBe(true);
    expect(ingredientsMatch("noodles", "noodle")).toBe(true);
    expect(ingredientsMatch("sardines", "sardine")).toBe(true);
    expect(ingredientsMatch("hummus", "hummus")).toBe(true);

    expect(ingredientsMatch("sal", "salmón")).toBe(false);
    expect(ingredientsMatch("sal", "salsa")).toBe(false);
    expect(ingredientsMatch("pimiento", "pimentón")).toBe(false);
    expect(ingredientsMatch("", "ajo")).toBe(false);

    expect(isIngredientInPantry("salmón", ["sal", "ajo"])).toBe(false);
    expect(isIngredientInPantry("tomates cherry", ["tomates", "ajo"])).toBe(
      true
    );
    expect(isIngredientInPantry("tomate", ["tomates", "espinacas"])).toBe(true);
    expect(isIngredientInPantry("ajo", [])).toBe(false);
  });

  it("adds, removes, and caps ingredients cleanly when toggling from recipe cards", () => {
    const added = toggleIngredientInPantry(
      ["patatas", "ajo"],
      "Aceite de oliva (extra)"
    );
    expect(added).toEqual(["patatas", "ajo", "aceite de oliva extra"]);

    const removed = toggleIngredientInPantry(added, "aceite de oliva");
    expect(removed).toEqual(["patatas", "ajo"]);

    const unchangedEmpty = toggleIngredientInPantry(["ajo"], "   ");
    expect(unchangedEmpty).toEqual(["ajo"]);

    const full = Array.from({ length: 15 }, (_, idx) => `ing${idx}`);
    expect(toggleIngredientInPantry(full, "cebolla", 15)).toHaveLength(15);
  });

  it("parses and merges pasted comma, semicolon, bullet, and newline lists into valid schema tokens", () => {
    expect(hasIngredientDelimiter("patatas, tomates")).toBe(true);
    expect(hasIngredientDelimiter("patatas; tomates")).toBe(true);
    expect(hasIngredientDelimiter("patatas\ntomates")).toBe(true);
    expect(hasIngredientDelimiter("patatas")).toBe(false);

    const commaWithPeriod = parseIngredientList(
      "Patatas, tomates, ajo, aceite de oliva."
    );
    expect(commaWithPeriod).toEqual([
      "patatas",
      "tomates",
      "ajo",
      "aceite de oliva",
    ]);
    expect(() =>
      searchRequestSchema.parse({ ingredients: commaWithPeriod, locale: "es" })
    ).not.toThrow();

    expect(
      parseIngredientList(
        "- espinacas\n- garbanzos\n• champiñones\n1. calabacín"
      )
    ).toEqual(["espinacas", "garbanzos", "champiñones", "calabacín"]);

    expect(
      mergeIngredientTokens(["patatas"], "Patatas., cebolla; ajo,  ")
    ).toEqual(["patatas", "cebolla", "ajo"]);

    expect(mergeIngredientTokens(["ajo"], ",,,")).toEqual(["ajo"]);

    const capped = mergeIngredientTokens(
      [],
      Array.from({ length: 20 }, (_, i) => `item ${i + 1}`).join(", ")
    );
    expect(capped).toHaveLength(15);

    expect(combineDraftAndPaste("tomates", "ajo, patatas", 7, 7)).toBe(
      "tomates,ajo, patatas"
    );
    expect(combineDraftAndPaste("aceite ", "de oliva, ajo", 7, 7)).toBe(
      "aceite de oliva, ajo"
    );
    expect(combineDraftAndPaste("tomatespatatas", "ajo, ", 7, 7)).toBe(
      "tomates,ajo, ,patatas"
    );
  });
});
