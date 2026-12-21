# FridgeMatch — Reverse Recipe Search Engine

FridgeMatch answers **"what can I cook with what is already in my fridge?"** by pairing live web search with schema-validated AI extraction, deterministic PostgreSQL caching, hashed-IP sliding-window rate limiting, Better Auth, and idempotent Stripe billing.

## Architecture Highlights

- **Hallucination Prevention:** Live web search (Tavily, Serper, or Brave) supplies real recipe URLs; Vercel AI SDK (`generateObject` + Zod) extracts and ranks strictly from retrieved snippets, with a post-extraction URL allowlist guard.
- **Deterministic 7-Day Cache:** Ingredients are lowercased, trimmed, deduplicated, sorted alphabetically, and combined with dietary filters to compute a SHA-256 key stored in Postgres `search_cache`. Cache hits return in `<50ms` at `$0` API cost and `0` credits.
- **Abuse Protection:** Strict Zod payload validation + 24-hour sliding-window rate limiting (3 anonymous searches / 24h) via hashed IPs in Postgres `rate_limits`, returning `429` with `resetAt` and `Retry-After`.
- **Billing Integrity:** Stripe Checkout (`POST /api/checkout`) + raw-body webhook signature verification (`POST /api/webhooks/stripe`) + PostgreSQL transaction with `stripe_events` idempotency guard and atomic `users.credits` increment.
- **1-Click Reviewer Demo:** `POST /api/demo` seeds and authenticates visitors into a demo account with 15 credits and sample ingredients via a real Better Auth session.

## Local Quickstart (Zero External Keys Required)

Requires Node `26.15.0` LTS (pinned in `.nvmrc`) and `pnpm`.

Set `MOCK_MODE=true` in `.env.local`, which uses:
- An embedded local PostgreSQL instance (`@electric-sql/pglite` persisted in `.data/`) so real SQL, Drizzle queries, Better Auth sessions, unique constraints, and Stripe idempotency transactions all work locally.
- Deterministic mock web search, AI extraction, and simulated Stripe webhook fulfillment until you add real API keys.

```bash
pnpm install
pnpm dev
```

Visit [http://localhost:3000](http://localhost:3000) and click **Try Sample Fridge**.

## Switching to Live Production Services

See [documentation/roadmaps/production-integration-roadmap.md](documentation/roadmaps/production-integration-roadmap.md) for the full step-by-step integration checklist. Summary:

1. Copy `.env.example` to `.env.local` (or configure in Vercel) and set `MOCK_MODE=false`.
2. Fill in:
   - `DATABASE_URL` (Neon or Supabase PostgreSQL)
   - `BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `BETTER_AUTH_URL`
   - `OPENAI_API_KEY` (and optional `OPENAI_MODEL`, default `gpt-4o-mini`)
   - `SEARCH_PROVIDER` (`tavily` | `serper` | `brave`) + corresponding API key
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
   - `RATE_LIMIT_SALT` (random string)
   - Optional OAuth: `GITHUB_CLIENT_ID`/`SECRET`, `GOOGLE_CLIENT_ID`/`SECRET`
3. Push schema & seed demo user:
   ```bash
   pnpm db:migrate
   pnpm db:seed
   ```
4. Configure your Stripe Webhook endpoint in the Stripe Dashboard pointing to:
   `https://<your-domain>/api/webhooks/stripe` listening for `checkout.session.completed`.
5. Verify live DB connectivity at `GET /api/health`.

## Useful Scripts

- `pnpm dev` — Start Next.js dev server
- `pnpm build` — Production build
- `pnpm typecheck` — TypeScript check
- `pnpm test` — Run Vitest test suite
- `pnpm audit` — Security audit of dependencies
- `pnpm db:generate` — Generate Drizzle SQL migrations
- `pnpm db:migrate` — Apply Drizzle migrations to Postgres
- `pnpm db:seed` — Seed the demo user
