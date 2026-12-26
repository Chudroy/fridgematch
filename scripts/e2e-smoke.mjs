#!/usr/bin/env node
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import {
  DEFAULT_URL,
  MOCK_SEARCH_RESPONSE,
  ensureServerReachable,
  resolveChromiumExecutable,
  waitForDialog,
} from "./playwright-helpers.mjs";

const INCLUDE_SPICES_KEY = "fridgematch:include-herbs-spices";

function parseBaseUrl(argv) {
  let baseUrl = process.env.E2E_URL ?? DEFAULT_URL;
  for (const arg of argv) {
    if (arg.startsWith("--url=")) {
      baseUrl = arg.slice("--url=".length);
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/e2e-smoke.mjs [--url=<url>]");
      process.exit(0);
    }
  }
  return baseUrl.replace(/\/+$/, "");
}

function createApiMockState(overrides = {}) {
  return {
    signedIn: false,
    searchMode: "ok",
    anonSearchesUsed: 0,
    savedRecipes: [],
    nextSavedId: 1,
    ...overrides,
  };
}

function buildMePayload(signedIn) {
  return {
    user: signedIn
      ? {
          id: "e2e-user",
          name: "Lucía Chef",
          email: "lucia@example.com",
          image: null,
          credits: 4,
        }
      : null,
    rateLimit: signedIn ? null : { limit: 3, remaining: 3, resetAt: null },
    mockMode: true,
    stripeTestMode: false,
    testTopUpClaimed: false,
    packCredits: 10,
    services: {
      database: "postgres",
      search: "mock",
      ai: "mock",
      stripe: "mock",
      oauthGithub: false,
      oauthGoogle: false,
    },
  };
}

async function handleSavedRecipesRoute(route, state) {
  const req = route.request();
  const method = req.method();
  if (!state.signedIn) {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({
        error: {
          code: "UNAUTHORIZED",
          message: "Inicia sesión para gestionar tus recetas guardadas.",
        },
      }),
    });
    return;
  }
  if (method === "GET") {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ recipes: state.savedRecipes }),
    });
    return;
  }
  if (method === "POST") {
    const body = req.postDataJSON();
    if (!body?.recipeUrl || !body?.title || !body?.sourceDomain) {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Missing required saved recipe fields.",
          },
        }),
      });
      return;
    }
    if (state.savedRecipes.some((item) => item.recipeUrl === body.recipeUrl)) {
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "CONFLICT",
            message: "Esta receta ya está en tu lista de guardadas.",
          },
        }),
      });
      return;
    }
    const recipe = {
      ...body,
      id: `saved-${state.nextSavedId}`,
      userId: "e2e-user",
      rating: body.rating ?? null,
      cookTime: body.cookTime ?? null,
      createdAt: new Date().toISOString(),
    };
    state.nextSavedId += 1;
    state.savedRecipes.unshift(recipe);
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ recipe }),
    });
    return;
  }
  if (method === "DELETE") {
    const parsed = new URL(req.url());
    const idParam = parsed.searchParams.get("id");
    const urlParam = parsed.searchParams.get("recipeUrl");
    const pathId =
      parsed.pathname !== "/api/recipes/saved"
        ? parsed.pathname.split("/").pop()
        : null;
    const targetId = idParam ?? pathId;
    const removed = state.savedRecipes.find((item) => {
      if (targetId) {
        return item.id === targetId;
      }
      if (urlParam) {
        return item.recipeUrl === urlParam;
      }
      return false;
    });
    if (!removed) {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "NOT_FOUND", message: "Saved recipe not found." },
        }),
      });
      return;
    }
    state.savedRecipes = state.savedRecipes.filter(
      (item) => item.id !== removed.id
    );
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ deleted: true, id: removed.id }),
    });
  }
}

async function installMockRoutes(context, state) {
  await context.route("**/api/search", async (route) => {
    if (state.searchMode === "rate_limit") {
      await route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message:
              "Has alcanzado el límite de búsquedas sin cuenta (3 búsquedas cada 24 horas).",
            resetAt: new Date(Date.now() + 3_600_000).toISOString(),
          },
        }),
      });
      return;
    }
    if (!state.signedIn) {
      state.anonSearchesUsed += 1;
    }
    const responseBody = {
      ...MOCK_SEARCH_RESPONSE,
      rateLimit: state.signedIn
        ? null
        : {
            limit: 3,
            remaining: Math.max(0, 3 - state.anonSearchesUsed),
            resetAt: new Date(Date.now() + 86_400_000).toISOString(),
          },
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(responseBody),
    });
  });

  await context.route("**/api/auth/sign-in/email", async (route) => {
    state.signedIn = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        token: "e2e-token",
        user: buildMePayload(true).user,
      }),
    });
  });

  await context.route("**/api/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(buildMePayload(state.signedIn)),
    });
  });

  await context.route("**/api/recipes/saved**", async (route) => {
    await handleSavedRecipesRoute(route, state);
  });
}

async function runIsolatedFlow(browser, baseUrl, mockOverrides, fn) {
  const state = createApiMockState(mockOverrides);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "es-ES",
    extraHTTPHeaders: { "Accept-Language": "es-ES,es;q=0.9" },
  });
  try {
    await installMockRoutes(context, state);
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.evaluate(() => window.localStorage.clear());
    await page.reload({ waitUntil: "networkidle" });
    await waitForDialog(page, "visible");
    await fn(page, state);
  } finally {
    await context.close();
  }
}

async function dismissIntroToEmptyPantry(page) {
  await page.getByRole("button", { name: /Usar mi propia nevera/i }).click();
  await waitForDialog(page, "hidden");
}

async function testPantryTagEditing(page) {
  await dismissIntroToEmptyPantry(page);

  const input = page.locator("#pantry-ingredient-input");
  await input.fill("tomates, ajo, aceite de oliva, patatas");
  await page
    .getByRole("button", { name: "Quitar tomates", exact: true })
    .waitFor({ state: "visible", timeout: 5_000 });
  await page
    .getByRole("button", { name: "Quitar patatas", exact: true })
    .waitFor({ state: "visible", timeout: 5_000 });

  await page.getByRole("button", { name: "Quitar ajo", exact: true }).click();
  assert.equal(
    await page.getByRole("button", { name: "Quitar ajo", exact: true }).count(),
    0,
    "Clicking remove button should delete the ajo chip"
  );

  await input.focus();
  await page.keyboard.press("Backspace");
  assert.equal(
    await page
      .getByRole("button", { name: "Quitar patatas", exact: true })
      .count(),
    0,
    "Pressing Backspace on empty draft should remove the last chip"
  );

  await page.getByRole("button", { name: /^\+ patatas$/i }).click();
  await page
    .getByRole("button", { name: /^✓ patatas$/i })
    .waitFor({ state: "visible", timeout: 5_000 });
  console.log("PASS 1/4: Pantry tag input, chip removal, and quick staple");
}

async function testHerbSpiceTogglePersistence(page) {
  await dismissIntroToEmptyPantry(page);
  await page.getByRole("button", { name: /^\+ patatas$/i }).click();
  await page.getByRole("button", { name: /^Buscar recetas$/i }).click();
  await page
    .getByText("Patatas guisadas con tomate y ajo")
    .waitFor({ state: "visible", timeout: 10_000 });

  const firstCard = page.locator("article").first();
  await firstCard
    .getByText("80% coincidencia · falta 1")
    .waitFor({ state: "visible", timeout: 5_000 });

  const spiceSwitch = page.getByRole("switch", {
    name: /Incluir hierbas y especias/i,
  });
  assert.equal(await spiceSwitch.getAttribute("aria-checked"), "false");

  await spiceSwitch.click();
  assert.equal(await spiceSwitch.getAttribute("aria-checked"), "true");
  await firstCard
    .getByText("57% coincidencia · faltan 3")
    .waitFor({ state: "visible", timeout: 5_000 });

  const stored = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    INCLUDE_SPICES_KEY
  );
  assert.equal(stored, "1", "Herb/spice toggle should persist to localStorage");

  await page.reload({ waitUntil: "networkidle" });
  const intro = page.locator('[role="dialog"]').first();
  if (await intro.isVisible()) {
    await page.keyboard.press("Escape");
    await waitForDialog(page, "hidden");
  }
  await page.getByRole("button", { name: /^\+ patatas$/i }).click();
  await page.getByRole("button", { name: /^Buscar recetas$/i }).click();
  await page
    .getByText("Patatas guisadas con tomate y ajo")
    .waitFor({ state: "visible", timeout: 10_000 });

  const reloadedSwitch = page.getByRole("switch", {
    name: /Incluir hierbas y especias/i,
  });
  assert.equal(
    await reloadedSwitch.getAttribute("aria-checked"),
    "true",
    "Herb/spice switch should restore from localStorage after reload"
  );
  console.log("PASS 2/4: Herb/spice toggle re-ranking and persistence");
}

async function testSaveAndUnsaveRecipe(page) {
  await dismissIntroToEmptyPantry(page);
  await page.getByRole("button", { name: /^\+ patatas$/i }).click();
  await page.getByRole("button", { name: /^Buscar recetas$/i }).click();
  await page
    .getByText("Patatas guisadas con tomate y ajo")
    .waitFor({ state: "visible", timeout: 10_000 });

  await page
    .getByRole("button", { name: /Iniciar sesión/i })
    .first()
    .click();
  await waitForDialog(page, "visible");
  const authDialog = page.locator('[role="dialog"]').first();
  await authDialog.getByRole("button", { name: /^Iniciar sesión$/i }).click();
  await authDialog.locator('input[type="email"]').fill("lucia@example.com");
  await authDialog.locator('input[type="password"]').fill("password123");
  await authDialog.locator('button[type="submit"]').click();
  await waitForDialog(page, "hidden");
  await page
    .getByRole("button", { name: /Lucía Chef/i })
    .waitFor({ state: "visible", timeout: 10_000 });

  const firstCard = page.locator("article").first();
  await firstCard.getByRole("button", { name: /Guardar receta/i }).click();
  await firstCard
    .getByRole("button", { name: /Quitar de recetas guardadas/i })
    .waitFor({ state: "visible", timeout: 5_000 });

  await page.getByRole("button", { name: /Lucía Chef/i }).click();
  await page.getByRole("button", { name: /Guardadas \(1\)/i }).click();
  await page
    .getByText("Recetas guardadas")
    .waitFor({ state: "visible", timeout: 5_000 });
  await page
    .getByText("Patatas guisadas con tomate y ajo")
    .waitFor({ state: "visible", timeout: 5_000 });

  await page
    .locator("article")
    .first()
    .getByRole("button", { name: /Quitar de recetas guardadas/i })
    .click();
  await page
    .getByText(/Aún no tienes recetas guardadas/i)
    .waitFor({ state: "visible", timeout: 5_000 });
  await page.getByRole("button", { name: /Volver a la búsqueda/i }).click();
  console.log("PASS 3/4: Save, view Saved Recipes, and remove recipe");
}

async function testRateLimitErrorBanner(page, state) {
  assert.equal(
    state.signedIn,
    false,
    "Rate-limit banner flow must run unauthenticated"
  );
  await dismissIntroToEmptyPantry(page);
  await page.getByRole("button", { name: /^\+ patatas$/i }).click();
  await page.getByRole("button", { name: /^Buscar recetas$/i }).click();
  const alert = page.locator('[role="alert"]').first();
  await alert.waitFor({ state: "visible", timeout: 10_000 });
  const text = (await alert.textContent()) ?? "";
  assert.match(text, /límite de búsquedas sin cuenta/i);
  await page
    .getByRole("button", { name: /Iniciar sesión \(\+5 gratis\)/i })
    .waitFor({ state: "visible", timeout: 5_000 });
  console.log("PASS 4/4: 429 rate-limit error banner and sign-in CTA");
}

async function main() {
  const baseUrl = parseBaseUrl(process.argv.slice(2));
  await ensureServerReachable(baseUrl);

  const executablePath = resolveChromiumExecutable();
  if (!executablePath) {
    console.error(
      "No Chromium binary found. Install one with: pnpm exec playwright-core install chromium"
    );
    process.exit(1);
  }

  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    await runIsolatedFlow(browser, baseUrl, {}, testPantryTagEditing);
    await runIsolatedFlow(browser, baseUrl, {}, testHerbSpiceTogglePersistence);
    await runIsolatedFlow(browser, baseUrl, {}, testSaveAndUnsaveRecipe);
    await runIsolatedFlow(
      browser,
      baseUrl,
      { signedIn: false, searchMode: "rate_limit" },
      testRateLimitErrorBanner
    );
    console.log("\nAll 4 isolated E2E smoke flows passed.");
  } finally {
    await browser.close();
  }
}

await main();
