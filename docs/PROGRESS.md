# BigBrew — Progress and Session Handoff

- **Last updated:** 2026-12-27
- **Overall status:** Gates 0–5 complete. Gate 6 in progress — **Slice 1 (authentication, roles, staff accounts)** committed/pushed 2026-12-26 (`29d56ff`); **Slice 2 (menu catalog and menu/price management)** approved, committed/pushed 2026-12-26 (`30928e0`); **Slice 3 (order creation and pricing)** approved, committed/pushed 2026-12-26 (`b02707e`); **Slice 4 (Senior/PWD discount and manual payment recording)** implemented and verified on the dev Supabase project 2026-12-26, approved and committed/pushed 2026-12-27 (`6c6493f`).
- **Current SDLC phase:** Gate 6 — Implementation
- **Current task:** Slice 4 committed/pushed; next is Slice 5 (barista queue and fulfillment statuses)

> This is a concise handoff, not a conversation transcript. Update it after every meaningful session. Never invent completed work or test results.

## 0. Completed this session (2026-12-26) — Slice 4: Senior/PWD discount and manual payment recording

### What exists now

- **Schema/migration (`src/db/schema.ts`, `drizzle/0003_discounts_payments.sql`):**
  - Enums: `payment_method` (`cash`, `gcash`), `payment_status` (`manual_paid`), `discount_type` (`senior_pwd`), `senior_pwd_id_type` (`senior`, `pwd`).
  - `payments`: unique `order_id` FK → `orders` RESTRICT, `method`, `amount_centavos >= 0`, `status` default `manual_paid`, `marked_by` FK → `users` RESTRICT, `marked_at`.
  - `discounts`: unique `order_id` FK → `orders` RESTRICT, `type`, `rate_bps` check `= 2000`, `amount_centavos >= 0`, nullable `id_type` (`senior`/`pwd`), nullable `id_number` (check trimmed non-empty and max 64), `applied_by` FK → `users` RESTRICT, `applied_at`.
  - Migration appended RLS enable + `REVOKE ALL ... FROM anon, authenticated` for both tables. **Applied to dev Supabase project** with `npm run db:migrate`; no production DB touched.
- **Pricing/validation (`src/lib/ordering/pricing.ts`, `src/lib/ordering/shared.ts`, `src/lib/validation.ts`):**
  - `SENIOR_PWD_RATE_BPS = 2000`; `calculateSeniorPwdDiscount(subtotalCentavos) = Math.floor(subtotal × 2000 / 10000)` (drops any fractional discount centavo); discount is passed to the existing `calculateOrderTotals(lines, discountCentavos)` so discount applies before truncation.
  - Shared types/constants: `PaymentMethod`, `PAYMENT_METHODS`, `PAYMENT_METHOD_LABELS`, `DiscountIdType`, `DISCOUNT_ID_TYPES`, `DISCOUNT_ID_TYPE_LABELS`, `MoneyState` (`unpaid`/`paid`; refund states come in Slice 6), `MONEY_STATE_LABELS`, `MAX_DISCOUNT_ID_NUMBER_LENGTH = 64`, `OrderDetailPayment`, `OrderDetailDiscount`, `ApplyDiscountInput`, `MarkOrderPaidInput`; `OrderDetail` now carries `moneyState`, `discount`, `payment`.
  - `applyDiscountSchema` (strict object: `orderId` uuid, optional `idType` enum or `''` → null, optional `idNumber` trimmed max 64 or blank → null; rejects client-supplied totals) and `markOrderPaidSchema` (strict object: `orderId` uuid, `method` cash/gcash; rejects client-supplied amount).
- **Server actions (`src/app/(app)/orders/actions.ts`):**
  - `applyDiscount`: requires `apply_discount` on the server; validates input; one transaction locks order `FOR UPDATE`, rejects missing order, existing discount, existing payment, or non-`placed` status; rebuilds line totals from `order_items` snapshots, calls `calculateOrderTotals(lines, calculateSeniorPwdDiscount(order.subtotal_centavos))` and rejects if the snapshot subtotal does not match; inserts `discounts` (optional ID type/number stored only there) + updates `orders` `discount_centavos`/`exact_total_centavos`/`payable_centavos`/`rounding_adjustment_centavos` + writes audit `order.discount_applied` (actor, before/after totals only — **never ID type/number**). Unique conflict falls back to "already has a Senior/PWD discount".
  - `markOrderPaid`: requires `mark_payment` on the server; validates input; one transaction locks order `FOR UPDATE`, rejects missing order, existing payment, cancelled, or non-`placed`; inserts `payments` with `amount_centavos = order.payable_centavos`, `status = 'manual_paid'`, `method`, `marked_by`; conditional update `placed → paid`; writes audit `order.payment_marked` (method, amount, status `manual_paid`, marked_by, fulfillment/money states). Success message: `Payment recorded. Manually marked as paid.` Unique conflict falls back to "already marked as paid".
  - `cancelOrder`: now also rejects when any payment row exists (removed Slice 3 `shortcut:` comment).
- **Read model (`src/lib/ordering/orders.ts`):** `getOrderDetail` joins `payments`/`discounts` with the marking/applying user's name; returns `moneyState` derived from payment existence (`unpaid`/`paid`), `payment`, and `discount` (including optional ID fields for allowed callers only). Callers still must hold `take_order` (Barista denied).
- **Order screen (`src/app/(app)/orders/[id]/page.tsx`, new `order-payment-actions.tsx`):**
  - Header shows fulfillment and money state separately: `Placed · Unpaid`, `Cancelled · Unpaid`, or after payment `Paid · manually marked as paid by {name}`. Payment card shows method, amount, `Manually marked as paid by {name} · {time}`, and `Order sent to barista queue.`
  - Totals show Subtotal, `Senior/PWD 20%` when discounted, Exact total, Truncation adjustment when above 0, Payable.
  - Before payment: discount section. Without a discount, `Apply Senior/PWD discount` opens a confirmation sheet with reminder "Check the physical Senior/PWD ID first", optional `ID type` (`Not recorded`/`Senior`/`PWD`) and optional `ID number` (max 64, trimmed; never blocks the discount; no ID image). After applying, shows `Applied by {name} · {time}`, optional `ID: Senior · {number}` (visible only to `take_order` roles), and disabled `Discount applied`.
  - Mark paid section: big `Cash ₱…` and `GCash ₱…` buttons; GCash reminder copy "Check the GCash screenshot and amount. The system does not verify GCash."; confirmation sheet shows `Mark as paid: {method} ₱… — manually checked by you` + `Confirm payment` / `Cancel`; disabled while pending; errors refresh to current state; connection errors say no connection and not recorded. Wording never says payments are "verified".
  - Cancel order button only while `placed` and unpaid.

### Tests added/changed

- **Unit (`tests/unit/ordering.test.ts`):** 15 tests (was 9). Adds discount math (`₱71.00 → ₱14.20 discount → ₱56.80 exact → ₱56.00 payable, ₱0.80 adjustment`), fractional discount centavo dropped, already-whole and `.99` boundaries, and validation for optional ID fields, invalid ID type/length, strict rejection of client-supplied discount/payment amounts, and Cash/GCash-only methods.
- **Integration (`tests/integration/orders.test.ts`):** 12 tests (was 9). Adds IP4-01..05 coverage: ₱71 order Cash and GCash; atomic discount + audit without ID data; second discount rejected; blank ID fields allowed; Owner/Manager/Cashier allowed and Barista/unauthenticated denied; forced audit failure rolls back discount/totals/audit and retry succeeds; discount rejected when paid/cancelled; payment atomic rollback/retry; duplicate payment rejected for same and other roles; payment amount derived from payable; client-supplied amount rejected; cancelled/prepared-without-payment orders rejected; conditional duplicate prevention; audit row wording and no "verified"; cancel blocked after real payment and after a synthetic placed+payment row. Cleanup removes `payments`/`discounts` before orders/items/users.
- **Security integration (`tests/integration/security.test.ts`):** RLS/revoked-grant and Data API block lists now include `payments` and `discounts` (12 app tables).
- **E2E (`tests/e2e/orders.spec.ts`):** 4 tests (was 2). Existing order-build/cancel and Barista denial tests unchanged; adds discount with Senior ID fields + GCash paid (on a ₱71.00 Medio temp category; asserts `−₱14.20`, `₱56.80`, `−₱0.80`, `₱56.00`, applied-by, ID display only allowed role, DB discount totals/audit without ID number, GCash confirmation copy, `Paid · manually marked as paid by …`, single payment, body has no "verified") and discount with blank ID fields + Cash paid (DB `id_type`/`id_number` null, cash payment, no ID line). Cleanup removes payments/discounts before orders and deletes the temp discount category/product/price rows.

### Verified this session — exact commands / results

- `npm run db:generate -- --name discounts_payments` created `drizzle/0003_discounts_payments.sql`; RLS/revoke appended; `npm run db:migrate` applied to dev (`Migrations applied.`).
- `npm run typecheck` — pass.
- `npm run lint` — pass (0 errors, 0 warnings).
- `npm run build` — pass; routes unchanged (`/orders/[id]`, `/orders/new` dynamic).
- `npx vitest run tests/unit/ordering.test.ts` — 1 file, 15 passed.
- `npx vitest run tests/integration/orders.test.ts` — 1 file, 12 passed (after fixing one test expectation; an earlier concurrent run with `security.test.ts` hit a transient 10s `beforeAll` timeout, rerun alone passed).
- `npm test` — **9 files, 118 passed, 1 skipped** (expected last-active-Owner integration test on the real dev DB).
- E2E orders against production build served on port 3100 (`npm run build`, `npm run start -- -p 3100`): `$env:PLAYWRIGHT_BASE_URL='http://localhost:3100'; npx playwright test tests/e2e/orders.spec.ts` — **4 passed** (39.0s). Server stopped afterward.
- **Not run this session:** `tests/e2e/auth.spec.ts` (needs freshly seeded Owner env), `tests/e2e/menu.spec.ts` (not rerun), no production DB touched.

### Slice 4 acceptance evidence (IP4-01..05)

- **IP4-01:** ₱71.00 order with Senior/PWD → discount ₱14.20, exact ₱56.80, truncation ₱0.80, payable ₱56.00; same totals for Cash and GCash — unit + integration `orders.test.ts` IP4-01 + E2E.
- **IP4-02:** Discount writes discount row + order totals + audit atomically; second discount rejected; blank/omitted ID fields succeed; optional ID type/number stored only on `discounts` and absent from audit JSON; forced audit failure rolls back; Barista denied, Cashier/Manager/Owner allowed — unit + integration IP4-02 + E2E (both with ID fields and blank).
- **IP4-03:** Marking paid writes payment (method, amount = payable, marked_by, marked_at) + `placed → paid` + audit atomically; forced audit failure rolls back all three; retry succeeds once; duplicate attempt creates no second payment — integration IP4-03 + E2E.
- **IP4-04:** GCash payment labelled `manually marked as paid`; "verified" never appears for payments (audit, UI, messages) — integration + E2E assertions.
- **IP4-05:** Client amount mismatch rejected, cancelled/already-paid/non-placed states rejected cleanly; cancel blocked when any payment row exists — integration + unit schema strictness tests.

### Not done / deferred

- Slice 4 is committed/pushed on `main` as `6c6493f` (2026-12-27).
- Slice 5+ (barista queue and fulfillment statuses, refunds/remakes, inventory, reports, hardening) not started.
- Owner manual phone check of `/orders/new`, `/orders/[id]`, `/menu` remains optional/recommended.
- Supabase production project, manual backup/restore procedure + drill, Owner MFA, CI remain deferred as previously agreed.
- Report priority order remains open.

## 1. Confirmed facts and rules (reference only)

| Area | Confirmed |
|---|---|
| Business | BigBrew milk tea shop; **one branch**; **staff-only** system; Owner (off-site), Manager, Cashier, Barista each use their own phone |
| Devices/connectivity | Phones; WiFi at the counter; no offline mode; WiFi-down fallback = manual paper (entered when connected) |
| Menu | 5 categories, 46 flavors, 2 sizes, 8 paid add-ons + included-only Whipped Cream (9 add-on rows; ADR-008), one included add-on per category; "Red Velvet" spelling and Crush Oreo confirmed 2026-12-26; no free extras (paid extras price > 0). Prices baseline 2026-12-25: Milk Tea / Fruit Tea / Ice Coffee / HotBrew ₱29 Medio / ₱39 Grande; Praf ₱49 / ₱59; Owner/Manager can edit in-app |
| Order options | Sugar 25/50/75/100%; Fruit Tea Tea-Based/Water-Based; per-drink note (max 200 chars); quantity 1–99; first name required and asked once per order; Praf flavors shown in the Flavor step as separated groups — **Cream-Based first, then Coffee-Based** (owner-confirmed 2026-12-26) |
| Payment | Cash + GCash static QR; cashier visually checks the screenshot; **manual** ("manually marked as paid"); no server payment verification; never say "verified" |
| Discount | Senior/PWD 20% on whole order incl. add-ons; Cashier/Manager/Owner applies after ID check; optional `discounts.id_type`/`id_number` stored only on `discounts`; never in audit logs/reports/CSV/logs; no ID image; discount applies with or without ID fields; no stacking |
| Money | Integer centavos; discount first, then truncate final total; store exact_total, payable, rounding_adjustment; discount = `floor(subtotal × 2000 / 10000)` (fractional discount centavo dropped) |
| Order state | Fulfillment: Placed → Paid → Preparing → Ready → Claimed; Cancelled before payment. Money/refund state separate and derived: Unpaid, Paid, Partially Refunded, Refunded |
| Refund/remake | Per drink (unit); partial refund = truncated discounted drink price; final refund completing full refund = `payable − already refunded`, remainder on last refund line (can exceed ₱1); cash only; after Claimed needs Manager/Owner; remake default remedy, `Pending → Done` by Barista/Owner; per-task qty `1..ordered qty`, no cumulative cap |
| Accounts/session | Password min 8, no forced rotation; Owner temp password + forced first change; 8-hour idle timeout + sign out at shift end; no public signup; Owner MFA deferred |
| Inventory | Ingredient-level manual movements; whole integer units; negative stock blocked; free-text reasons (required except Stock In); no fixed count schedule; no auto-deduct; no cost tracking |
| Reports | Sales summary, Top 5 in selected period, peak times, top category, low/out of stock, stock log; CSV/print; **no profit**; **Net Sales = Gross Sales − Discounts − Truncation − Refunds** |
| Retention | Keep all records in v1; no auto-delete/archive |
| Stack | Next.js + TypeScript + Tailwind + Supabase Auth + PostgreSQL (Supabase Free) + Drizzle ORM; modular monolith; Vercel Hobby when deployed |
| Backups | Manual encrypted SQL file in Owner's cloud drive with 2FA + restricted access; weekly + before migrations/major deploys; restore drill before go-live |

## 2. Repository and implementation state

- **Git:** repository `C:\Users\micha\Downloads\BigBrew_Project` (own repo, `main`), last pushed commit `6c6493f` (Slice 4 feature commit; Slice 3 `b02707e`; Slice 2 `30928e0`; Slice 1 `29d56ff`; earlier `c2a732f`, `7a05a17`, `6140cb5`).
- **Working tree:** clean after the Slice 4 commit (`6c6493f`) and its docs status update. Slice 4 changed `src/db/schema.ts`, `src/lib/ordering/pricing.ts`, `src/lib/ordering/shared.ts`, `src/lib/ordering/orders.ts`, `src/lib/validation.ts`, `src/app/(app)/orders/actions.ts`, `src/app/(app)/orders/[id]/page.tsx`, tests (`tests/unit/ordering.test.ts`, `tests/integration/orders.test.ts`, `tests/integration/security.test.ts`, `tests/e2e/orders.spec.ts`), `drizzle/meta/_journal.json`; added `drizzle/0003_discounts_payments.sql`, `drizzle/meta/0003_snapshot.json`, `src/app/(app)/orders/[id]/order-payment-actions.tsx`; plus docs (`docs/PROGRESS.md`, `docs/TODO.md`, `docs/PLAN.md`). `.env.local` is ignored and was never staged.
- **Docs status update:** Slice 4 approved, committed and pushed 2026-12-27 (`6c6493f`); Slice 5 is next.
- **Local env names:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` (transaction pooler 6543 + `?sslmode=require`). No secrets are recorded in docs.
- **Development Supabase project:** created 2026-12-25 (`bigbrew-dev`), public signup disabled, automatic RLS/table grants off, Data API on but blocked for app tables via grants + RLS. Migrations `0000` + `0001` + `0002` + `0003_discounts_payments` applied; menu seeded; real dev Owner seeded by owner (owner-reported, not re-checked here).
- **Production Supabase project:** not created (deferred).
- **Hosting/deployment/backups:** not set up (deferred).
- **Test tooling:** installed; browser binaries on this machine only. No CI.

## 3. Documentation changed this session (2026-12-26)

- `docs/PROGRESS.md`, `docs/TODO.md`, and `docs/PLAN.md` status (Gate 6/Slice 4 implemented, verified on dev, approved, committed/pushed as `6c6493f`). No specification or ADR change was needed for Slice 4.

## 4. Tests and verification status (cumulative)

- Typecheck, lint, build, unit + integration tests pass on dev: `npm test` — 9 files, 118 passed, 1 expected skip. E2E orders — 4 passed against production build on port 3100. E2E menu/auth were not rerun this session.
- Security controls implemented/tested on dev: RLS + revoked grants + Data API block on all 12 app tables (adds `payments`, `discounts`), active-profile gating, idle signed cookie, generic sign-in errors, server-side permission + state checks on menu/order/discount/payment actions, audit rows for menu changes, order creation, cancellation, discount, and payment without secrets/ID numbers, audit-failure rollback, unique order payment/discount, last-Owner guard, Auth bans on deactivate, secure production cookies, secret scan clean (Slice 1).
- Not verified: real-device shop workflow; production Supabase/Vercel deployment; backup/restore drill; Owner MFA; report priority order; auth/menu E2E reruns after later nav changes; ID-number digits-only and first-name letter validation (owner question raised 2026-12-27; not implemented).

## 5. Open questions and blockers

Owner/business:

- Report priority order (not blocking Slice 5).
- Confirm exact validation rules raised 2026-12-27: should Senior/PWD ID number be digits-only (and what min/max length), and should customer first name require at least 2 letters with no digits? Current specs only require trimmed non-empty (`id_number` max 64; `customer_first_name` max 100 in app validation).

Before go-live (Gate 8):

- [ ] Create the Supabase Free production project; configure env on Vercel; apply migrations explicitly (never auto-run on build).
- [ ] Write and test the manual encrypted backup + restore procedure (restore drill in Slice 9).
- [ ] Seed production Owner with real values via `npm run seed:owner` env vars (never committed).

Immediate:

- [x] Slice 4 approved, committed and pushed 2026-12-27 (`6c6493f`).
- [x] Slice 3 approved, committed and pushed 2026-12-26 (`b02707e`).
- [x] Slice 2 approved and committed/pushed 2026-12-26 (`30928e0`).
- [x] Slice 1 committed and pushed 2026-12-26 (`29d56ff`).
- [x] Real dev Owner seeded (owner-reported 2026-12-26).

## 6. Recommended next task

1. Start **Slice 5 — Barista queue and fulfillment statuses** (`docs/implementation-plan.md` §5 Slice 5; `ux-flows.md` §7; `roles-permissions.md` §3): queue queries (Paid → Preparing → Ready, Barista projection omits prices/discounts/payment/reports/audit), server actions `paid → preparing` and `preparing → ready` (Barista/Owner only) and `ready → claimed` (Owner/Manager/Cashier), conditional updates with conflict refresh, audit status changes, queue/detail mobile UI. Keep money state derived in the read model. Later Slice 6 refunds will exclude fully refunded orders from the queue and block claiming them.

## 7. Session handoff

### Start here next session

Read `AGENTS.md`, `docs/PLAN.md`, this file, and `docs/TODO.md`. Verify the working tree/commit state first — Slice 4 is committed/pushed as `6c6493f`. Then open `docs/implementation-plan.md` §5 Slice 5 and the relevant specs.

### Important context to preserve

- One branch; staff-only; no customer ordering, delivery, rider, courier, or live tracking in scope.
- Payment is manual; label "manually marked as paid"; never claim server payment verification.
- Money in integer centavos; discount first then truncate final total; Net Sales = Gross Sales − Discounts − Truncation − Refunds. Senior/PWD discount = 20% of whole order incl. paid add-ons; optional `id_type`/`id_number` only on `discounts`, never audit/reports/CSV/logs.
- Orders snapshot category/product/size/base/unit/line prices and add-on prices; later menu edits never change old orders; discount/payment reads join names for display.
- Praf flavors stay one category (₱49/₱59, included Whipped Cream); order builder shows Cream-Based first, then Coffee-Based (owner-confirmed 2026-12-26).
- Fulfillment state and derived money state are separate (`moneyState` currently `unpaid`/`paid`; refund states added in Slice 6); refunds never overwrite fulfillment history.
- Permissions (full matrix in `src/lib/permissions.ts`): take_order/mark_payment/apply_discount/approve_refund(no cashier)/record_remake = Owner/Manager/Cashier per matrix; Preparing/Ready + remake Done = Barista/Owner; Claimed = Owner/Manager/Cashier; menu/prices = Owner/Manager; users = Owner only; on the server always.
- Data API lockdown pattern for every new table migration: enable RLS with no permissive policies + revoke all from `anon`, `authenticated`; app DB access is server-only via Drizzle using `DATABASE_URL`.
- Keep `max_pipeline: 1` on the postgres.js client; without it, concurrent queries hang through the Supabase transaction pooler.
- Integration tests use the dev Supabase project only, unique run IDs, and cleanup; E2E creates/removes its own temporary auth users, menu rows, payments, discounts, and orders. Use fake data only; never real staff/customer data.
- Menu edits audit before/after and are deactivate-only (no delete path); ordering read hides inactive categories/flavors/add-ons.
- Secrets (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, temporary passwords) and ID numbers never go in code, docs, audit data, logs, or commits.
- Do not commit, push, deploy, or run production migrations without explicit approval. Never commit `.env.local`.

### Current verification status

Slices 1–4 are committed/pushed (`29d56ff`, `30928e0`, `b02707e`, `6c6493f`). Slice 4 is implemented and verified on dev per §0 (typecheck, lint, build pass; migration `0003_discounts_payments` applied to dev; `npm test` 9 files = 118 passed + 1 expected skip; 4 Playwright order E2E tests passed against production build on port 3100). All later slices and production setup remain unverified/not started.
