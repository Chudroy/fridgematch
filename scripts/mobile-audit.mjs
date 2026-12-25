#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const DEFAULT_URL = "http://localhost:3000";
const DEFAULT_OUT = "/tmp/mobile-audit";
const MIN_PRIMARY_HEIGHT = 44;
const MIN_COMPACT_SIZE = 44;
const MIN_MOBILE_INPUT_FONT = 16;

const VIEWPORTS = [
  { name: "360x800", width: 360, height: 800 },
  { name: "390x844", width: 390, height: 844 },
];

const MOCK_SEARCH_RESPONSE = {
  recipes: [
    {
      title: "Patatas guisadas con tomate y ajo",
      url: "https://example.com/patatas-tomate-ajo",
      sourceDomain: "directoalpaladar.com",
      matchedIngredients: ["patatas", "tomates", "ajo", "aceite de oliva"],
      missingIngredients: ["cebolla"],
      missingHerbsAndSpices: ["laurel", "pimentón"],
      cookTime: "35 min",
      rating: 4.8,
      reviewCount: 142,
    },
    {
      title: "Pisto manchego casero con patatas",
      url: "https://example.com/pisto-manchego",
      sourceDomain: "recetasgratis.net",
      matchedIngredients: ["tomates", "ajo", "aceite de oliva", "patatas"],
      missingIngredients: ["cebolla", "pimiento verde", "calabacín"],
      missingHerbsAndSpices: ["comino", "orégano"],
      cookTime: "45 min",
      rating: 4.6,
      reviewCount: 89,
    },
  ],
  cacheHit: false,
  creditDeducted: false,
  creditsRemaining: null,
  rateLimit: null,
  provider: "mock",
  aiProvider: "mock",
  cacheKey: "audit-mock",
  latencyMs: 12,
  normalizedIngredients: ["tomates", "ajo", "aceite de oliva", "patatas"],
  dietaryFilters: [],
};

function parseArgs(argv) {
  let baseUrl = process.env.AUDIT_URL ?? DEFAULT_URL;
  let outDir = process.env.AUDIT_OUT ?? DEFAULT_OUT;
  let failOnCompact = false;

  for (const arg of argv) {
    if (arg.startsWith("--url=")) {
      baseUrl = arg.slice("--url=".length);
    } else if (arg.startsWith("--out=")) {
      outDir = arg.slice("--out=".length);
    } else if (arg === "--fail-on-compact") {
      failOnCompact = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: node scripts/mobile-audit.mjs [--url=<url>] [--out=<dir>] [--fail-on-compact]"
      );
      process.exit(0);
    }
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    outDir: path.resolve(outDir),
    failOnCompact,
  };
}

function findCachedPlaywrightChrome() {
  const cacheDir = path.join(os.homedir(), ".cache", "ms-playwright");
  if (!fs.existsSync(cacheDir)) {
    return null;
  }

  const entries = fs
    .readdirSync(cacheDir, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && entry.name.startsWith("chromium-")
    )
    .map((entry) => entry.name)
    .sort()
    .reverse();

  for (const dir of entries) {
    const candidates = [
      path.join(cacheDir, dir, "chrome-linux64", "chrome"),
      path.join(cacheDir, dir, "chrome-linux", "chrome"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function resolveChromiumExecutable() {
  const envPath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) {
      return bundled;
    }
  } catch {
    // Fall through to cache and system binary discovery
  }

  const cached = findCachedPlaywrightChrome();
  if (cached) {
    return cached;
  }

  const systemPaths = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  for (const candidate of systemPaths) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function ensureServerReachable(baseUrl) {
  try {
    const response = await fetch(baseUrl, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok && response.status >= 500) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch {
    console.error(
      `Server not reachable at ${baseUrl}. Start it first with: pnpm dev`
    );
    process.exit(1);
  }
}

async function collectMetrics(page) {
  return page.evaluate(
    ({ minPrimaryHeight, minCompactSize, minMobileInputFont }) => {
      const viewportW = window.innerWidth;
      const scrollWidth = document.documentElement.scrollWidth;
      const overflowX = scrollWidth > viewportW;

      function isVisible(el) {
        const cs = getComputedStyle(el);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          Number(cs.opacity) === 0
        ) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }

      function isClippedByAncestor(el) {
        let parent = el.parentElement;
        while (
          parent &&
          parent !== document.body &&
          parent !== document.documentElement
        ) {
          const ovx = getComputedStyle(parent).overflowX;
          if (
            ovx === "hidden" ||
            ovx === "clip" ||
            ovx === "auto" ||
            ovx === "scroll"
          ) {
            return true;
          }
          parent = parent.parentElement;
        }
        return false;
      }

      function describe(el) {
        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id}` : "";
        const aria = el.getAttribute("aria-label");
        const text = (aria || el.textContent || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 42);
        return `${tag}${id}${text ? `("${text}")` : ""}`;
      }

      const overflowing = [];
      const truncated = [];
      const allElements = document.querySelectorAll("body *");

      for (const el of allElements) {
        if (!isVisible(el)) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        const cs = getComputedStyle(el);

        if (
          (rect.right > viewportW + 1 || rect.left < -1) &&
          !isClippedByAncestor(el) &&
          el.tagName !== "HTML" &&
          el.tagName !== "BODY"
        ) {
          overflowing.push({
            el: describe(el),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            viewportW,
          });
        }

        const isSrOnly =
          el.classList.contains("sr-only") ||
          (rect.width <= 1 && rect.height <= 1);
        const allowTruncate = el.getAttribute("data-allow-truncate") === "true";
        const isLeafText =
          el.children.length === 0 && (el.textContent || "").trim().length > 0;
        const clipsText =
          cs.overflowX === "hidden" ||
          cs.overflowX === "clip" ||
          cs.textOverflow === "ellipsis";

        if (
          !isSrOnly &&
          !allowTruncate &&
          isLeafText &&
          clipsText &&
          el.scrollWidth > el.clientWidth + 2
        ) {
          truncated.push({
            el: describe(el),
            scrollW: Math.round(el.scrollWidth),
            clientW: Math.round(el.clientWidth),
          });
        }
      }

      const smallInputs = [];
      for (const el of document.querySelectorAll("input, textarea, select")) {
        if (!isVisible(el)) {
          continue;
        }
        const fontSize = Number.parseFloat(getComputedStyle(el).fontSize);
        if (fontSize < minMobileInputFont) {
          smallInputs.push({
            el: describe(el),
            fontSize,
          });
        }
      }

      const primaryTargetViolations = [];
      const compactTargets = [];
      const primaryCtaRegex =
        /^(buscar recetas|actualizar recetas|find recipes|update recipes)$/i;

      const interactiveEls = document.querySelectorAll(
        'button, a[href], input, select, textarea, [role="tab"]'
      );

      for (const el of interactiveEls) {
        if (!isVisible(el)) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        const label = (el.getAttribute("aria-label") || el.textContent || "")
          .replace(/\s+/g, " ")
          .trim();

        const isDialogClose = el.getAttribute("data-slot") === "dialog-close";
        const isInsideDialog = Boolean(el.closest('[role="dialog"]'));
        const isTab = el.getAttribute("role") === "tab";
        const cs = getComputedStyle(el);
        const isInlineTextLink =
          (cs.display === "inline" || cs.display === "inline-block") &&
          cs.textDecorationLine.includes("underline");
        const isPrimaryButton =
          el.tagName === "BUTTON" &&
          (el.getAttribute("type") === "submit" ||
            isDialogClose ||
            (isInsideDialog && !isTab && !isInlineTextLink) ||
            primaryCtaRegex.test(label));

        if (isPrimaryButton) {
          if (h < minPrimaryHeight) {
            primaryTargetViolations.push({
              el: describe(el),
              width: w,
              height: h,
            });
          }
          continue;
        }

        if (w < minCompactSize || h < minCompactSize) {
          compactTargets.push({
            el: describe(el),
            width: w,
            height: h,
          });
        }
      }

      const dialog = document.querySelector('[role="dialog"]');
      const dialogInfo =
        dialog && isVisible(dialog)
          ? {
              clientH: Math.round(dialog.clientHeight),
              scrollH: Math.round(dialog.scrollHeight),
              needsScroll: dialog.scrollHeight > dialog.clientHeight + 2,
            }
          : null;

      return {
        viewportW,
        scrollWidth,
        overflowX,
        overflowing: overflowing.slice(0, 20),
        overflowingCount: overflowing.length,
        truncated: truncated.slice(0, 20),
        truncatedCount: truncated.length,
        smallInputs,
        primaryTargetViolations,
        compactTargetsCount: compactTargets.length,
        compactTargets: compactTargets.slice(0, 20),
        dialogInfo,
      };
    },
    {
      minPrimaryHeight: MIN_PRIMARY_HEIGHT,
      minCompactSize: MIN_COMPACT_SIZE,
      minMobileInputFont: MIN_MOBILE_INPUT_FONT,
    }
  );
}

async function waitForDialog(page, state) {
  await page
    .locator('[role="dialog"]')
    .first()
    .waitFor({ state, timeout: 10_000 });
}

async function captureState(
  page,
  outDir,
  viewportName,
  stateName,
  failOnCompact
) {
  const vpDir = path.join(outDir, viewportName);
  fs.mkdirSync(vpDir, { recursive: true });
  const screenshotPath = path.join(vpDir, `${stateName}.png`);
  await page.waitForTimeout(180);
  const metrics = await collectMetrics(page);
  await page.screenshot({ path: screenshotPath, fullPage: true });

  const hardFailures = [];
  if (metrics.overflowX) {
    hardFailures.push(
      `overflowX (${metrics.scrollWidth} > ${metrics.viewportW})`
    );
  }
  if (metrics.overflowingCount > 0) {
    hardFailures.push(`${metrics.overflowingCount} overflowing element(s)`);
  }
  if (metrics.truncatedCount > 0) {
    hardFailures.push(`${metrics.truncatedCount} truncated text node(s)`);
  }
  if (metrics.smallInputs.length > 0) {
    hardFailures.push(
      `${metrics.smallInputs.length} input(s) < ${MIN_MOBILE_INPUT_FONT}px`
    );
  }
  if (metrics.primaryTargetViolations.length > 0) {
    hardFailures.push(
      `${metrics.primaryTargetViolations.length} primary target(s) < ${MIN_PRIMARY_HEIGHT}px`
    );
  }
  if (failOnCompact && metrics.compactTargetsCount > 0) {
    hardFailures.push(
      `${metrics.compactTargetsCount} compact target(s) < ${MIN_COMPACT_SIZE}px`
    );
  }

  return {
    viewport: viewportName,
    state: stateName,
    screenshot: screenshotPath,
    status: hardFailures.length === 0 ? "PASS" : "FAIL",
    hardFailures,
    metrics,
  };
}

async function runViewportAudit(
  browser,
  baseUrl,
  outDir,
  viewport,
  failOnCompact
) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "es-ES",
    extraHTTPHeaders: { "Accept-Language": "es-ES,es;q=0.9" },
  });

  await context.route("**/api/search", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_SEARCH_RESPONSE),
    });
  });

  const page = await context.newPage();
  const stateResults = [];

  try {
    // 1. Intro modal in Spanish (first-time visitor)
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      window.localStorage.clear();
    });
    await page.reload({ waitUntil: "networkidle" });
    await waitForDialog(page, "visible");
    stateResults.push(
      await captureState(
        page,
        outDir,
        viewport.name,
        "01-intro-modal-es",
        failOnCompact
      )
    );

    // 2. Pantry home in Spanish + comma-separated entry (auto-commits on delimiter)
    await page.getByRole("button", { name: /Usar mi propia nevera/i }).click();
    await waitForDialog(page, "hidden");
    const pantryInput = page.locator("#pantry-ingredient-input");
    await pantryInput.fill("tomates, ajo, aceite de oliva, patatas");
    await page
      .getByRole("button", { name: "Quitar tomates", exact: true })
      .waitFor({
        state: "visible",
        timeout: 5_000,
      });
    stateResults.push(
      await captureState(
        page,
        outDir,
        viewport.name,
        "02-home-pantry-es",
        failOnCompact
      )
    );

    // 2b. Fridge photo AI prompt modal in Spanish
    await page.getByRole("button", { name: /Foto de tu nevera/i }).click();
    await waitForDialog(page, "visible");
    stateResults.push(
      await captureState(
        page,
        outDir,
        viewport.name,
        "02b-fridge-prompt-modal-es",
        failOnCompact
      )
    );
    await page.keyboard.press("Escape");
    await waitForDialog(page, "hidden");

    // 3. Auth modal in Spanish
    await page
      .getByRole("button", { name: /Cuenta gratis|Iniciar sesión/i })
      .first()
      .click();
    await waitForDialog(page, "visible");
    await page.getByRole("button", { name: /Continuar con Google/i }).waitFor({
      state: "visible",
      timeout: 5_000,
    });
    stateResults.push(
      await captureState(
        page,
        outDir,
        viewport.name,
        "03-auth-modal-es",
        failOnCompact
      )
    );

    // 4. Mocked search results + tapped missing ingredient chip + sticky update bar
    await page.keyboard.press("Escape");
    await waitForDialog(page, "hidden");
    await page.getByRole("button", { name: /^Buscar recetas$/i }).click();
    await page.getByText("Patatas guisadas con tomate y ajo").waitFor({
      state: "visible",
      timeout: 10_000,
    });
    await page
      .getByRole("button", { name: /comino/i })
      .first()
      .click();
    await page
      .getByRole("button", { name: /^Actualizar recetas$/i })
      .first()
      .waitFor({
        state: "visible",
        timeout: 5_000,
      });
    stateResults.push(
      await captureState(
        page,
        outDir,
        viewport.name,
        "04-results-and-sticky-es",
        failOnCompact
      )
    );

    // 5. Switch to English & replay intro modal via help button
    await page.getByRole("button", { name: /^en$/i }).click();
    await page
      .getByRole("button", { name: /Update recipes|Find recipes/i })
      .first()
      .waitFor({
        state: "visible",
        timeout: 10_000,
      });
    await page.getByRole("button", { name: /How FridgeMatch works/i }).click();
    await waitForDialog(page, "visible");
    stateResults.push(
      await captureState(
        page,
        outDir,
        viewport.name,
        "05-intro-modal-en",
        failOnCompact
      )
    );

    // 6. Signed-in collapsed header & account dropdown menu in Spanish
    await page.keyboard.press("Escape");
    await waitForDialog(page, "hidden");
    await page.getByRole("button", { name: /^es$/i }).click();
    await context.route("**/api/auth/sign-in/email", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: "audit-token",
          user: {
            id: "audit-user",
            name: "Nicolás Garitagoitia",
            email: "nico@example.com",
            image: null,
          },
        }),
      });
    });
    await context.route("**/api/me", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: {
            id: "audit-user",
            name: "Nicolás Garitagoitia",
            email: "nico@example.com",
            image: null,
            credits: 1,
          },
          rateLimit: null,
          mockMode: true,
          stripeTestMode: false,
          testTopUpClaimed: false,
          packCredits: 10,
          services: {
            database: "postgres",
            search: "mock",
            ai: "mock",
            stripe: "mock",
            oauthGithub: true,
            oauthGoogle: true,
          },
        }),
      });
    });
    await context.route("**/api/recipes/saved", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ recipes: [] }),
      });
    });
    await page
      .getByRole("button", { name: /Iniciar sesión/i })
      .first()
      .click();
    await waitForDialog(page, "visible");
    const authDialog = page.locator('[role="dialog"]').first();
    await authDialog.getByRole("button", { name: /^Iniciar sesión$/i }).click();
    await authDialog.locator('input[type="email"]').fill("cocinero@ejemplo.es");
    await authDialog.locator('input[type="password"]').fill("password123");
    await authDialog.locator('button[type="submit"]').click();
    await waitForDialog(page, "hidden");
    await page.getByRole("button", { name: /1 crédito/i }).waitFor({
      state: "visible",
      timeout: 10_000,
    });
    await page.getByRole("button", { name: /Nicolás Garitagoitia/i }).click();
    await page.getByRole("button", { name: /Cerrar sesión/i }).waitFor({
      state: "visible",
      timeout: 5_000,
    });
    stateResults.push(
      await captureState(
        page,
        outDir,
        viewport.name,
        "06-signed-in-account-menu-es",
        failOnCompact
      )
    );
  } finally {
    await context.close();
  }

  return stateResults;
}

function printSummaryTable(results) {
  const header = [
    "Viewport".padEnd(9),
    "State".padEnd(26),
    "Overflow".padEnd(9),
    "Elts".padEnd(5),
    "Trunc".padEnd(6),
    "In<16".padEnd(6),
    "Pri<44".padEnd(7),
    "Cmp<44".padEnd(7),
    "Status",
  ].join(" ");
  console.log(header);
  console.log("-".repeat(header.length));

  for (const row of results) {
    const m = row.metrics;
    console.log(
      [
        row.viewport.padEnd(9),
        row.state.padEnd(26),
        (m.overflowX ? `${m.scrollWidth}/${m.viewportW}` : "ok").padEnd(9),
        String(m.overflowingCount).padEnd(5),
        String(m.truncatedCount).padEnd(6),
        String(m.smallInputs.length).padEnd(6),
        String(m.primaryTargetViolations.length).padEnd(7),
        String(m.compactTargetsCount).padEnd(7),
        row.status,
      ].join(" ")
    );
  }
}

async function main() {
  const { baseUrl, outDir, failOnCompact } = parseArgs(process.argv.slice(2));
  await ensureServerReachable(baseUrl);

  const executablePath = resolveChromiumExecutable();
  if (!executablePath) {
    console.error(
      "No Chromium binary found. Install one with: pnpm exec playwright-core install chromium"
    );
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true });
  const results = [];

  try {
    for (const viewport of VIEWPORTS) {
      const vpResults = await runViewportAudit(
        browser,
        baseUrl,
        outDir,
        viewport,
        failOnCompact
      );
      results.push(...vpResults);
    }
  } finally {
    await browser.close();
  }

  const failedRows = results.filter((row) => row.status === "FAIL");
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    outDir,
    failOnCompact,
    summary: {
      totalStates: results.length,
      passed: results.length - failedRows.length,
      failed: failedRows.length,
    },
    results,
  };

  const reportPath = path.join(outDir, "report.json");
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log("");
  printSummaryTable(results);
  console.log(`\nReport: ${reportPath}`);
  console.log(`Screenshots: ${outDir}`);

  if (failedRows.length > 0) {
    console.error("\nFailed states:");
    for (const row of failedRows) {
      console.error(
        `- [${row.viewport}] ${row.state}: ${row.hardFailures.join(", ")}`
      );
      console.error(`  Screenshot: ${row.screenshot}`);
    }
    process.exit(1);
  }
}

await main();
