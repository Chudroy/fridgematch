import { describe, expect, it } from "vitest";
import { DIETARY_FILTERS } from "@/lib/dietary";
import { getQuickStaplesForFilters } from "@/lib/dietary-staples";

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

  it("returns unique items respecting custom limit even when all dietary filters are active", () => {
    const allFilters = getQuickStaplesForFilters(DIETARY_FILTERS, "en", 5);
    expect(allFilters).toHaveLength(5);
    expect(new Set(allFilters).size).toBe(5);
    for (const item of allFilters) {
      expect(item.trim().length).toBeGreaterThan(0);
    }
  });
});
