# BigBrew — Progress and Session Handoff

- **Last updated:** 2026-12-26
- **Overall status:** Gates 0–5 complete. Gate 6 in progress — **Slice 1 (authentication, roles, staff accounts)** implemented, verified on the dev Supabase project, and committed/pushed 2026-12-26 after owner approval. Slice 2 next.
- **Current SDLC phase:** Gate 6 — Implementation
- **Current task:** Start Slice 2 (menu catalog and menu/price management)

> This is a concise handoff, not a conversation transcript. Update it after every meaningful session. Never invent completed work or test results.

## 0. Completed this session (2026-12-26) — Slice 1: authentication, roles, staff accounts

### What exists now

- **Scaffold and dependencies:** Next.js 16.5.3 (App Router, TypeScript, Tailwind CSS 4), Drizzle ORM 0.45 + drizzle-kit 0.31, `postgres` 4.3, `@supabase/ssr` 0.12 + `@supabase/supabase-js` 2.121, Zod 4, `tsx`. Dev tooling: Vitest 5, Playwright 1.66 (Chromium installed locally), ESLint 10. Scripts in `package.json`: `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:watch`, `test:e2e`, `db:generate`, `db:migrate`, `seed:owner`.
- **Schema and migration (`drizzle/0000_flimsy_union_jack.sql`, `src/db/schema.ts`):** `user_role` enum (`owner`, `manager`, `cashier`, `barista`); `users` (id uuid PK matching Supabase Auth user id, name, unique email, role, `is_active` default true, `must_change_password` default true, timestamps, index on role/is_active); `audit_logs` (id, actor_id FK → users.id `ON DELETE RESTRICT`, action, entity_type, entity_id, before_data/after_data jsonb, created_at, indexes). Migration SQL appends: RLS enabled on both tables (no permissive policies), `REVOKE ALL PRIVILEGES ... FROM anon, authenticated`. **Applied to dev Supabase project**; re-running `npm run db:migrate` is a no-op.
- **Database client (`src/db/client.ts`):** Drizzle + postgres.js against the transaction pooler (`prepare: false`, `ssl: 'require'`, `max: 1`, `connect_timeout: 10`, `idle_timeout: 20`). **Important:** postgres.js 4.x pipelines queries by default and **hung** against the Supabase transaction pooler under concurrent queries; setting **`max_pipeline: 1`** fixed it (verified with concurrent queries + transaction mixes). Keep this option.
- **Supabase clients:** `src/lib/supabase/server.ts` (SSR server client, `getUser()` verification), `browser.ts` (browser client for future use), `admin.ts` (secret-key Admin client, server-only). All three pass `cookieOptions: { secure: process.env.NODE_ENV === 'production' }`; `@supabase/ssr`'s auth cookie keeps its default `httpOnly: false` (needed by the browser client), so XSS prevention still matters.
- **Idle timeout (`src/lib/auth/idle.ts`, `src/proxy.ts`):** HMAC-SHA256 signed `bb_idle` cookie holds last-activity time; cookie options `httpOnly`, `secure` in production, `sameSite: 'lax'`, `path: '/'`, 8-hour maxAge; secret = `SUPABASE_SECRET_KEY` (never exposed). `src/proxy.ts` refreshes Supabase Auth cookies with `getClaims()`, redirects unauthenticated users to `/sign-in`, and on missing/tampered/expired idle cookie calls `signOut()`, clears cookies, and redirects to `/sign-in?timeout=1`. The proxy is **not** the authorization guard.
- **Server guard (`src/lib/auth/current-user.ts`):** `getActor()` calls `supabase.auth.getUser()`, then loads the active `users` row from PostgreSQL; missing/inactive row → no actor. `requireActor()` redirects `/sign-in` or `/set-password`; `requirePermission(permission)` redirects `/home?denied=1` unless `can(role, permission)` allows it. Role always comes from `users.role`, never client input or JWT metadata.
- **Permission helper (`src/lib/permissions.ts`):** full deny-by-default role → permission matrix from `roles-permissions.md` §3 (13 permissions).
- **Validation (`src/lib/validation.ts`):** Zod 4 schemas: password min 8 / max 72 chars; email trimmed + lowercased; confirm-password match; staff create/update/reset/active inputs.
- **Screens and actions:**
  - `/sign-in` (`src/app/sign-in/*`): generic "Incorrect email or password." for wrong credentials; inactive/missing profile is signed out with "This account is not active. Contact the Owner."; sets `bb_idle`; redirects to `/set-password` or `/home`. `/sign-in?timeout=1` shows the 8-hour timeout notice.
  - `/set-password`: forced change form (min 8, confirm match), writes `users.must_change_password=false` + `audit_logs` (`user.password_changed`) in one transaction; `Sign out` button present here too.
  - `(app)` shell (`src/app/(app)/layout.tsx`): header shows name + role and a `Sign out` button; bottom nav shows Home and, for Owner only, Users. `/home` has role-appropriate placeholder headings + denied message for `?denied=1`.
  - `/users` (Owner only): list staff; create account (name, email, role, temporary password) via Admin API + `users` row + audit; edit name/role; reset temporary password (sets `must_change_password=true` + audit); deactivate/reactivate (sets `is_active` + Auth `ban_duration` + audit; Auth action compensated if DB guard refuses). No delete action exists. Last active Owner is protected (demote/deactivate refused) and active-Owner rows are locked `FOR UPDATE` in a stable order so concurrent changes cannot bypass the check.
  - `src/app/actions/auth.ts`: `signOut()` clears Auth session + `bb_idle`, redirects `/sign-in`.
- **Seed script (`scripts/seed-owner.ts`):** reads `OWNER_NAME`, `OWNER_EMAIL`, `OWNER_TEMP_PASSWORD` from shell/`.env.local`; refuses invalid input (<8 char password) or if any active Owner exists; creates Auth user (email confirmed) + `users` row (`owner`, `must_change_password=true`) + `user.created` audit row in one DB transaction; deletes the Auth user if the DB write fails; prints only id/email/role. Never prints the password.
- **Config/docs:** `drizzle.config.ts`, `scripts/migrate.ts`, `vitest.config.ts` (loads `.env.local`), `playwright.config.ts`, `next.config.ts` (Cache Components off so authenticated pages are dynamic), `.gitignore` (env files ignored except `.env.example`; Playwright artifacts ignored), `.env.example` names only, rewritten `README.md` with setup/commands.
- **Tests written:**
  - Unit: `tests/unit/permissions.test.ts` (full matrix + deny-by-default), `password.test.ts` (8/72 bounds, confirm match, email normalization, role validation), `idle.test.ts` (signed cookie accept, 8h boundary, tampering, wrong secret, future timestamps).
  - Integration (dev Supabase, unique run IDs, cleanup): `tests/integration/security.test.ts` (RLS enabled, `anon`/`authenticated` grants = 0, Data API blocked with publishable key, transaction + audit rollback, unique email, audit actor `RESTRICT`); `tests/integration/users.test.ts` (real server actions with mocked request session: create + audit + no secret in audit, duplicate rejection, non-Owner denied via redirect digest, `must_change_password` gate, role/name change audit diff, reset password + must-change, deactivate/reactivate + Auth ban + audits, inactive/missing-profile `getActor` denial, last-active-Owner demotion/deactivation refusal with Auth ban compensation).
  - E2E (`tests/e2e/auth.spec.ts`, runs against dev app + dev DB with a freshly seeded test Owner; restores the Owner and removes the staff account after): unauthenticated redirect + generic error for unknown and existing email; Owner forced password change (mismatch error, `/home` blocked) → owner home → Users → create cashier → edit name/role → reset temp password → deactivate → reactivate → sign out; staff signs in with reset temp password → forced change → Barista home, no Users nav, `/users` shows Not allowed → sign out; staff signs in with new password → deletes `bb_idle` cookie → redirected `/sign-in?timeout=1` with notice → session actually signed out.

### Verified this session (exact commands / results)

- `npm run typecheck` — pass.
- `npm run lint` — pass (0 errors, 0 warnings).
- `npm run build` — pass; routes `/`, `/home`, `/set-password`, `/sign-in`, `/users` are dynamic (`ƒ`), proxy detected.
- `npm test` — **5 files, 73 tests passed** (last-owner integration test needs the dev DB to have no other active Owner; verified green on the clean dev DB after E2E test owner cleanup).
- `npm run test:e2e` (run as `PLAYWRIGHT_BASE_URL=http://localhost:3000 npx playwright test --reporter=line`, plus `OWNER_EMAIL`/`OWNER_TEMP_PASSWORD` set to a freshly seeded fake Owner, against `npm start` production build) — **3 passed**. No CI configured.
- `npm run db:migrate` — initial migration applied to dev; second run "Migrations applied." (no pending).
- `npm run seed:owner` — with fake Owner env vars, created exactly one Owner; second run refused ("An active Owner already exists. Seed refused.", exit 1). Test Owner's Auth user + row + audits were removed afterward.
- Manual security checks: Supabase public signup probe returned `signup_disabled`; production-build cookie probe showed `bb_idle` `httpOnly=true secure=true sameSite=Lax path=/ maxAge=28800s` and Supabase auth cookie `secure=true sameSite=Lax path=/ httpOnly=false` (library default); secret scan of 104 source/doc/`.next/static` files with the secret key, DB URL and DB password found **0 hits**; `.env.local` confirmed gitignored; Data API/lockdown covered by integration test.
- **Dev database clean-up:** after the tests, the fake test identities and their audit rows were removed. The owner then seeded the real dev Owner with `npm run seed:owner` (owner-reported; not re-verified here, and no real credentials are recorded in docs).

### Not done / deferred

- **Committed and pushed** 2026-12-26 after owner approval. `AGENTS.md` includes the `next dev`-generated Next.js agent-rules block (kept in the commit to keep the tree clean).
- No application code for Slice 2+ yet.
- Supabase **production** project, manual backup/restore procedure + restore drill, Owner MFA, and CI are deferred as previously agreed (backup procedure + prod project before go-live; Slice 9 drill).
- The real dev Owner seed was done by the owner (owner-reported, not re-checked here).
- E2E requires `npx playwright install chromium` on a new machine; it needs a freshly seeded Owner whose `must_change_password=true` (i.e., seed the fake test Owner right before running; suite restores that state afterward).

### Slice 1 acceptance evidence (IP1-01..10)

- **IP1-01** valid staff sign-in, role home, generic wrong-credential error — E2E tests 1–3; sign-in action code.
- **IP1-02** forced password change (min 8) blocks app screens/actions until done — E2E (owner + staff, mismatch error, `/home` redirect back); integration `must_change_password` redirect.
- **IP1-03** Owner-only user management; non-owners denied on the server — unit permission matrix; integration direct action calls redirect (`/set-password` first, then `/home?denied=1`); E2E `/users` Not allowed for Barista.
- **IP1-04** create/role change/reset/deactivate/reactivate audit rows in same transaction, no passwords in audit — integration `users.test.ts` asserts each action + audit payloads; `security.test.ts` proves rollback.
- **IP1-05** last active Owner cannot be deactivated/demoted/removed — integration `users.test.ts` (and `FOR UPDATE` owner locking in `users/actions.ts`); no delete action exists.
- **IP1-06** inactive/missing profile denied even with valid Auth session; deactivation bans Auth — integration `getActor` + sign-in refusal while deactivated; E2E deactivate/reactivate UI flow.
- **IP1-07** 8-hour idle timeout requires sign-in again; sign-out on every screen — unit idle boundary tests; proxy + cookie probe; E2E cookie-removal timeout redirect/notice + sign-out from app shell and set-password.
- **IP1-08** Data API locked down for publishable key — integration `security.test.ts` (RLS, grants, REST request).
- **IP1-09** one-time Owner seed creates Owner with temp password/flag, refuses second active Owner, no secrets printed — manual seed run + refusal; code.
- **IP1-10** secret key/DB URL never in browser bundle or `NEXT_PUBLIC_*` — server-only modules + static secret scan 0 hits + build.

## 1. Confirmed facts and rules (reference only)

| Area | Confirmed |
|---|---|
| Business | BigBrew milk tea shop; **one branch**; **staff-only** system; Owner (off-site), Manager, Cashier, Barista each use their own phone |
| Devices/connectivity | Phones; WiFi at the counter; no offline mode; WiFi-down fallback = manual paper (entered when connected) |
| Menu | 5 categories, 46 flavors, 2 sizes, 8 paid add-ons; one included add-on per category. Prices (confirmed baseline 2026-12-25): Milk Tea / Fruit Tea / Ice Coffee / HotBrew ₱29 Medio / ₱39 Grande; Praf ₱49 / ₱59; Owner/Manager can edit in-app |
| Order options | Sugar 25/50/75/100%; Fruit Tea Tea-Based/Water-Based; per-drink note; first name required and asked once per order |
| Payment | Cash + GCash static QR; cashier visually checks the screenshot; **manual** ("manually marked as paid"); no server payment verification |
| Discount | Senior/PWD 20% on whole order incl. add-ons; Cashier/Manager/Owner applies; optional `discounts.id_type`/`id_number` stored only on `discounts`; never in audit logs/reports/CSV/logs; no ID image |
| Money | Integer centavos; discount first, then truncate final total; store exact_total, payable, rounding_adjustment |
| Order state | Fulfillment: Placed → Paid → Preparing → Ready → Claimed; Cancelled before payment. Money/refund state separate: Unpaid, Paid, Partially Refunded, Refunded |
| Refund/remake | Per drink (unit); partial refund = truncated discounted drink price; final refund completing full refund = `payable − already refunded`, remainder on last refund line (can exceed ₱1); cash only; after Claimed needs Manager/Owner; remake default remedy, `Pending → Done` by Barista/Owner; per-task qty `1..ordered qty`, no cumulative cap |
| Accounts/session | Password min 8, no forced rotation; Owner temp password + forced first change; 8-hour idle timeout + sign out at shift end; no public signup; Owner MFA deferred |
| Inventory | Ingredient-level manual movements; whole integer units; negative stock blocked; free-text reasons (required except Stock In); no fixed count schedule; no auto-deduct; no cost tracking |
| Reports | Sales summary, Top 5 in selected period, peak times, top category, low/out of stock, stock log; CSV/print; **no profit**; **Net Sales = Gross Sales − Discounts − Truncation − Refunds** |
| Retention | Keep all records in v1; no auto-delete/archive |
| Stack | Next.js + TypeScript + Tailwind + Supabase Auth + PostgreSQL (Supabase Free) + Drizzle ORM; modular monolith; Vercel Hobby when deployed |
| Backups | Manual encrypted SQL file in Owner's cloud drive with 2FA + restricted access; weekly + before migrations/major deploys; restore drill before go-live |

## 2. Repository and implementation state

- **Git:** repository `C:\Users\micha\Downloads\BigBrew_Project` (own repo, `main`), remote `origin https://github.com/Hermione158/BigBrew.git`. Earlier commits (`c2a732f`, `7a05a17`, `6140cb5`) pushed docs/tooling prerequisites; Slice 1 committed and pushed 2026-12-26 (`README.md`, `drizzle*`, `scripts/`, `src/`, `tests/`, configs, `package*.json`, `.gitignore`, `AGENTS.md` generated block, docs). `.env.local` is ignored and never staged.
- **Local env names:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` (transaction pooler 6543 + `?sslmode=require`). No secrets are recorded in docs.
- **Development Supabase project:** created 2026-12-25 (`bigbrew-dev`), public signup disabled (verified `signup_disabled`), automatic RLS/table grants off, Data API on but blocked for app tables via grants + RLS.
- **Production Supabase project:** not created (deferred).
- **Hosting/deployment/backups:** not set up (deferred).
- **Test tooling:** installed; browser binaries on this machine only. No CI.

## 3. Documentation changed this session (2026-12-26)

- `docs/PROGRESS.md` — rewritten as this handoff.
- `docs/TODO.md` — Slice 1 checked off; next Slice 2; prerequisites statuses.
- `docs/PLAN.md` — Gate 6 status updated (Slice 1 complete, Slice 2 next) and stale "do not scaffold" approval line updated.
- `docs/implementation-plan.md` — §4 prerequisite checkboxes updated for completed dev setup; production project and backup procedure remain open.
- `README.md` — replaced scaffold boilerplate with BigBrew setup/commands (no secrets).

No spec, ADR, or scope decision changed this session.

## 4. Tests and verification status (cumulative)

- Application tests/lint/typecheck/build: pass (see §0 for counts and commands).
- Security controls implemented and tested on dev: RLS/revoke/Data API lockdown, active-profile gating, idle signed cookie, generic sign-in errors, server-side permission checks, audit rows without secrets, last-Owner guard, Auth bans on deactivate, secure production cookies, secret scan clean.
- Not verified: real-device shop workflow; production Supabase/Vercel deployment; backup/restore drill; Supabase project-level session settings beyond public signup + cookie flags; Owner MFA (deferred).

## 5. Open questions and blockers

Owner/business (soft, not blocking Slice 2 planning):

- "Rev Velvet" spelling; whether the Crush Oreo add-on is still current.
- Report priority order.

Before go-live (Gate 8):

- [ ] Create the Supabase Free production project; configure env on Vercel; apply migrations explicitly (never auto-run on build).
- [ ] Write and test the manual encrypted backup + restore procedure (restore drill in Slice 9).
- [ ] Seed production Owner with real values via `npm run seed:owner` env vars (never committed).

Immediate:

- [x] Owner approval to **commit and push Slice 1** (done 2026-12-26).
- [x] Seed the real dev Owner (`OWNER_NAME`, `OWNER_EMAIL`, `OWNER_TEMP_PASSWORD` env → `npm run seed:owner`); owner reported done 2026-12-26. First sign-in check is optional for the owner to confirm.

## 6. Recommended next task

1. Start **Slice 2 — Menu catalog and menu/price management** (`docs/implementation-plan.md` §5 Slice 2): migration for `categories`, `products`, `price_rules`, `add_ons`, `included_add_ons` (plus enum/indexes/RLS lockdown), owner-confirmed menu seed, Owner/Manager menu screens + audit, server permission checks, tests. Read only the Slice 2 plan and `menu-and-ordering.md`/relevant specs next session.

## 7. Session handoff

### Start here next session

Read `AGENTS.md`, `docs/PLAN.md`, this file, and `docs/TODO.md`. Then open `docs/implementation-plan.md` §5 Slice 2 and the relevant specs (`menu-and-ordering.md`, `data-model.md` §6.2, `roles-permissions.md` §3, `test-strategy.md`). Verify the actual working tree/commit state first.

### Important context to preserve

- One branch; staff-only; no customer ordering, delivery, rider, courier, or live tracking in scope.
- Payment is manual; label "manually marked as paid"; never claim server payment verification.
- Money in integer centavos; discount first then truncate final total; Net Sales formula above.
- Fulfillment state and money/refund state are separate; refunds never overwrite fulfillment history.
- Permissions (full matrix in `src/lib/permissions.ts`): Preparing/Ready + remake Done = Barista/Owner; Claimed = Owner/Manager/Cashier; menu/prices = Owner/Manager; users = Owner only; on the server always.
- Accounts: password min 8, no forced rotation, temp password + forced first change, 8-hour idle timeout, no public signup, Owner MFA deferred.
- Data API lockdown pattern for every new table migration: enable RLS with no permissive policies + revoke all from `anon`, `authenticated`; app DB access is server-only via Drizzle using `DATABASE_URL`.
- Keep `max_pipeline: 1` on the postgres.js client; without it, concurrent queries hang through the Supabase transaction pooler.
- Integration tests use the dev Supabase project only, unique run IDs, and cleanup; E2E uses a freshly seeded Owner and restores/cleans up test data. Use fake data only; never real staff/customer data.
- Senior/PWD optional `id_type`/`id_number` only on `discounts`; never in audit logs, reports, CSV, or logs.
- Secrets (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, temporary passwords) never go in code, docs, audit data, logs, or commits.
- Do not commit, push, deploy, or run production migrations without explicit approval. Never commit `.env.local`.

### Current verification status

Slice 1 verified per §0 (typecheck, lint, build, 73 Vitest tests, 3 Playwright E2E tests against production build, migration applied/idempotent, seed refusal checked, signup disabled, cookie flags, secret scan 0 hits). Fake test identities were removed after testing; the owner then reported seeding the real dev Owner (not re-verified here). Slice 1 is committed and pushed. All other slices and production setup remain unverified/not started.
