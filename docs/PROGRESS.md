# BigBrew — Progress and Session Handoff

- **Last updated:** 2026-12-26
- **Overall status:** Gates 0–5 complete. Gate 6 in progress — **Slice 1 (authentication, roles, staff accounts)** committed/pushed 2026-12-26; **Slice 2 (menu catalog and menu/price management)** approved, committed/pushed 2026-12-26; **Slice 3 (order creation and pricing)** approved by owner, implemented and verified on the dev Supabase project 2026-12-26, committed/pushed 2026-12-26 as **`b02707e`**.
- **Current SDLC phase:** Gate 6 — Implementation
- **Current task:** Slice 4 — Senior/PWD discount and manual payment recording

> This is a concise handoff, not a conversation transcript. Update it after every meaningful session. Never invent completed work or test results.

## 0. Completed this session (2026-12-26) — Slice 3: order creation and pricing

### Slice 2 wrap-up (same day)

- Owner approved Slice 2 after review and confirmed the rule **"no free extras"**: any add-on a customer adds beyond the category's automatic included add-on is paid. Added a small guard before committing: `menuAddOnCreateSchema`/`menuAddOnUpdateSchema` reject `isExtra = true` with price 0; included-only add-ons (Whipped Cream) stay `isExtra = false`, price 0. Covered in `tests/unit/menu.test.ts`.
- Slice 2 committed and pushed: **`30928e0 feat: add menu catalog and menu/price management (Slice 2)`** (`main -> main`). `.env.local` never staged.

### Owner decisions confirmed for Slice 3

- Quantity per line: **`1..99`** on the server (Zod) and capped at 99 in the UI; DB check stays `quantity >= 1`.
- Per-drink note: max **200 characters** (trimmed; blank becomes `null`).
- **Audit order creation** as well as cancellation: `order.created` (actor, totals, line snapshots) and `order.cancelled` in the same transaction as the write.
- **No free extras**: paid extras must be active, `is_extra = true`, priced above 0; prices come from the DB. The category's active included add-on is attached **automatically by the server** (free, `is_included = true`, price 0) and is never chosen by the client; the same add-on can still be added again as a paid extra (e.g., included Pearl + extra Pearl ₱10).

### What exists now

- **Schema/migration (`src/db/schema.ts`, `drizzle/0002_orders.sql`):**
  - Enums: `order_status` (`placed`, `paid`, `preparing`, `ready`, `claimed`, `cancelled`), `fruit_tea_base` (`tea_based`, `water_based`).
  - `orders`: unique `idempotency_key`; `customer_first_name` non-empty check; `fulfillment_status` default `placed`; `created_by` FK users RESTRICT; `subtotal_centavos`, `discount_centavos` default 0, `exact_total_centavos`, `payable_centavos` (`>= 0`, multiple of 100), `rounding_adjustment_centavos`; matching checks per `data-model.md` §6.3; indexes `(created_at)`, `(fulfillment_status, created_at)`, `(created_by)`. No money/refund state stored.
  - `order_items`: FKs order/product/category RESTRICT; `size`, `sugar_percent` in (25,50,75,100), nullable `fruit_tea_base`, nullable `note`, `quantity >= 1`, snapshot `base_price_centavos`, `unit_price_centavos >= base`, `line_total_centavos = unit × quantity`; indexes.
  - `item_add_ons`: FKs order_item/addon RESTRICT; `is_included`, `price_centavos >= 0`, check `NOT is_included OR price = 0`, unique `(order_item_id, addon_id, is_included)`; indexes.
  - Migration SQL appended RLS enable + `REVOKE ALL ... FROM anon, authenticated` for all 3 new tables. **Applied to dev Supabase project** with `npm run db:migrate`; no production DB touched.
- **Shared helpers/validation (`src/db/errors.ts`, `src/lib/ordering/shared.ts`, `src/lib/ordering/pricing.ts`, `src/lib/validation.ts`):**
  - `isUniqueViolation` moved to `src/db/errors.ts` and reused by menu + order actions.
  - `calculateOrderTotals(lines, discountCentavos = 0)`: integer centavos only; `unit = base + paid extras`, `line = unit × quantity`, `subtotal = sum(lines)`, `exact = subtotal − discount`, `payable = floor(exact / 100) * 100`, `rounding = exact − payable`; throws on invalid inputs; generic for Slice 4 discount reuse.
  - Zod: `orderItemInputSchema`, `createOrderSchema`, `cancelOrderSchema`; constants `MAX_LINE_QUANTITY = 99`, `MAX_NOTE_LENGTH = 200`, `MAX_LINE_ITEMS = 50`, `MAX_CENTAVOS`.
- **Server actions (`src/app/(app)/orders/actions.ts`):**
  - `createOrder` requires `take_order` on the server; validates input; inside one DB transaction checks the idempotency key first (same actor returns the existing order; another actor's key is a conflict and never returns that order), loads active menu data, rejects unavailable/inactive category/flavor, missing size price, invalid Fruit Tea base, inactive/included-only/free-extra add-ons, and totals that exceed the integer column limit; snapshots prices; inserts order + items + item add-ons; writes `order.created` audit with customer first name, totals, and line snapshots; returns `orderId`. Unique conflict on `idempotency_key` race falls back to returning the same actor's existing order. Missing first name/size/sugar/quantity/over-99/note > 200 are rejected cleanly.
  - `cancelOrder` requires `take_order`; locks the order with `FOR UPDATE`; cancels only `placed` orders (conditional state check); writes `order.cancelled` audit before/after in the same transaction; audit failure rolls back. **Slice 4 reminder:** when `payments` exists, cancel must also require no payment row (current `placed`-only guard; comment marked `shortcut:` in the action).
  - Ownership/scope rules keyed on seeded category name: `Fruit Tea` requires Tea-Based/Water-Based and other categories reject a base (same pattern as Praf sub-group; marked in `ordering/shared.ts`).
- **Read model (`src/lib/ordering/orders.ts`):** `getOrderDetail(orderId)` returns order, items (with current product/category names and product `subGroup` for Praf labeling), snapshot prices, and add-ons; callers must hold `take_order`.
- **UI/navigation:**
  - `/orders/new` (`src/app/(app)/orders/new/page.tsx`, `order-builder.tsx`): mobile-first builder — customer first name once at top, category grid → flavor list → size, sugar, Fruit Tea base (only for Fruit Tea), included add-on shown as **Included free**, paid extras with prices, per-drink note (200 max), quantity (1–99), live per-drink/line preview, Add drink, cart review with Edit/Remove, Subtotal only, Confirm order. **Praf separation (owner-confirmed 2026-12-26):** when Praf is selected, the Flavor step shows two labeled groups — **Cream-Based first (7), then Coffee-Based (5)**; no DB migration needed because `getOrderingMenu()` already returns `subGroup`. Cart lines show the sub-group (for example `Praf · Cream-Based`). Buttons disabled while pending; idempotency key generated per confirmation and reused on retry/connection loss ("No connection. Not saved yet. Check your connection and try again."); cart kept in memory; editing/removing/adding a drink after a failure clears the key.
  - `/orders/[id]` (`page.tsx`, `cancel-order-button.tsx`): shows first name, `Placed · Unpaid` (cancelled shows `Cancelled · Unpaid`), line details with category + Praf sub-group (e.g., `Praf · Cream-Based`) + included/extra add-ons + notes, Subtotal/Discount/Truncation adjustment/Payable, and Cancel order only while `placed`. Non-UUID or missing id → 404.
  - Bottom nav adds **New order** for Owner/Manager/Cashier; `/home` copy and buttons updated (`New order` primary).
- **Security test (`tests/integration/security.test.ts`):** now covers RLS/revoke + Data API block for all **10** app tables (adds `orders`, `order_items`, `item_add_ons`).
- **Tests added:** `tests/unit/ordering.test.ts` (9 tests: pricing math/truncation/discount reuse/invalid inputs + order input validation); `tests/integration/orders.test.ts` (9 tests: IP3-01..06, audit, snapshot immutability, unavailable rejection, idempotency + forced rollback, permissions; IP3-01 asserts Praf `Cheesecake` reads `subGroup = 'cream_based'` and Milk Tea reads `null`); `tests/e2e/orders.spec.ts` (2 tests: Cashier phone order — asserts Praf groups in order `Cream-Based` then `Coffee-Based` with correct flavors in each group — → detail Placed · Unpaid → cancel + DB/audit verification; Barista denied on `/orders/new` and `/orders/[id]`).
- **Docs:** `docs/specifications/menu-and-ordering.md` §5 Praf grouping and §7.3 clarification (paid extras need a price above 0; no free extras); `docs/specifications/ux-flows.md` Flow B Praf grouping; `docs/decisions/008-included-only-add-ons.md` clarification; `docs/PLAN.md`, `docs/TODO.md`, `docs/PROGRESS.md` updated.

### Verified this session — exact commands / results

- Slice 2 before commit: `npm run typecheck` pass; `npm run lint` pass; `npx vitest run tests/unit` 4 files, 72 passed; `npx vitest run tests/integration/menu.test.ts tests/integration/security.test.ts` 2 files, 13 passed; `npm run build` pass.
- Slice 3 migration: `npm run db:generate -- --name orders` created `drizzle/0002_orders.sql`; RLS/revoke appended; `npm run db:migrate` applied to dev (`Migrations applied.`, rerun showed no pending migrations).
- `npm run typecheck` — pass.
- `npm run lint` — pass (0 errors, 0 warnings).
- `npm run build` — pass; routes include `/orders/new` and `/orders/[id]` (both dynamic `ƒ`).
- `npm test` — **9 files, 109 passed, 1 skipped** after the Praf grouping change (the skipped test is the last-active-Owner integration test because the real dev Owner row exists; expected on this dev DB).
- `npx vitest run tests/integration/orders.test.ts tests/integration/security.test.ts` — 2 files, 13 passed.
- Targeted rerun after Praf grouping: `npm run typecheck` pass; `npm run lint` pass; `npx vitest run tests/unit/ordering.test.ts tests/integration/orders.test.ts tests/integration/security.test.ts` — 3 files, 22 passed; `npm run build` pass; `npm test` — 9 files, 109 passed, 1 skipped.
- E2E orders (`tests/e2e/orders.spec.ts`) against production build on port 3100 — **2 passed** (re-run after Praf grouping): Cashier sees Praf flavor groups `Cream-Based` then `Coffee-Based` (Cheesecake/Cookies & Cream under Cream-Based, Mocha/Vanilla Coffee under Coffee-Based, each absent from the other group), creates an order (Grande ₱40 + paid extra ₱5 ×2 = ₱90; included free add-on row price 0; extra row 500; note; `order.created` audit), detail shows Placed · Unpaid and totals, cancels it, DB status `cancelled` + `order.cancelled` audit; Barista sees no New order link and is redirected to `/home?denied=1` on `/orders/new` and `/orders/[id]`. Cleanup removes temp users/menu/orders/audits in `afterAll`.
- **Not run this session:** `tests/e2e/menu.spec.ts` and `tests/e2e/auth.spec.ts` (auth requires freshly seeded Owner env and touches the owner account; real dev Owner exists). No production DB was touched. After owner approval, Slice 3 was committed and pushed 2026-12-26 as **`b02707e feat: add order creation, pricing, and Praf flavor groups (Slice 3)`** (`main -> main`); `.env.local` was never staged.

### Slice 3 acceptance evidence (IP3-01..06)

- **IP3-01** Milk Tea Grande ₱39 + included Pearl free + extra Pearl ₱10 → unit ₱49; Praf includes Whipped Cream free; mixed order subtotal = sum of lines — integration `orders.test.ts` IP3-01 (and E2E DB check).
- **IP3-02** Fruit Tea without base rejected; non-Fruit-Tea base rejected; missing first name, invalid sugar/size/quantity (`1..99`), note > 200, empty items rejected on the server; Fruit Tea with `water_based` snapshotted — integration IP3-02 + unit validation tests.
- **IP3-03** order + items + add-ons written in one transaction with snapshots; later menu price edit leaves old order at ₱30 → new order uses ₱35; inactive flavor, inactive extra, included-only Whipped Cream as extra, free extra rejected — integration IP3-03 tests; force audit failure rolls back all rows.
- **IP3-04** same idempotency key retry returns same order with one order/item/audit row; other actor reusing key gets conflict without seeing the order; forced audit failure rolls back and same key succeeds after — integration IP3-04.
- **IP3-05** Barista denied create/cancel on direct server action calls (redirect `/home?denied=1`); Manager creates; unauthenticated redirects to `/sign-in`; E2E confirms Barista cannot open `/orders/new` or `/orders/[id]` — integration + E2E.
- **IP3-06** cancel only from `placed`; paid/preparing/ready/claimed and already-cancelled rejected without state change or audit; cancel audits actor/before/after; audit failure rolls back; missing/invalid id clean error — integration IP3-06.

### Not done / deferred

- Slice 3 was approved, committed, and pushed 2026-12-26 (`b02707e`).
- Owner manual phone check of `/orders/new`, `/orders/[id]` (`/menu` too) is optional/recommended.
- Slice 4+ (discount/manual payment, barista queue, refunds/remakes, inventory, reports, hardening) remain not started.
- Supabase production project, manual backup/restore procedure + drill, Owner MFA, CI remain deferred as previously agreed.
- Report priority order remains open.

## 1. Confirmed facts and rules (reference only)

| Area | Confirmed |
|---|---|
| Business | BigBrew milk tea shop; **one branch**; **staff-only** system; Owner (off-site), Manager, Cashier, Barista each use their own phone |
| Devices/connectivity | Phones; WiFi at the counter; no offline mode; WiFi-down fallback = manual paper (entered when connected) |
| Menu | 5 categories, 46 flavors, 2 sizes, 8 paid add-ons + included-only Whipped Cream (9 add-on rows; ADR-008), one included add-on per category; "Red Velvet" spelling and Crush Oreo confirmed 2026-12-26; no free extras (paid extras price > 0). Prices baseline 2026-12-25: Milk Tea / Fruit Tea / Ice Coffee / HotBrew ₱29 Medio / ₱39 Grande; Praf ₱49 / ₱59; Owner/Manager can edit in-app |
| Order options | Sugar 25/50/75/100%; Fruit Tea Tea-Based/Water-Based; per-drink note (max 200 chars); quantity 1–99; first name required and asked once per order; Praf flavors shown in the Flavor step as separated groups — **Cream-Based first, then Coffee-Based** (owner-confirmed 2026-12-26; still one Praf category/price/included Whipped Cream) |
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

- **Git:** repository `C:\Users\micha\Downloads\BigBrew_Project` (own repo, `main`), Slice 3 commit **`b02707e feat: add order creation, pricing, and Praf flavor groups (Slice 3)`** pushed to `origin/main` 2026-12-26 (Slice 2 `30928e0`; Slice 1 `29d56ff`; earlier docs/tooling commits `c2a732f`, `7a05a17`, `6140cb5`). Slice 3 files are committed in `b02707e`: schema/migration `0002_orders` + snapshot/journal, `src/db/errors.ts`, `src/lib/ordering/*`, `src/lib/validation.ts`, `src/app/(app)/orders/*`, `src/app/(app)/menu/actions.ts`, `src/app/(app)/layout.tsx`, `src/app/(app)/home/page.tsx`, tests (`ordering.test.ts`, `orders.test.ts`, `security.test.ts`, `orders.spec.ts`), and docs. `.env.local` is ignored and was never staged.
- **Docs status update:** `docs/PLAN.md`, `docs/PROGRESS.md`, and `docs/TODO.md` were updated after the Slice 3 push to mark it approved/committed/pushed (`b02707e`) and set Slice 4 as next; committed and pushed as a follow-up docs commit.
- **Local env names:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` (transaction pooler 6543 + `?sslmode=require`). No secrets are recorded in docs.
- **Development Supabase project:** created 2026-12-25 (`bigbrew-dev`), public signup disabled, automatic RLS/table grants off, Data API on but blocked for app tables via grants + RLS. Migrations `0000` + `0001` + `0002` applied; menu seeded; real dev Owner seeded by owner (owner-reported, not re-checked here).
- **Production Supabase project:** not created (deferred).
- **Hosting/deployment/backups:** not set up (deferred).
- **Test tooling:** installed; browser binaries on this machine only. No CI.

## 3. Documentation changed this session (2026-12-26)

- Slice 2 session: `menu-and-ordering.md`, `data-model.md`, ADR-008, `implementation-plan.md`, `requirements-register.md`, `ux-flows.md`, `README.md`, `PLAN.md`, `TODO.md`, `PROGRESS.md`.
- Slice 3 session: `menu-and-ordering.md` §5 Praf grouping and §7.3 (paid extras price > 0; no free extras), `ux-flows.md` Flow B Praf grouping, ADR-008 note, `PLAN.md` (Gate 6 status + decision row), `TODO.md` (Slice 3 state), `PROGRESS.md`; after the Slice 3 push, `PLAN.md`, `TODO.md`, and `PROGRESS.md` were updated again to record Slice 3 as committed/pushed (`b02707e`) and Slice 4 as next.

## 4. Tests and verification status (cumulative)

- Typecheck, lint, build, unit + integration tests pass on dev (see §0 counts: 9 files, 109 passed, 1 expected skip). E2E menu smoke passed previously; E2E orders (2 tests) passed this session against production build. Slice 1 E2E auth suite passed previously and was not rerun this session.
- Security controls implemented/tested on dev: RLS + revoked grants + Data API block on all 10 app tables, active-profile gating, idle signed cookie, generic sign-in errors, server-side permission checks on all menu and order actions, audit rows for menu changes, order creation, and cancellation without secrets, audit-failure rollback, last-Owner guard, Auth bans on deactivate, secure production cookies, secret scan clean (Slice 1).
- Not verified: real-device shop workflow; production Supabase/Vercel deployment; backup/restore drill; Owner MFA; report priority order; auth E2E rerun after staff-name fix/menu nav changes; menu E2E rerun after Slice 3 nav changes.

## 5. Open questions and blockers

Owner/business:

- Report priority order (not blocking Slice 4).

Before go-live (Gate 8):

- [ ] Create the Supabase Free production project; configure env on Vercel; apply migrations explicitly (never auto-run on build).
- [ ] Write and test the manual encrypted backup + restore procedure (restore drill in Slice 9).
- [ ] Seed production Owner with real values via `npm run seed:owner` env vars (never committed).

Immediate:

- [x] Slice 3 approved, committed and pushed 2026-12-26 (`b02707e`).
- [x] Slice 2 approved and committed/pushed 2026-12-26 (`30928e0`).
- [x] Slice 1 committed and pushed 2026-12-26 (`29d56ff`).
- [x] Real dev Owner seeded (owner-reported 2026-12-26).

## 6. Recommended next task

1. Start **Slice 4 — Senior/PWD discount and manual payment recording** (`docs/implementation-plan.md` §5 Slice 4): read §5 Slice 4, `payments-discounts-refunds.md`, `data-model.md` §6.4, `roles-permissions.md` §3. Reuse `calculateOrderTotals(lines, discountCentavos)` for the 20% discount + truncation. Add `payments`/`discounts` migration with RLS lockdown, atomic discount (recalculate order totals) and manual payment (`status = manual_paid`, amount = payable, `placed → paid`, audit, "manually marked as paid" wording — never "verified"), optional `id_type`/`id_number` only on `discounts` and never in audit/reports/CSV/logs. **Also:** derive the money state in `/orders/[id]` from `payments`/`discounts` (Slice 3 shows `Unpaid` as a marked `shortcut:`), and make `cancelOrder` require no payment row in addition to `placed`.

## 7. Session handoff

### Start here next session

Read `AGENTS.md`, `docs/PLAN.md`, this file, and `docs/TODO.md`. Then open `docs/implementation-plan.md` §5 Slice 4 and the relevant specs. Verify the actual working tree/commit state first — Slice 3 is already committed/pushed (`b02707e`).

### Important context to preserve

- One branch; staff-only; no customer ordering, delivery, rider, courier, or live tracking in scope.
- Payment is manual; label "manually marked as paid"; never claim server payment verification.
- Money in integer centavos; discount first then truncate final total; Net Sales formula above.
- Whipped Cream is included-only for Praf (`is_extra = false`); paid extras require `is_extra = true` AND price > 0 (no free extras); the included add-on per category is attached automatically by the server at order time (ADR-008).
- Orders snapshot category/product/size/base/unit/line prices and add-on prices; later menu edits never change old orders; `getOrderDetail` reads snapshots and shows the current product sub-group label (e.g., Praf · Cream-Based) without snapshotting sub-group.
- Praf flavors stay one category (₱49/₱59, included Whipped Cream) but the order builder shows Flavor separated into two groups — Cream-Based first, then Coffee-Based (owner-confirmed 2026-12-26).
- Order creation and cancellation both write audit rows (`order.created`, `order.cancelled`); Slice 4 must make `cancelOrder` require no payment row.
- Fulfillment state and money/refund state are separate; refunds never overwrite fulfillment history.
- Permissions (full matrix in `src/lib/permissions.ts`): take/cancel order = Owner/Manager/Cashier (`take_order`); Preparing/Ready + remake Done = Barista/Owner; Claimed = Owner/Manager/Cashier; menu/prices = Owner/Manager (`manage_menu` on every menu action); users = Owner only; on the server always.
- Accounts: password min 8, no forced rotation, temp password + forced first change, 8-hour idle timeout, no public signup, Owner MFA deferred.
- Data API lockdown pattern for every new table migration: enable RLS with no permissive policies + revoke all from `anon`, `authenticated`; app DB access is server-only via Drizzle using `DATABASE_URL`.
- Keep `max_pipeline: 1` on the postgres.js client; without it, concurrent queries hang through the Supabase transaction pooler.
- Integration tests use the dev Supabase project only, unique run IDs, and cleanup. Menu/order E2E create/remove their own temporary auth users + menu rows; auth E2E needs a freshly seeded Owner env and restores state. Use fake data only; never real staff/customer data.
- Menu edits audit before/after and are deactivate-only (no delete path); ordering read hides inactive categories/flavors/add-ons.
- Senior/PWD optional `id_type`/`id_number` only on `discounts`; never in audit logs, reports, CSV, or logs.
- Secrets (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, temporary passwords) never go in code, docs, audit data, logs, or commits.
- Do not commit, push, deploy, or run production migrations without explicit approval. Never commit `.env.local`.

### Current verification status

Slice 1, Slice 2, and Slice 3 are committed/pushed (`29d56ff`, `30928e0`, `b02707e`). Slice 3 is implemented and verified on dev per §0 (typecheck, lint, build, 9 Vitest files = 109 passed + 1 expected skip, 2 Playwright order E2E tests passed against production build on port 3100, migration `0002_orders` applied to dev). All later slices and production setup remain unverified/not started.
