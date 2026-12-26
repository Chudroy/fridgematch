# FridgeMatch — Production Integration Roadmap

This roadmap tracks every integration and hardening task required to move FridgeMatch from local `MOCK_MODE=true` (Docker Compose PostgreSQL 19 + deterministic API mocks) to a live production deployment.

---

## Current Architecture & Mock vs. Live Matrix

FridgeMatch implements the full backend request flow, Drizzle schema, Better Auth session layer (with Resend email verification and per-IP rate limits), SHA-256 search cache, SSRF-hardened Schema.org JSON-LD enrichment, sliding-window IP rate limiter, daily live-search circuit breaker, and transactional Stripe fulfillment.

> **Incremental Integration Tip:** In `src/env.ts`, `serviceModes` enables each external service independently whenever its credentials are set—even while `MOCK_MODE=true`. You can wire up **Phase 1 (PostgreSQL) → Phase 2 (Search) → Phase 3 (AI) → Phase 4 (Auth/Email) → Phase 5 (Stripe)** one by one and test each in isolation before flipping `MOCK_MODE=false`.

| Subsystem                  | Mock Mode Behavior (`MOCK_MODE=true`)                                                                         | Production Target                                                                                                          | Key Files                                                                                                                                    |
| :------------------------- | :------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| **Database**               | Local Docker Compose PostgreSQL 19 (`pnpm db:up`); in-memory PGlite strictly in Vitest                        | Managed PostgreSQL (Neon, Supabase, RDS, or self-hosted) via `pg.Pool`                                                     | `src/db/index.ts`, `src/db/schema.ts`, `docker-compose.yml`, `drizzle/`                                                                      |
| **Web Search & JSON-LD**   | Curated static catalogs (`14` EN / `12` ES recipes) + synthetic fallback when overlap is 0                    | Live search API (Tavily, Serper, or Brave) + SSRF-safe Schema.org `Recipe` JSON-LD enrichment                              | `src/lib/search/web-search.ts`, `src/lib/search/recipe-jsonld.ts`, `src/lib/search/mock-catalog-en.ts`, `src/lib/search/mock-catalog-es.ts`  |
| **AI Extraction**          | Deterministic bilingual pantry matcher + 3-bucket herb/spice partitioning (`mockExtractRecipes`)              | Vercel AI SDK (`generateText` + `Output.object` + Zod) with `<untrusted_web_snippets>` isolation and verbatim URL allowlist | `src/lib/search/extract-recipes.ts`, `src/lib/ingredient-match.ts`, `src/lib/recipe-scoring.ts`                                              |
| **Authentication & Email** | In-memory auth link preview (`GET /api/auth/mock-magic-link`, disabled with `404` when `MOCK_MODE=false`)     | Better Auth + required email verification + Resend email delivery + optional GitHub/Google OAuth + per-IP auth limits      | `src/lib/auth.ts`, `src/app/api/auth/[...all]/route.ts`, `src/app/api/auth/mock-magic-link/route.ts`, `src/components/auth-modal.tsx`        |
| **Billing & Credits**      | Instant mock fulfillment (`evt_mock_*`, 10 credits one-time cap) via `fulfillCreditPack` (returns `503` when `MOCK_MODE=false`) | Stripe Checkout Sessions (`10` credits one-time in `sk_test_`; `50` credits in `sk_live_`) + signed raw-body webhooks      | `src/lib/stripe.ts`, `src/app/api/checkout/route.ts`, `src/app/api/webhooks/stripe/route.ts`, `src/components/upgrade-modal.tsx`             |
| **Rate Limiting & Cache**  | Real Postgres SQL against Docker Postgres 19 with fallback dev salt (`DAILY_LIVE_SEARCH_LIMIT` bypassed on mock) | Real Postgres + strong `RATE_LIMIT_SALT` + edge-trusted IP headers + daily live-search circuit breaker (`30/24h` default)  | `src/lib/rate-limit.ts`, `src/lib/search/cache.ts`, `src/env.ts`                                                                             |

---

## Phase 1: PostgreSQL Database Setup

### Tasks

- [x] **Provision a PostgreSQL database** — Neon project `fridgematch` (`little-dew-21793880`, branch `production`) linked via `.neon` and `neon.ts`; local dev uses Docker Compose PostgreSQL 19 (`pnpm db:up`).
- [x] **Configure `DATABASE_URL`** — Neon production credentials pulled into gitignored `.env.neon` (pooled `DATABASE_URL` + direct `DATABASE_URL_UNPOOLED`); `.env.local` stays pointed at `localhost:5432` for local dev.
- [x] **Run Drizzle migrations** against the live Neon database (`drizzle.config.ts` prefers `DATABASE_URL_UNPOOLED` when present) — all 8 tables created and verified (`drizzle/0000_tired_cassandra_nova.sql` + `drizzle/0001_drop_users_is_demo.sql`).
- [x] **Verify connectivity** — verified live query against Neon returning all 8 public tables (`accounts`, `rate_limits`, `saved_recipes`, `search_cache`, `sessions`, `stripe_events`, `users`, `verifications`).

### Considerations

- **Serverless connection pooling:** `src/db/index.ts` creates a `pg.Pool` with `max: 10`. On Vercel/serverless with Neon or Supabase, use the provider's pooled connection string (PgBouncer/transaction pooler) for runtime `DATABASE_URL` and a direct `DATABASE_URL_UNPOOLED` connection string for `pnpm db:migrate`.

---

## Phase 2: Live Web Search Provider & JSON-LD Enrichment (Retrieval Layer)

FridgeMatch prevents recipe hallucinations by fetching real web results first, enriching candidate pages with structured Schema.org metadata, and restricting the AI extractor strictly to retrieved URLs.

### Tasks

- [x] **Choose a search provider** — configured `SEARCH_PROVIDER=tavily` with `TAVILY_API_KEY` (`searchTavily` requests `include_raw_content: true`, targets the recipe `Ingredients` section via `extractRecipeExcerpt`, and excludes `pinterest.com`, `youtube.com`, `tiktok.com`, and `instagram.com`).
- [x] **Add SSRF-safe Schema.org JSON-LD recipe enrichment** — `src/lib/search/recipe-jsonld.ts` fetches up to 8 candidate URLs over HTTPS:443 with pre-resolved non-private DNS validation, max 1 validated redirect, 512 KB HTML cap, and 3-second timeout to recover full ingredient lists, ratings, review counts, and cook times.
- [x] **Verify live retrieval:** Verified live Tavily search against `POST /api/search` and `GET /api/health` (`services.search: "tavily"` in non-prod).
- [x] **Set provider spend limits / alerts** — on Tavily free tier (1,000 credits/month; 7-day Postgres `search_cache` serves repeat queries at `$0`) plus `DAILY_LIVE_SEARCH_LIMIT` (default `30/24h`) circuit breaker.

### Optional Improvements

- Add domain exclusions or recipe-focused query tuning for `serper` and `brave` (currently only `searchTavily` applies `exclude_domains`).
- Add retry/backoff around provider `AbortSignal.timeout` calls (`15_000` ms for Tavily, `12_000` ms for Serper/Brave in `src/lib/search/web-search.ts`).

---

## Phase 3: AI Extraction Engine

### Tasks (Completed for Production Launch)

- [x] **Provision an OpenAI API key** — configured `OPENAI_API_KEY` and `OPENAI_MODEL=gpt-4o-mini` ($5 prepaid with auto-recharge OFF).
- [x] **Migrated off deprecated `generateObject`:** Updated `src/lib/search/extract-recipes.ts` to `generateText` with `Output.object({ schema: aiExtractedRecipesSchema })` using an OpenAI-strict-compatible schema.
- [x] **3-bucket ingredient partitioning & prompt isolation:** Wrapped untrusted web text in `<untrusted_web_snippets>`, partitioned missing items into `missingIngredients` vs. `missingHerbsAndSpices`, verified matched items via `isIngredientInPantry`, and enforced verbatim `allowedUrls` + `isSafeHttpUrl` filtering.
- [x] **Test live extraction & credit refund guard:** Verified live Tavily + OpenAI extraction end-to-end and confirmed atomic credit deduction + refund on upstream failure without caching empty results.

### Optional Agentic Enhancements (Future Iteration)

Right now the AI layer is a **single-shot structured extractor** over JSON-LD-enriched search snippets rather than a multi-step autonomous agent. Future upgrades if needed:

- [ ] **Multi-step query reformulation & substitutions:** Use Vercel AI SDK tool calling (`generateText` with `tools` / `ToolLoopAgent`) to reformulate queries when strict dietary filter combinations (e.g., `Low-FODMAP` + `Vegan`) yield few matches, and optionally suggest ingredient substitutions.
- [ ] **Server-sent streaming progress:** Replace the client-side timed loading stages (`SearchLoadingState` in `src/components/search-results-column.tsx`) with streamed server progress events (searching → reading JSON-LD → extracting).
- [ ] **Token & cost observability:** Log `usage` (prompt/completion tokens) from the AI SDK response via `pino` in `src/lib/search/extract-recipes.ts`.

---

## Phase 4: Authentication, Transactional Email & OAuth

### Tasks

- [x] **Generate strong `BETTER_AUTH_SECRET` & `RATE_LIMIT_SALT`** — automated via `node scripts/generate-secrets.mjs` (writes 32-byte random values directly to `.env.local` without printing them).
- [x] **Wire up real email delivery & verification gate:** Integrated Resend REST API (`POST https://api.resend.com/emails`) in `src/lib/auth.ts` using `RESEND_API_KEY` and `EMAIL_FROM`, enabled `requireEmailVerification: true`, added Better Auth per-IP rate limits (`3 / 10m` on signup, magic link, and verification email; `10 / m` on email sign-in), and gated `GET /api/auth/mock-magic-link` to return `404` when `MOCK_MODE=false`.
- [ ] **Set public URLs per deployment** to match your deployed origin:
  - `BETTER_AUTH_URL=https://<your-domain>`
  - `NEXT_PUBLIC_APP_URL=https://<your-domain>`
- [ ] **Verify Resend sending domain & configure OAuth providers per deployment:**
  - Verify your custom sending domain in Resend for `EMAIL_FROM`.
  - **GitHub:** Create an OAuth App with callback `https://<your-domain>/api/auth/callback/github`; set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.
  - **Google:** Create OAuth 2.0 credentials with callback `https://<your-domain>/api/auth/callback/google`; set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
  - `src/components/auth-modal.tsx` automatically renders GitHub/Google buttons once these env vars are populated.

---

## Phase 5: Stripe Billing & Webhooks

### Code Hardening Completed

- [x] **Test-mode vs. live-mode catalog & UI separation:** `src/lib/stripe.ts` (`getActiveCreditPack`) grants `10` credits with a one-time per-account cap (`hasUserClaimedTestTopUp` + transactional `enforceSingleTestTopUp` under `SELECT ... FOR UPDATE`) in mock or `sk_test_` mode, and `50` credits with repeat purchases allowed in `sk_live_` mode. `src/lib/bootstrap.ts` exposes `stripeTestMode`, `testTopUpClaimed`, and `packCredits` so `src/components/upgrade-modal.tsx` only shows the test badge and `4242` test card when actually in mock or Stripe Test Mode.
- [x] **Fail-closed checkout & async-payment webhook safety:** `POST /api/checkout` returns `503 BILLING_UNAVAILABLE` if Stripe is unconfigured while `MOCK_MODE=false`. `POST /api/webhooks/stripe` verifies raw-body HMAC signatures, defers `checkout.session.completed` when `payment_status === "unpaid"`, handles `checkout.session.async_payment_succeeded`, derives credits strictly from server-side `getActiveCreditPack().credits`, and records `stripe_events` transactionally.
- [x] **Post-checkout credit refresh polling:** `scheduleCheckoutRefreshPolls` in `src/components/fridgematch-app.tsx` polls `/api/me` at `700ms`, `1800ms`, and `3500ms` after `/?checkout=success` (stopping early once credits update) so credits appear cleanly even if the webhook arrives slightly after redirect.

### Deployment & Verification Tasks

- [ ] **Configure Stripe keys per environment:**
  - Test/portfolio deployment: `STRIPE_SECRET_KEY=sk_test_...` and `STRIPE_WEBHOOK_SECRET=whsec_...` (`+10` credits, one-time per account).
  - Live production billing: `STRIPE_SECRET_KEY=sk_live_...` and `STRIPE_WEBHOOK_SECRET=whsec_...` (`+50` credits per purchase).
- [ ] **Test webhooks locally using Docker Stripe CLI (`pnpm stripe:listen`):**

  ```bash
  pnpm stripe:listen
  ```

  Copy the signing secret (`whsec_...`) printed by the CLI into `.env.local` as `STRIPE_WEBHOOK_SECRET`, then run a full checkout from the UI and verify:
  - `POST /api/webhooks/stripe` returns `200` with `creditsAdded: 10` (in `sk_test_` mode) or `50` (in `sk_live_` mode).
  - `stripe_events` contains the event ID.
  - Replaying the event (`stripe events resend <evt_id>`) returns `alreadyProcessed: true` and does **not** double-credit the user.

- [ ] **Create the production webhook endpoint** in the Stripe Dashboard:
  - Endpoint URL: `https://<your-domain>/api/webhooks/stripe`
  - Events to listen for: `checkout.session.completed` and `checkout.session.async_payment_succeeded`
  - Copy the endpoint signing secret into your hosting environment as `STRIPE_WEBHOOK_SECRET`.

---

## Phase 6: Security, Reliability & Deployment Readiness

### Completed in Codebase & CI

- [x] **Strong secret generation:** `node scripts/generate-secrets.mjs` populates 32-byte `BETTER_AUTH_SECRET` and `RATE_LIMIT_SALT` in `.env.local` (`0600` permissions).
- [x] **Edge-trusted proxy IP headers:** Both `src/lib/rate-limit.ts` and `src/lib/auth.ts` prioritize `x-vercel-forwarded-for` → `x-real-ip` → `x-forwarded-for`.
- [x] **Strict HTTP headers & preview site lock:** `next.config.ts` enforces strict production CSP (no `'unsafe-eval'`), HSTS preload, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `poweredByHeader: false`. `src/proxy.ts` provides optional timing-safe Basic Auth (`SITE_LOCK_PASSWORD`) bypassing `/api/webhooks/stripe` and `/api/health`.
- [x] **Trimmed production `GET /api/health`:** `src/app/api/health/route.ts` strips provider names, `mockMode`, and DB timing details when `NODE_ENV === "production"`, returning only `{ status, checkedAt, database: { connected } }`.
- [x] **CI quality & security gates (`.github/workflows/ci.yml`):** Pins Node `26.15.0` (`.nvmrc`) and `pnpm@11.24.0`, runs `pnpm check` (`lint`, `typecheck`, `deps:check`, `unused:check`, `format:check`, `test:coverage`, `build`), `pnpm audit --prod --audit-level=high`, `pnpm secrets:scan` (pinned Gitleaks `v8.30.1`), and conditional `pnpm audit:mobile` + `pnpm test:e2e` on UI/i18n changes.

### Operational Tasks (Per Deployment / Future Iteration)

- [ ] **Flip `MOCK_MODE=false`** in production. `src/env.ts` enforces that all required secrets (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RATE_LIMIT_SALT`, and the active search provider key) are present and valid at startup.
- [ ] **Add periodic database cleanup (cron):**
  - Expired `search_cache` rows (`expires_at < NOW()`) are ignored on read but not deleted in the background.
  - Expired `rate_limits` rows are pruned per-IP when that same IP searches again.
  - Expired `sessions` and `verifications` accumulate over time.
  - Schedule a periodic cleanup job (Vercel Cron, GitHub Actions, or `pg_cron`) to delete expired rows.
- [ ] **Track `drizzle-kit` 1.0 stable release:** `pnpm-workspace.yaml` currently overrides `esbuild: ">=0.25.0"` to remediate `GHSA-67mh-4wv8-2f99` pulled in by `drizzle-kit@0.31.11` (`@esbuild-kit/esm-loader`). Once `drizzle-orm` + `drizzle-kit` 1.0 GA lands and drops `@esbuild-kit/*`, upgrade both and remove the override.

---

## Final Go-Live Verification Checklist

- [ ] `MOCK_MODE=false` in production environment; app starts without `src/env.ts` validation errors
- [ ] `GET /api/health` returns `200` with `{ status: "ok", database: { connected: true } }` (no provider leakage in production)
- [ ] Anonymous user can run 3 searches and receives `429` with `Retry-After` on the 4th
- [ ] Repeat search with reordered/recased ingredients hits `search_cache` (`cacheHit: true`, `0` credits deducted)
- [ ] New user signup requires email verification, grants 5 credits, and email/password, magic link, and configured OAuth flows succeed
- [ ] Uncached live search invokes real search provider + JSON-LD enrichment + OpenAI extraction and returns only verified URLs
- [ ] Bookmarking & removing recipes persists across reloads, enforces `(user_id, recipe_url)` uniqueness (`409`), and caps at 200 per user
- [ ] Stripe Checkout + signed webhook adds `10` credits (one-time in `sk_test_` mode) or `50` credits (in `sk_live_` mode), defers `unpaid` async sessions, and ignores duplicate webhook deliveries
- [ ] `pnpm check && pnpm audit --prod --audit-level=high && pnpm secrets:scan` passes cleanly
