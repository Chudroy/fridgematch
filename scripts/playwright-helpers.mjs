import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

export const DEFAULT_URL = "http://localhost:3000";

export const MOCK_SEARCH_RESPONSE = {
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

export function resolveChromiumExecutable() {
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

export async function ensureServerReachable(baseUrl) {
  try {
    const response = await fetch(baseUrl, {
      signal: AbortSignal.timeout(10_000),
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

export async function waitForDialog(page, state) {
  await page
    .locator('[role="dialog"]')
    .first()
    .waitFor({ state, timeout: 10_000 });
}
