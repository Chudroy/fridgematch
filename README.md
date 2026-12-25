# FridgeMatch — Reverse Recipe Search Engine

FridgeMatch answers **"what can I cook with what is already in my fridge?"** by pairing live web search with schema-validated AI extraction, deterministic PostgreSQL caching, hashed-IP sliding-window rate limiting, Better Auth, and idempotent Stripe billing.

## Architecture Highlights

- **Hallucination Prevention:** Live web search (Tavily, Serper, or Brave) supplies real recipe URLs; Vercel AI SDK (`generateText` + `Output.object` + Zod) extracts and ranks strictly from retrieved snippets, with a post-extraction URL allowlist guard.
- **Deterministic 7-Day Cache:** Ingredients are lowercased, trimmed, deduplicated, sorted alphabetically, and combined with dietary filters to compute a SHA-256 key stored in Postgres `search_cache`. Cache hits return in `<50ms` at `$0` API cost and `0` credits.
- **Abuse Protection:** Strict Zod payload validation + 24-hour sliding-window rate limiting (3 anonymous searches / 24h) via hashed IPs in Postgres `rate_limits`, returning `429` with `resetAt` and `Retry-After`.
- **Billing Integrity:** Stripe Checkout (`POST /api/checkout`) + raw-body webhook signature verification (`POST /api/webhooks/stripe`) + PostgreSQL transaction with `stripe_events` idempotency guard and atomic `users.credits` increment.
- **Frictionless Onboarding:** Anonymous visitors get **3 free searches / 24h** with 1-click sample ingredient presets on the landing screen; creating an account grants **5 free credits**, dietary filters, and saved recipe bookmarks via Better Auth sessions.

## Local Quickstart (Zero External Keys Required)

Requires Node `26.15.0` LTS (pinned in `.nvmrc`), `pnpm`, and Docker.

Set `MOCK_MODE=true` and `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fridgematch` in `.env.local`:

- Local PostgreSQL 19 runs in Docker Compose (`docker-compose.yml`), so you can inspect tables anytime with DBeaver (`localhost:5432`, db `fridgematch`, user/pass `postgres`) or `pnpm db:studio`.
- External APIs (web search, AI extraction, and Stripe webhook fulfillment) use deterministic local mocks until you add real API keys.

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
   - `DATABASE_URL` (Neon or Supabase PostgreSQL)
   - `BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `BETTER_AUTH_URL`
   - `OPENAI_API_KEY` (and optional `OPENAI_MODEL`, default `gpt-4o-mini`)
   - `SEARCH_PROVIDER` (`tavily` | `serper` | `brave`) + corresponding API key
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - `RATE_LIMIT_SALT` (random string)
   - Optional OAuth: `GITHUB_CLIENT_ID`/`SECRET`, `GOOGLE_CLIENT_ID`/`SECRET`
3. Apply Drizzle migrations:
   ```bash
   pnpm db:migrate
   ```
4. Configure your Stripe Webhook endpoint in the Stripe Dashboard pointing to:
   `https://<your-domain>/api/webhooks/stripe` listening for `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
5. Verify live DB connectivity at `GET /api/health`.

## Useful Scripts

- `pnpm dev` — Start Next.js dev server
- `pnpm build` — Production build
- `pnpm typecheck` — TypeScript check
- `pnpm check` — Run the full quality gate (`lint`, `typecheck`, `deps:check`, `unused:check`, `format:check`, `test:coverage`, `build`)
- `pnpm unused:check` — Detect unused files, exports, types, and dependencies with Knip
- `pnpm format` — Format repository files with Prettier
- `pnpm format:check` — Verify formatting with Prettier
- `pnpm test` — Run all Vitest unit and integration tests
- `pnpm test:unit` — Run unit tests only
- `pnpm test:integration` — Run API integration tests only
- `pnpm test:e2e` — Run Playwright interactive smoke suite against a running server (`$0`, mocked APIs)
- `pnpm test:coverage` — Run tests and generate `coverage/lcov.info` for SonarQube
- `pnpm sonar:up` — Start SonarQube + PostgreSQL via Docker Compose (`http://localhost:9000`)
- `pnpm sonar:configure` — Provision strict Quality Gate (`FridgeMatch Strict`), strict TypeScript profile (`FridgeMatch Strict TS`), and print an analysis token
- `SONAR_TOKEN=<token> pnpm sonar:scan` — Run SonarScanner CLI in Docker and enforce the strict Quality Gate
- `pnpm sonar:down` — Stop SonarQube services
- `pnpm audit` — Security audit of dependencies
- `pnpm db:up` — Start local PostgreSQL container (`docker compose up -d --wait`)
- `pnpm db:down` — Stop local PostgreSQL container (`docker compose down`)
- `pnpm db:generate` — Generate Drizzle SQL migrations
- `pnpm db:migrate` — Apply Drizzle migrations to Postgres
- `pnpm db:studio` — Open Drizzle Studio browser GUI

## Documentation & Diagrams

- [Interactive Architecture Guide](documentation/guide/index.html)
- [System Architecture Diagram](documentation/diagrams/fridgematch-architecture.html)
- [Stripe Payment Sequence Diagram](documentation/diagrams/stripe-payment-sequence.html)
- [Production Integration Roadmap](documentation/roadmaps/production-integration-roadmap.md)
