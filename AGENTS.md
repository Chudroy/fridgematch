# AGENTS.md

## Commands (run from repo root)

- Dev server: `pnpm dev`
- Single test (fast loop): `pnpm vitest run <path/to/file.test.ts>`
- Full test suite / coverage: `pnpm test` / `pnpm test:coverage` (runs in-process on PGlite; Docker Postgres not required for tests)
- Quality gate (run before finishing): `pnpm check` (`pnpm lint && pnpm typecheck && pnpm deps:check && pnpm unused:check && pnpm format:check && pnpm test:coverage && pnpm build`)
- Mobile UI audit: `pnpm audit:mobile` (requires running `pnpm dev` at `http://localhost:3000`; mocks `/api/search` at `$0` cost)
- Secrets scan: `pnpm secrets:scan` (full history) / `pnpm secrets:scan:staged` (runs automatically via `.githooks/pre-commit` using pinned Gitleaks `v8.30.1`)
- Database (local Docker): `pnpm db:up`, `pnpm db:generate`, `pnpm db:migrate`
- SonarQube (local Docker): `pnpm sonar:up && pnpm sonar:scan`

## Non-Obvious Architecture & Invariants

- **Next.js 16 proxy:** Edge/middleware logic lives in `src/proxy.ts` (not `middleware.ts`). Keep `/api/webhooks/stripe` and `/api/health` bypassed from `SITE_LOCK_PASSWORD` Basic Auth.
- **Strict production CSP (`next.config.ts`):** Production forbids `'unsafe-eval'`. Keep `zod` and any JIT/`new Function` libraries strictly server-side (never runtime-import them from `src/components/`).
- **Module boundaries:** Enforced by `.dependency-cruiser.mjs` (`pnpm deps:check`). `src/components/ui/**` are pure Base UI / shadcn primitives; client components may only use `type-only` imports from server modules.
- **UI primitives & token guardrails:** Browse available primitives in `src/components/ui/index.ts`. ESLint `no-restricted-syntax` (`eslint.config.mjs`) forbids raw `<input>`, `<button>`, `<select>`, `<textarea>` and raw Tailwind palette/hex color classes outside `src/components/ui/**` — reuse primitives and Soft Ceramic semantic tokens (`card`, `background`, `foreground`, `muted-foreground`, `border`, `matcha`, `ochre`, `terracotta`).
- **Bilingual copy (`en` + `es-ES`):** Keep `src/lib/i18n/dictionaries/en.json` and `es.json` keys in parity, and mirror localized API errors in `src/lib/i18n/api-messages.ts`. Use consistent `es-ES` vocabulary and informal `tú` (e.g., `nevera`, `patatas`, `zumo`).
- **Search, credits & SSRF safety:**
  - `POST /api/search` hashes normalized input with a schema version (`src/lib/search/normalize.ts`) and only caches when `recipes.length > 0`.
  - Credits deduct atomically (`UPDATE ... WHERE credits > 0`) before paid APIs and refund on failure (`src/lib/credits.ts`).
  - LLM recipe URLs must pass `allowedUrls` verbatim filtering + `isSafeHttpUrl` (`http:`/`https:` only). JSON-LD fetching (`src/lib/search/recipe-jsonld.ts`) must preserve HTTPS-only port 443, pre-resolved non-private DNS, ≤1 redirect, and size/timeout caps.
- **Billing & auth safety:** `POST /api/webhooks/stripe` must verify raw-body HMAC, defer `payment_status === "unpaid"` until `checkout.session.async_payment_succeeded`, and record `stripe_events` transactionally. `MOCK_MODE=false` must fail closed (`503` on mock checkout, `404` on `/api/auth/mock-magic-link`).

## UI & Mobile-First Audit Loop

- After any change to layout, modals, responsive Tailwind classes, or translated copy:
  1. Run `pnpm audit:mobile` (saves 10 full-page PNGs + `report.json` under `/tmp/mobile-audit/` across `360×800` and `390×844` in `es-ES` and `en`).
  2. Inspect `report.json` and visually review the PNGs before declaring done.
  3. Preserve hard floors: `0` horizontal overflow, `0` visible truncation, `≥44px` primary CTAs and dialog close buttons, and `≥16px` mobile `<input>` font size (prevents iOS Safari auto-zoom).

## Repo Hygiene

- Never commit secrets or `.env.local` (generate local secrets via `node scripts/generate-secrets.mjs`). `.githooks/pre-commit` enforces foreign-lockfile blocking, staged Prettier formatting, and staged secret scanning via `scripts/scan-secrets.mjs` (Gitleaks `v8.30.1`); `.githooks/commit-msg` enforces Conventional Commits.
- Keep commits as Conventional Commits under repo-local `Chudroy <nijotigajo@gmail.com>`; never push unless explicitly requested.

## Deep Documentation (read only when relevant)

Offline architecture guides live in `documentation/guide/`:

- `index.html` — System overview & 8-table PostgreSQL schema
- `search-flow.html` — 8-step `POST /api/search` trace
- `stripe-billing.html` — Stripe Checkout & transactional webhooks
- `auth-and-ownership.html` — Better Auth, sessions & ownership
- `deep-dive.html` — Trade-offs & verification
- `security-hardening.html` — Threat model, CSP, SSRF & rate limits
- `mobile-audit-loop.html` — Repeatable mobile-first Playwright + visual audit loop

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
