# FridgeMatch — Reverse Recipe Search Engine

FridgeMatch answers **"what can I cook with what is already in my fridge?"** in English and Iberian Spanish (`en` and `es-ES`) by pairing live web search and SSRF-safe Schema.org JSON-LD enrichment with schema-validated AI extraction, deterministic PostgreSQL caching, hashed-IP sliding-window rate limiting, Better Auth, and idempotent Stripe billing.

## Architecture Highlights

- **Retrieval-Grounded Extraction & 3-Bucket Scoring:** Live web search (Tavily, Serper, or Brave) + SSRF-hardened Schema.org `Recipe` JSON-LD page enrichment (`src/lib/search/recipe-jsonld.ts`) supply real recipe URLs and complete ingredient lists. Vercel AI SDK (`generateText` + `Output.object` + Zod) wraps scraped text in `<untrusted_web_snippets>` tags and partitions ingredients into `matchedIngredients`, `missingIngredients`, and `missingHerbsAndSpices` (herbs and spices stay excluded from default match counts and are toggleable in the UI), guarded by a post-extraction verbatim `allowedUrls` + `isSafeHttpUrl` filter and deterministic TypeScript ranking.
- **Deterministic 7-Day Cache:** Ingredients are lowercased, trimmed, deduplicated, sorted alphabetically, and combined with dietary filters, target locale, and a schema version (`v: 6`) to compute a SHA-256 key stored in Postgres `search_cache`. Empty result sets are never cached. Cache hits return in `<50ms` at `$0` API cost and `0` credits.
- **Abuse & Spend Protection:** Unicode-safe Zod payload validation + 24-hour sliding-window rate limiting (3 anonymous searches / 24h) via edge-trusted hashed IPs in Postgres `rate_limits` (`429` with `resetAt` and `Retry-After`) + a global daily live-search circuit breaker (`DAILY_LIVE_SEARCH_LIMIT`, default `30/24h`) + Better Auth email verification and per-IP auth throttling.
- **Billing Integrity:** Stripe Checkout (`POST /api/checkout`) + raw-body HMAC signature verification (`POST /api/webhooks/stripe`) handling `checkout.session.completed` (deferring `payment_status === "unpaid"`) and `checkout.session.async_payment_succeeded` + PostgreSQL transaction with `stripe_events` idempotency guard and atomic `users.credits` increment (`10` credits one-time demo cap in mock/test mode; `50` credits in live mode).
- **Frictionless Onboarding:** Anonymous visitors get **3 free searches / 24h**, 1-click sample ingredient presets, smart comma/bullet/line-break paste splitting, and a copyable fridge-photo AI prompt modal. Creating a verified account grants **5 free credits**, dietary filters, and saved recipe bookmarks (up to 200 per user) via Better Auth sessions.

## Local Quickstart (Zero External Keys Required)

Requires Node `26.15.0` LTS (pinned in `.nvmrc`), `pnpm`, and Docker.

Set `MOCK_MODE=true` and `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fridgematch` in `.env.local` (run `node scripts/generate-secrets.mjs` to generate local `BETTER_AUTH_SECRET` and `RATE_LIMIT_SALT` values):

- Local PostgreSQL 19 runs in Docker Compose (`docker-compose.yml`), so you can inspect tables anytime with DBeaver (`localhost:5432`, db `fridgematch`, user/pass `postgres`) or `pnpm db:studio`.
- External APIs (web search, AI extraction, Resend auth emails, and Stripe webhook fulfillment) use deterministic local mocks until you add real API keys.

```bash
pnpm install
pnpm db:up
pnpm db:migrate
pnpm dev
```

Visit [http://localhost:3000](http://localhost:3000), try one of the sample ingredient presets (3 free anonymous searches), or sign up for 5 starter credits, dietary filters, and saved recipes.

## Switching to Live Production Services

See [documentation/roadmaps/production-integration-roadmap.md](documentation/roadmaps/production-integration-roadmap.md) for the full step-by-step integration checklist. Summary:

1. Copy `.env.example` to `.env.local` (or configure in Vercel) and set `MOCK_MODE=false`.
2. Fill in:
   - `DATABASE_URL` (pooled Neon or Supabase PostgreSQL; optional `DATABASE_URL_UNPOOLED` for migrations)
   - `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL` (`https://<your-domain>`)
   - `BETTER_AUTH_SECRET` (≥32 chars) and `RATE_LIMIT_SALT` (automated locally via `node scripts/generate-secrets.mjs`)
   - `RESEND_API_KEY` and `EMAIL_FROM` (required for email verification and magic links when `MOCK_MODE=false`)
   - `OPENAI_API_KEY` (and optional `OPENAI_MODEL`, default `gpt-4o-mini`)
   - `SEARCH_PROVIDER` (`tavily` | `serper` | `brave`) + corresponding API key (`TAVILY_API_KEY`, `SERPER_API_KEY`, or `BRAVE_SEARCH_API_KEY`)
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - Optional guardrails & ops: `DAILY_LIVE_SEARCH_LIMIT` (default `30`), `LOG_LEVEL` (default `info`), `SITE_LOCK_USER` / `SITE_LOCK_PASSWORD` (optional Basic Auth preview gate in `src/proxy.ts` bypassing `/api/webhooks/stripe` and `/api/health`)
   - Optional OAuth: `GITHUB_CLIENT_ID`/`SECRET`, `GOOGLE_CLIENT_ID`/`SECRET`
3. Apply Drizzle migrations:
   ```bash
   pnpm db:migrate
   ```
4. Configure your Stripe Webhook endpoint in the Stripe Dashboard pointing to:
   `https://<your-domain>/api/webhooks/stripe` listening for `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
5. Verify live DB connectivity at `GET /api/health` (returns `{ status, checkedAt, database: { connected } }` in production).

## Useful Scripts

- `pnpm dev` — Start Next.js dev server
- `pnpm build` — Production build
- `pnpm start` — Start production server
- `pnpm lint` — ESLint with strict type-aware, UI primitive, semantic token, and client-boundary rules (`--max-warnings=0`)
- `pnpm typecheck` — TypeScript check (`tsc --noEmit`) + Next.js TypeScript plugin check (`pnpm typecheck:next`)
- `pnpm deps:check` — Verify architectural module boundaries with Dependency-Cruiser
- `pnpm unused:check` — Detect unused files, exports, types, and dependencies with Knip
- `pnpm format` — Format repository files with Prettier
- `pnpm format:check` — Verify formatting with Prettier
- `pnpm check` — Run the full quality gate (`lint`, `typecheck`, `deps:check`, `unused:check`, `format:check`, `test:coverage`, `build`)
- `pnpm test` — Run all Vitest unit and integration tests (in-process PGlite; no Docker required)
- `pnpm test:unit` — Run unit tests only
- `pnpm test:integration` — Run API integration tests only
- `pnpm test:coverage` — Run tests with V8 coverage thresholds (≥80%) and generate `coverage/lcov.info` for SonarQube
- `pnpm test:e2e` — Run 4 isolated Playwright interactive smoke flows against a running server (`$0`, mocked APIs)
- `pnpm audit:mobile` — Run Playwright mobile-first UI audit across 14 states (`360×800` and `390×844`, `es-ES` and `en`, `$0` mocked APIs)
- `pnpm secrets:scan` / `pnpm secrets:scan:staged` — Scan git history or staged changes using pinned Gitleaks `v8.30.1`
- `pnpm audit` — Security audit of dependencies (`pnpm audit --prod --audit-level=high` runs in CI)
- `pnpm stripe:listen` — Forward Stripe test webhooks to `localhost:3000/api/webhooks/stripe` via Docker Stripe CLI
- `pnpm sonar:up` — Start SonarQube Community Build + PostgreSQL via Docker Compose (`http://localhost:9000`)
- `pnpm sonar:configure` — Provision strict Quality Gate (`FridgeMatch Strict`), strict TS/JS profiles (`FridgeMatch Strict TS` / `FridgeMatch Strict JS`), and print an analysis token (requires `SONAR_ADMIN_PASSWORD`)
- `SONAR_TOKEN=<token> pnpm sonar:scan` — Run SonarScanner CLI in Docker and enforce the strict Quality Gate
- `pnpm sonar:down` — Stop SonarQube services
- `pnpm db:up` — Start local PostgreSQL 19 container (`docker compose up -d --wait`)
- `pnpm db:down` — Stop local PostgreSQL container (`docker compose down`)
- `pnpm db:generate` — Generate Drizzle SQL migrations
- `pnpm db:migrate` — Apply Drizzle migrations to Postgres
- `pnpm db:push` — Push Drizzle schema directly (local prototyping)
- `pnpm db:studio` — Open Drizzle Studio browser GUI

## Documentation & Diagrams

- [Interactive Architecture Guide](documentation/guide/index.html)
- [System Architecture Diagram](documentation/diagrams/fridgematch-architecture.html)
- [Stripe Payment Sequence Diagram](documentation/diagrams/stripe-payment-sequence.html)
- [Production Integration Roadmap](documentation/roadmaps/production-integration-roadmap.md)
