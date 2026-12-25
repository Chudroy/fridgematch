import { describe, expect, it } from "vitest";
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

describe("ingredient-match helpers", () => {
  it("sanitizes punctuation, strips numbered/bulleted markers, keeps accents and ñ, and truncates to 40 chars", () => {
    expect(sanitizeIngredientToken("  Aceite de oliva (virgen extra)!  ")).toBe(
      "aceite de oliva virgen extra"
    );
    expect(sanitizeIngredientToken("Champiñones & Piñón")).toBe(
      "champiñones piñón"
    );
    expect(sanitizeIngredientToken("12) Pollo")).toBe("pollo");
    expect(sanitizeIngredientToken("!!!")).toBe("");
    expect(sanitizeIngredientToken("a".repeat(60))).toHaveLength(40);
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
    expect(ingredientsMatch("arroces", "arroz")).toBe(true);
    expect(ingredientsMatch("judías verdes", "judía verde")).toBe(true);
    expect(ingredientsMatch("tomatoes", "tomato")).toBe(true);
    expect(ingredientsMatch("potatoes", "potato")).toBe(true);
    expect(ingredientsMatch("eggs", "egg")).toBe(true);
    expect(ingredientsMatch("cherries", "cherry")).toBe(true);
    expect(ingredientsMatch("peaches", "peach")).toBe(true);
    expect(ingredientsMatch("radishes", "radish")).toBe(true);
    expect(ingredientsMatch("noodles", "noodle")).toBe(true);
    expect(ingredientsMatch("sardines", "sardine")).toBe(true);
    expect(ingredientsMatch("hummus", "hummus")).toBe(true);
    expect(ingredientsMatch("pea", "peas")).toBe(true);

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
    expect(combineDraftAndPaste("tomates", "ajo", null, null)).toBe(
      "tomates,ajo"
    );
    expect(combineDraftAndPaste("tomates X patatas", "ajo", 8, 9)).toBe(
      "tomates ajo patatas"
    );
  });
});
