# BigBrew — Progress and Session Handoff

- **Last updated:** 2026-12-26
- **Overall status:** Gates 0–5 complete. Gate 6 in progress — **Slice 1 (authentication, roles, staff accounts)** committed and pushed 2026-12-26; **Slice 2 (menu catalog and menu/price management)** approved by owner, committed and pushed 2026-12-26; **Slice 3 (order creation and pricing)** in progress.
- **Current SDLC phase:** Gate 6 — Implementation
- **Current task:** Slice 3 — order creation and pricing (owner decisions recorded in §0 below)

> This is a concise handoff, not a conversation transcript. Update it after every meaningful session. Never invent completed work or test results.

## 0. Completed this session (2026-12-26) — Slice 2: menu catalog and menu/price management

### Confirmed menu facts and decision

- Owner confirmed **"Red Velvet"** is the correct spelling (not "Rev Velvet") and **Crush Oreo** is still current (₱15).
- Owner confirmed **Whipped Cream is included-only for Praf**, not a paid extra. Recorded in **ADR-008** (`docs/decisions/008-included-only-add-ons.md`) and updated `menu-and-ordering.md`, `data-model.md`, `implementation-plan.md` (IP2-01), `requirements-register.md`, `ux-flows.md`, `PLAN.md`.
- Design: `add_ons.is_extra boolean NOT NULL DEFAULT true`. Seed has **9 add-on rows = 8 paid extras + Whipped Cream** (`price_centavos = 0`, `is_extra = false`). Ordering read returns paid extras only where `is_active AND is_extra`; included add-on per category returned separately.
- Prior session's staff-name validation fix (`src/lib/validation.ts`, `tests/unit/password.test.ts`) is still included and was committed with Slice 2.

### What exists now

- **Schema/migration (`src/db/schema.ts`, `drizzle/0001_menu_catalog.sql`):**
  - Enums: `product_subgroup` (`coffee_based`, `cream_based`), `drink_size` (`medio`, `grande`).
  - Tables: `categories` (name unique, display_order ≥ 0, is_active), `products` (category FK RESTRICT, name, nullable `sub_group`, is_active; unique `(category_id, name)`; index `(category_id, is_active)`), `price_rules` (category FK RESTRICT, size, price_centavos ≥ 0; unique `(category_id, size)`), `add_ons` (name unique, price_centavos ≥ 0, `is_extra`, is_active), `included_add_ons` (`category_id` PK = one per category, `addon_id` FK RESTRICT, index on `addon_id`).
  - Migration SQL appends RLS enable + `REVOKE ALL ... FROM anon, authenticated` for all 5 new tables. **Applied to dev Supabase project** with `npm run db:migrate`; no production DB touched.
- **Menu seed (`src/db/seed-menu.ts`, `scripts/seed-menu.ts`, `npm run seed:menu`):** inserts only missing baseline rows (existing rows never overwritten; verified second run inserts all zeros). Seeded on dev: **5 categories, 46 flavors, 10 price rules (5 categories × 2 sizes), 9 add-ons, 5 included add-ons**. `Red Velvet` present; `Rev Velvet` absent; Praf included add-on = Whipped Cream.
- **Shared helpers/validation (`src/lib/menu/shared.ts`, `src/lib/validation.ts`):** labels/constants, integer peso↔centavos parsing/formatting without floats, max centavos check, Zod menu schemas (category update, price update, product create/update, add-on create/update, included add-on set); names require letters and allow basic punctuation. Owner confirmed 2026-12-26: **no free extras** — a paid extra add-on must have a price above 0 (`menuAddOnCreateSchema`/`menuAddOnUpdateSchema` reject `isExtra = true` with price 0; covered in `tests/unit/menu.test.ts`). The free included add-on per category is attached automatically at ordering (ADR-008).
- **Order-creation decisions confirmed by owner 2026-12-26 (for Slice 3):** quantity per line on the server is `1..99` (UI caps at 99); per-drink note max 200 characters; order creation writes an `audit_logs` row (as well as cancellation); included add-on is attached automatically by the server, never chosen from the client; paid extras always have a price above 0.
- **Read models (`src/lib/menu/catalog.ts`):**
  - `getMenuCatalog()`: full management catalog (all categories/products/prices/add-ons/inclusions, sorted by display order/size/sub-group/name).
  - `getOrderingMenu()`: active-only ordering read; active categories, active flavors filtered by active category, prices for active categories, included add-on when active, paid extras only (`is_active AND is_extra`). Inactive categories/flavors/add-ons hidden.
- **Server actions (`src/app/(app)/menu/actions.ts`):** every mutation calls `requirePermission('manage_menu')` on the server; Cashier/Barista redirect `/home?denied=1`.
  - `updateCategory` (display order/active), `updatePrice` (category+size price), `createProduct` / `updateProduct` (name, Praf-only sub-group required, active), `createAddOn` / `updateAddOn` (name, price, is_extra, active), `setIncludedAddOn` (one per category).
  - All run in a DB transaction with `FOR UPDATE` locks, write before/after `audit_logs` rows (`menu.category_updated`, `menu.price_changed`, `menu.product_created`, `menu.product_updated`, `menu.addon_created`, `menu.addon_updated`, `menu.included_addon_changed`), handle unique violations (`23505`) with friendly errors, revalidate `/menu`. No delete action exists.
- **UI/navigation:**
  - `/menu` (`src/app/(app)/menu/page.tsx`, `category-manager.tsx`, `add-on-manager.tsx`, `feedback.tsx`): Owner/Manager menu overview by category; edits category order/active, Medio/Grande prices, free included add-on, flavors incl. Praf sub-group, add-ons (name, price, paid-extra flag, active), add flavor/add-on; 44px targets, labels, error/success/empty states via `useActionState`.
  - Bottom nav shows **Menu** for Owner/Manager only; `/home` copy/links updated (`Manage menu`).
- **Dependencies/config:** no new dependency. `package.json` adds `seed:menu`; README documents `npm run seed:menu`.

### Verified this session — exact commands / results

- `npm run db:generate -- --name menu_catalog` — generated `drizzle/0001_menu_catalog.sql`; RLS/revoke appended manually.
- `npm run db:migrate` — migration applied to dev successfully (`Migrations applied.`); rerun after verification reported no pending migrations (idempotent).
- `npm run seed:menu` — inserted: 5 categories, 46 flavors, 10 price rules, 9 add-ons, 5 included add-ons.
- 2026-12-26 owner review: added the no-free-extras guard to the add-on schemas + unit test.
- `npm run typecheck` — pass.
- `npm run lint` — pass (0 errors, 0 warnings).
- `npm run build` — pass; routes include dynamic `/menu` (`ƒ`).
- `npm test` — **7 files, 91 passed, 1 skipped** (the skipped test is the last-active-Owner integration test because the real dev Owner row exists; expected on this dev DB).
- Re-run after the no-free-extras guard: `npx vitest run tests/unit` — 4 files, 72 passed; `npx vitest run tests/integration/menu.test.ts tests/integration/security.test.ts` — 2 files, 13 passed; `npm run typecheck` and `npm run lint` — pass.
- `npx vitest run tests/integration/menu.test.ts` — 9 passed.
- `npx vitest run tests/integration/security.test.ts` — 4 passed (now covers RLS/revoke + Data API block for all 7 app tables including the 5 menu tables).
- `npx vitest run tests/unit/menu.test.ts` — 7 passed.
- E2E menu smoke (`tests/e2e/menu.spec.ts`) against production build on port 3100 — **1 passed**: creates a temporary Manager + disposable category/price, Manager signs in, edits price on `/menu`, UI shows "Price updated.", DB price is 3150 and `menu.price_changed` audit row records actor/before/after; cleanup removes temp rows/Auth user in `afterAll`.
- **Not run this session:** `tests/e2e/auth.spec.ts` (requires freshly seeded Owner env and touches the owner account; the real dev Owner exists, so it was left untouched). No production DB, commit, or push.

### Slice 2 acceptance evidence (IP2-01..05)

- **IP2-01** confirmed catalog seeded: 5 categories, 46 flavors, 2 sizes, 8 paid extras + included-only Whipped Cream (9 add-on rows), 5 included mappings; second seed inserts zero — integration `menu.test.ts` IP2-01.
- **IP2-02** Owner/Manager edits price/availability/add-on/name/included add-on, audited with actor + before/after, rollback if audit fails; Cashier/Barista denied on every direct server action — integration `menu.test.ts` IP2-02 + other edit tests; E2E menu price edit; unit permission matrix (from Slice 1).
- **IP2-03** price per category+size; same-named flavors/add-ons distinct; unique constraints and included-add-on PK enforced — integration IP2-03 + flavor/add-on edit tests.
- **IP2-04** inactive categories/flavors/add-ons hidden from `getOrderingMenu()`; no delete action exists — integration IP2-04 + update tests; code review of actions (no deletes).
- **IP2-05** one included add-on per category (`included_add_ons` PK) and setting updates the single row with audit; inactive add-on rejected — integration IP2-03/05 and included-add-on test.

### Not done / deferred

- Slice 2 approved by owner 2026-12-26 and committed/pushed.
- Owner manual phone check of `/menu` is optional/recommended.
- Supabase production project, manual backup/restore procedure + drill, Owner MFA, CI remain deferred as previously agreed.
- Report priority order remains open.

## 1. Confirmed facts and rules (reference only)

| Area | Confirmed |
|---|---|
| Business | BigBrew milk tea shop; **one branch**; **staff-only** system; Owner (off-site), Manager, Cashier, Barista each use their own phone |
| Devices/connectivity | Phones; WiFi at the counter; no offline mode; WiFi-down fallback = manual paper (entered when connected) |
| Menu | 5 categories, 46 flavors, 2 sizes, 8 paid add-ons + included-only Whipped Cream (9 add-on rows; ADR-008), one included add-on per category; "Red Velvet" spelling and Crush Oreo confirmed 2026-12-26. Prices baseline 2026-12-25: Milk Tea / Fruit Tea / Ice Coffee / HotBrew ₱29 Medio / ₱39 Grande; Praf ₱49 / ₱59; Owner/Manager can edit in-app |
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

- **Git:** repository `C:\Users\micha\Downloads\BigBrew_Project` (own repo, `main`), HEAD `29d56ff` (Slice 1 committed/pushed; earlier docs/tooling commits `c2a732f`, `7a05a17`, `6140cb5`). Slice 2 changes are in the working tree (modified: `README.md`, `docs/*`, `drizzle/meta/_journal.json`, `package.json`, `src/db/schema.ts`, `src/lib/validation.ts`, `src/app/(app)/layout.tsx`, `src/app/(app)/home/page.tsx`, `tests/unit/password.test.ts`, `tests/integration/security.test.ts`; new: `drizzle/0001_menu_catalog.sql`, `drizzle/meta/0001_snapshot.json`, `scripts/seed-menu.ts`, `src/db/seed-menu.ts`, `src/lib/menu/*`, `src/app/(app)/menu/*`, `tests/unit/menu.test.ts`, `tests/integration/menu.test.ts`, `tests/e2e/menu.spec.ts`, `docs/decisions/008-included-only-add-ons.md`). `.env.local` is ignored and never staged.
- **Local env names:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` (transaction pooler 6543 + `?sslmode=require`). No secrets are recorded in docs.
- **Development Supabase project:** created 2026-12-25 (`bigbrew-dev`), public signup disabled, automatic RLS/table grants off, Data API on but blocked for app tables via grants + RLS. Migrations `0000` + `0001` applied; menu seeded; real dev Owner seeded by owner (owner-reported, not re-checked here).
- **Production Supabase project:** not created (deferred).
- **Hosting/deployment/backups:** not set up (deferred).
- **Test tooling:** installed; browser binaries on this machine only. No CI.

## 3. Documentation changed this session (2026-12-26)

- `docs/specifications/menu-and-ordering.md` — Red Velvet spelling; Crush Oreo confirmed current; Whipped Cream included-only note; open items closed; related ADR-008.
- `docs/specifications/data-model.md` — `add_ons.is_extra` flag and included-only behavior.
- `docs/decisions/008-included-only-add-ons.md` — new ADR for `add_ons.is_extra`.
- `docs/implementation-plan.md` — IP2-01 wording (8 paid extras + included-only Whipped Cream, 9 add-on rows); 2026-12-26 confirmed facts.
- `docs/specifications/requirements-register.md`, `docs/specifications/ux-flows.md` — spelling/confirmation updated, ADR-008 referenced.
- `docs/PLAN.md` — menu baseline and open items updated (2026-12-26 confirmations/ADR-008); Gate 6 status updated.
- `README.md` — added `npm run seed:menu` setup step and command row.
- `docs/TODO.md`, `docs/PROGRESS.md` — updated for Slice 2 state/handoff.

## 4. Tests and verification status (cumulative)

- Typecheck, lint, build, unit + integration tests pass on dev (see §0 counts). E2E menu smoke passes against production build; Slice 1 E2E auth suite passed previously and was not rerun this session.
- Security controls implemented/tested on dev: RLS + revoked grants + Data API block on all 7 app tables, active-profile gating, idle signed cookie, generic sign-in errors, server-side permission checks on all menu mutations, audit rows for menu changes (actor + before/after) without secrets, audit-failure rollback, last-Owner guard, Auth bans on deactivate, secure production cookies, secret scan clean (Slice 1).
- Not verified: real-device shop workflow; production Supabase/Vercel deployment; backup/restore drill; Owner MFA; report priority order; auth E2E rerun after staff-name fix/menu nav changes.

## 5. Open questions and blockers

Owner/business:

- Report priority order (not blocking Slice 3).
- Approve Slice 2 review/commit/push when ready.

Before go-live (Gate 8):

- [ ] Create the Supabase Free production project; configure env on Vercel; apply migrations explicitly (never auto-run on build).
- [ ] Write and test the manual encrypted backup + restore procedure (restore drill in Slice 9).
- [ ] Seed production Owner with real values via `npm run seed:owner` env vars (never committed).

Immediate:

- [x] Slice 2 approved by owner 2026-12-26 and committed/pushed (optional phone check on `/menu` still welcome).
- [x] Slice 1 committed and pushed 2026-12-26.
- [x] Real dev Owner seeded (owner-reported 2026-12-26).

## 6. Recommended next task

1. Implement **Slice 3 — Order creation and pricing** (`docs/implementation-plan.md` §5 Slice 3): read §5 Slice 3, `menu-and-ordering.md`, `data-model.md` §6.3, `roles-permissions.md` §3, `test-strategy.md`. Reuse `getOrderingMenu()` active-only read and `included-only/paid extras` rule (`is_extra`); integer-centavo pricing; snapshot prices on order items; idempotency key; cancel-before-payment.

## 7. Session handoff

### Start here next session

Read `AGENTS.md`, `docs/PLAN.md`, this file, and `docs/TODO.md`. Then open `docs/implementation-plan.md` §5 Slice 3 and the relevant specs. Verify the actual working tree/commit state first — Slice 2 is committed/pushed; Slice 3 work is in progress.

### Important context to preserve

- One branch; staff-only; no customer ordering, delivery, rider, courier, or live tracking in scope.
- Payment is manual; label "manually marked as paid"; never claim server payment verification.
- Money in integer centavos; discount first then truncate final total; Net Sales formula above.
- Whipped Cream is included-only for Praf (`is_extra = false`); paid extras require `is_extra = true`; included add-on per category returned separately (ADR-008).
- Fulfillment state and money/refund state are separate; refunds never overwrite fulfillment history.
- Permissions (full matrix in `src/lib/permissions.ts`): Preparing/Ready + remake Done = Barista/Owner; Claimed = Owner/Manager/Cashier; menu/prices = Owner/Manager (`manage_menu` on every menu action); users = Owner only; on the server always.
- Accounts: password min 8, no forced rotation, temp password + forced first change, 8-hour idle timeout, no public signup, Owner MFA deferred.
- Data API lockdown pattern for every new table migration: enable RLS with no permissive policies + revoke all from `anon`, `authenticated`; app DB access is server-only via Drizzle using `DATABASE_URL`.
- Keep `max_pipeline: 1` on the postgres.js client; without it, concurrent queries hang through the Supabase transaction pooler.
- Integration tests use the dev Supabase project only, unique run IDs, and cleanup. The menu E2E creates/removes its own temporary Manager + category; auth E2E needs a freshly seeded Owner env and restores state. Use fake data only; never real staff/customer data.
- Menu edits audit before/after and are deactivate-only (no delete path); ordering read hides inactive categories/flavors/add-ons.
- Senior/PWD optional `id_type`/`id_number` only on `discounts`; never in audit logs, reports, CSV, or logs.
- Secrets (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, temporary passwords) never go in code, docs, audit data, logs, or commits.
- Do not commit, push, deploy, or run production migrations without explicit approval. Never commit `.env.local`.

### Current verification status

Slice 1 is committed and pushed and was verified previously. Slice 2 is implemented and verified on dev per §0 (typecheck, lint, build, 7 Vitest files = 91 passed + 1 expected skip, 1 Playwright menu smoke passed against production build, migration applied, menu seed applied/idempotent). Slice 2 is **not committed/pushed**. All later slices and production setup remain unverified/not started.
