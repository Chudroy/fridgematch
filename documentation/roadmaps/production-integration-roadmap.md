# FridgeMatch — Production Integration Roadmap

This roadmap tracks every integration and hardening task required to move FridgeMatch from local `MOCK_MODE=true` (Docker Compose PostgreSQL 19 + deterministic API mocks) to a live production deployment.

---

## Current Architecture & Mock vs. Live Matrix

FridgeMatch already implements the full backend request flow, Drizzle schema, Better Auth session layer, SHA-256 search cache, sliding-window rate limiter, and transactional Stripe fulfillment. What remains is connecting real external services and closing a few production code gaps noted below.

> **Incremental Integration Tip:** In `src/env.ts`, `serviceModes` enables each external service independently whenever its credentials are set—even while `MOCK_MODE=true`. You can wire up **Phase 1 (PostgreSQL) → Phase 2 (Search) → Phase 3 (AI) → Phase 4 (Auth/Email) → Phase 5 (Stripe)** one by one and test each in isolation before flipping `MOCK_MODE=false`.

| Subsystem                  | Mock Mode Behavior (`MOCK_MODE=true`)                                                               | Production Target                                                                                    | Key Files                                                                                                                        |
| :------------------------- | :-------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| **Database**               | Local Docker Compose PostgreSQL 19 (`pnpm db:up`); in-memory PGlite in Vitest                       | Managed PostgreSQL (Neon, Supabase, RDS, or self-hosted) via `pg.Pool`                               | `src/db/index.ts`, `src/db/schema.ts`, `docker-compose.yml`, `drizzle/`                                                          |
| **Web Search**             | 14-recipe static catalog + synthetic fallback (`MOCK_RECIPE_CATALOG`)                               | Live search API via Tavily, Serper, or Brave                                                         | `src/lib/search/web-search.ts`                                                                                                   |
| **AI Extraction / Agent**  | Deterministic string overlap matcher (`mockExtractRecipes`)                                         | Vercel AI SDK (`ai` + `@ai-sdk/openai`) structured extraction (and optional multi-step agent)        | `src/lib/search/extract-recipes.ts`                                                                                              |
| **Authentication & Email** | In-memory magic-link preview (`GET /api/auth/mock-magic-link`) + email/password (5 starter credits) | Better Auth with real secret, real SMTP/email provider for magic links, optional GitHub/Google OAuth | `src/lib/auth.ts`, `src/app/api/auth/[...all]/route.ts`, `src/components/auth-modal.tsx`                                         |
| **Billing & Credits**      | Instant mock fulfillment (`evt_mock_*`) writing to `stripe_events` & `users.credits`                | Stripe Checkout Sessions + signed raw-body webhook fulfillment (`checkout.session.completed`)        | `src/lib/stripe.ts`, `src/app/api/checkout/route.ts`, `src/app/api/webhooks/stripe/route.ts`, `src/components/upgrade-modal.tsx` |
| **Rate Limiting & Cache**  | Real Postgres SQL against Docker Postgres 19 with hardcoded fallback salt                           | Real Postgres + strong `RATE_LIMIT_SALT` + trusted proxy IP headers + periodic TTL pruning           | `src/lib/rate-limit.ts`, `src/lib/search/cache.ts`, `src/env.ts`                                                                 |

---

## Phase 1: PostgreSQL Database Setup

### Tasks

- [x] **Provision a PostgreSQL database** — Neon project `fridgematch` (`little-dew-21793880`, branch `production`) linked via `.neon` and `neon.ts`; local dev uses Docker Compose PostgreSQL 19 (`pnpm db:up`).
- [x] **Configure `DATABASE_URL`** — Neon production credentials pulled into gitignored `.env.neon` (pooled `DATABASE_URL` + direct `DATABASE_URL_UNPOOLED`); `.env.local` stays pointed at `localhost:5432` for local dev.
- [x] **Run Drizzle migrations** against the live Neon database (`drizzle.config.ts` now prefers `DATABASE_URL_UNPOOLED` when present) — all 8 tables created and verified.
- [x] **Verify connectivity** — verified live query against Neon returning all 8 public tables (`accounts`, `rate_limits`, `saved_recipes`, `search_cache`, `sessions`, `stripe_events`, `users`, `verifications`).

### Known Code Gaps & Considerations

- **Serverless connection pooling:** `src/db/index.ts` creates a standard `pg.Pool` with `max: 10`. If deploying to Vercel/serverless with Neon or Supabase, use the provider's pooled connection string (PgBouncer/transaction pooler) for runtime `DATABASE_URL` and a direct connection string for `pnpm db:migrate`.

---

## Phase 2: Live Web Search Provider (Retrieval Layer)

FridgeMatch prevents recipe hallucinations by fetching real web results first and restricting the AI extractor strictly to returned URLs.

### Tasks

- [x] **Choose a search provider** — configured `SEARCH_PROVIDER=tavily` with `TAVILY_API_KEY` in `.env.local` (`searchTavily` excludes `pinterest.com`, `youtube.com`, `tiktok.com`, and `instagram.com`).
- [x] **Verify live retrieval:** Verified live Tavily search against `POST /api/search` and `GET /api/health` (`services.search: "tavily"`).
- [x] **Set provider spend limits / alerts** — on Tavily free tier (1,000 credits/month, recurring; 7-day Postgres `search_cache` serves repeat queries at `$0`).

### Optional Improvements

- Add domain exclusions or recipe-focused query tuning for `serper` and `brave` (currently only `searchTavily` applies `exclude_domains`).
- Add retry/backoff or circuit-breaking around the 12-second `AbortSignal.timeout(12_000)` in `src/lib/search/web-search.ts`.

---

## Phase 3: AI Extraction Engine & Agent Integration

### Tasks (Minimum for Production Launch)

- [x] **Provision an OpenAI API key** — configured `OPENAI_API_KEY` and `OPENAI_MODEL=gpt-4o-mini` in `.env.local` ($5 prepaid with auto-recharge OFF).
- [x] **Test live extraction & hallucination guard:** Verified live Tavily + OpenAI extraction end-to-end (`provider: "tavily"`, `aiProvider: "openai"`, verbatim URL allowlist check, and confirmed credit refund on upstream failure).

### Code Modernization Completed

- [x] **Migrated off deprecated `generateObject`:** Updated `src/lib/search/extract-recipes.ts` to `generateText` with `Output.object({ schema: aiExtractedRecipesSchema })` using an OpenAI-strict-compatible schema (resolving OpenAI's rejection of Zod 4's `"format": "uri"`).

### Optional Agentic Enhancements (Next Iteration)

Right now the AI layer is a **single-shot structured extractor** over search snippets, not a multi-step autonomous agent. If you plan to evolve it into a recipe agent:

- [ ] **Multi-step search & page-fetch agent:** Use Vercel AI SDK tool calling (`generateText` with `tools` / `ToolLoopAgent`) so the agent can:
  1. Reformulate queries if the first search returns too few recipes matching strict dietary filters (e.g., `Low-FODMAP` + `Vegan`).
  2. Fetch candidate recipe URLs and parse Schema.org `application/ld+json` (`@type: "Recipe"`) for exact ingredient lists, ratings, and cook times instead of relying solely on 800-char search snippets.
  3. Suggest ingredient substitutions for missing items.
- [ ] **Streaming status feedback:** Stream intermediate agent steps (searching → reading recipes → ranking) to the frontend so users see real-time progress instead of static skeletons.
- [ ] **Token & cost observability:** Log `usage` (prompt/completion tokens) from the AI SDK response via `pino` in `src/lib/search/extract-recipes.ts`.

---

## Phase 4: Authentication, Transactional Email & OAuth

### Tasks

- [x] **Generate strong `BETTER_AUTH_SECRET` & `RATE_LIMIT_SALT`** — automated via `node scripts/generate-secrets.mjs` (writes 32-byte random values directly to `.env.local` without printing them).

- [ ] **Set public URLs** to match your deployed origin:
  - `BETTER_AUTH_URL=https://<your-domain>`
  - `NEXT_PUBLIC_APP_URL=https://<your-domain>`
- [x] **Wire up real Magic Link email delivery:** Integrated Resend REST API (`POST https://api.resend.com/emails`) in `src/lib/auth.ts` using `RESEND_API_KEY` and `EMAIL_FROM` (falls back to mock preview when `RESEND_API_KEY` is unset). Remember to verify a custom domain in Resend before sending to external users in production.
- [ ] **TODO BEFORE DEPLOYMENT — Configure OAuth providers (optional, remind before Vercel go-live):**
  - **GitHub:** Create an OAuth App with callback `https://<your-domain>/api/auth/callback/github`; set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.
  - **Google:** Create OAuth 2.0 credentials with callback `https://<your-domain>/api/auth/callback/google`; set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
  - The Auth modal (`src/components/auth-modal.tsx`) automatically renders GitHub/Google buttons once these env vars are populated.

---

## Phase 5: Stripe Billing & Webhooks

### Tasks

- [ ] **Configure Stripe Test Mode first** before switching to Live Mode:
  - `STRIPE_SECRET_KEY=sk_test_...`
  - `STRIPE_WEBHOOK_SECRET=whsec_...`
- [ ] **Test webhooks locally using the Stripe CLI:**

  ```bash
  stripe listen --forward-to localhost:3000/api/webhooks/stripe
  ```

  Copy the signing secret (`whsec_...`) printed by the CLI into `.env.local` as `STRIPE_WEBHOOK_SECRET`, then run a full checkout from the UI and verify:
  - `POST /api/webhooks/stripe` returns `200` with `creditsAdded: 50`.
  - `stripe_events` contains the event ID.
  - Replaying the event (`stripe events resend <evt_id>`) returns `alreadyProcessed: true` and does **not** double-credit the user.

- [ ] **Create the production webhook endpoint** in the Stripe Dashboard:
  - Endpoint URL: `https://<your-domain>/api/webhooks/stripe`
  - Events to listen for: `checkout.session.completed`
  - Copy the production webhook signing secret to your deployment's `STRIPE_WEBHOOK_SECRET`.
- [ ] **Fix Test-Mode UI copy before accepting real payments (CODE GAP):**
  - In `src/components/upgrade-modal.tsx`, the modal currently hardcodes the `"Stripe Test Mode"` badge and displays the `4242 4242 4242 4242` Reviewer Test Card box whenever `stripeMode === "stripe"`.
  - **Action:** Expose a boolean (e.g., `stripeTestMode: env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ?? false`) from `/api/me` and only render the test badge & test card box when actually using Stripe test keys.
- [ ] **Verify post-checkout credit refresh:** After Stripe redirects back to `/?checkout=success`, the webhook may arrive slightly before or after the redirect. Consider polling `/api/me` briefly (1–2 retries) on `?checkout=success` if credits haven't incremented yet.

---

## Phase 6: Security, Reliability & Deployment Readiness

### Tasks

- [ ] **Flip `MOCK_MODE=false`** in production. `src/env.ts` enforces that all required secrets (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RATE_LIMIT_SALT`, and the active search provider key) are present and valid at startup.
- [ ] **Generate a strong `RATE_LIMIT_SALT`** (`openssl rand -hex 32`) so stored IP hashes in `rate_limits` cannot be rainbow-table reversed.
- [ ] **Verify trusted reverse-proxy headers:** `src/lib/rate-limit.ts` reads `x-forwarded-for` / `x-real-ip`. Confirm your hosting platform (Vercel, Cloudflare, Fly.io, Nginx) overwrites or sanitizes these headers so attackers cannot bypass the 3/24h anonymous rate limit by spoofing `X-Forwarded-For`.
- [ ] **Add periodic database cleanup (cron):**
  - Expired `search_cache` rows (`expires_at < NOW()`) are ignored on read but never deleted.
  - Expired `rate_limits` rows are only pruned per-IP when that same IP searches again.
  - Expired `sessions` and `verifications` accumulate over time.
  - Schedule a daily cleanup job (Vercel Cron, GitHub Actions, or `pg_cron`) to delete expired rows.
- [ ] **Review `GET /api/health` exposure:** `src/app/api/health/route.ts` currently returns `mockMode` and the full `services` map (including which search/OAuth providers are enabled). Trim this payload in production if you only want to expose `{ status, checkedAt, database: { connected } }`.
- [ ] **Match runtime versions in CI & hosting:**
  - Node.js is pinned to **`26.15.0` LTS** in `.nvmrc` and `>=26.15.0 <27` in `package.json`.
  - Package manager is **`pnpm@11.24.0`** (`pnpm-lock.yaml` + `pnpm-workspace.yaml`).
  - Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm audit` in CI before every deploy.
- [ ] **Track `drizzle-kit` 1.0 stable release:** `pnpm-workspace.yaml` currently overrides `esbuild: ">=0.25.0"` to remediate `GHSA-67mh-4wv8-2f99` pulled in by `drizzle-kit@0.31.11` (`@esbuild-kit/esm-loader`). Once `drizzle-orm` + `drizzle-kit` 1.0 GA lands and drops `@esbuild-kit/*`, upgrade both and remove the override.

---

## Final Go-Live Verification Checklist

- [ ] `MOCK_MODE=false` in production environment; app starts without `src/env.ts` validation errors
- [ ] `GET /api/health` returns `200` with `database.driver: "postgres"`
- [ ] Anonymous user can run 3 searches and receives `429` with `Retry-After` on the 4th
- [ ] Repeat search with reordered/recased ingredients hits `search_cache` (`cacheHit: true`, `0` credits deducted)
- [ ] New user signup grants 5 credits; email/password, magic link email delivery, and configured OAuth flows all succeed
- [ ] Uncached live search invokes real search provider + OpenAI extraction and returns only verified URLs
- [ ] Bookmarking & removing recipes persists across reloads and enforces `(user_id, recipe_url)` uniqueness
- [ ] Stripe Checkout + signed webhook adds 50 credits once and ignores duplicate webhook deliveries
- [ ] `pnpm audit` reports 0 vulnerabilities
