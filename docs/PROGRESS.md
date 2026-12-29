# BigBrew — Progress and Session Handoff

- **Last updated:** 2026-12-28
- **Overall status:** Gates 0–5 complete. Gate 6 in progress — **Slice 1 (authentication, roles, staff accounts)** committed/pushed 2026-12-26 (`29d56ff`); **Slice 2 (menu catalog and menu/price management)** approved, committed/pushed 2026-12-26 (`30928e0`); **Slice 3 (order creation and pricing)** approved, committed/pushed 2026-12-26 (`b02707e`); **Slice 4 (Senior/PWD discount and manual payment recording)** implemented and verified on the dev Supabase project 2026-12-26, approved and committed/pushed 2026-12-27 (`6c6493f`); **ADR-009 order input validation hardening** implemented, verified, committed/pushed 2026-12-27 (`39de4b2`); **Slice 5 (Barista queue and fulfillment statuses)** implemented, verified, approved, committed/pushed 2026-12-27 (`51501b2`); **Slice 6 (Refund and remake handling)** implemented, verified on the dev Supabase project, approved, committed/pushed 2026-12-28 (`911438e`); **Orders history page (BB-FR-010)** implemented, verified on the dev Supabase project, approved, committed and pushed 2026-12-28; **same-day refund/remake window (BR-REF-013)** implemented, verified on the dev Supabase project, approved, committed and pushed 2026-12-28 (`e1d3f75`).
- **Current SDLC phase:** Gate 6 — Implementation
- **Current task:** Same-day refund/remake window (BR-REF-013) approved, committed and pushed 2026-12-28 (`e1d3f75`); next is Slice 7 — Ingredient inventory, stock movements, low stock, stock log.

> This is a concise handoff, not a conversation transcript. Update it after every meaningful session. Never invent completed work or test results.

## 0. Completed this session (2026-12-28) — Same-day refund/remake window (BR-REF-013)

### What exists now

- **Rule (owner-approved 2026-12-28; ADR-004 amendment; BR-REF-013):** refunds and remakes can only be recorded on the same Asia/Manila calendar day as the payment (`payments.marked_at`, fixed UTC+8, no DST). Applies to both remedies and all roles, with no override. Rejections write no refund, refund line, remake, or audit row. Idempotent retries of already-recorded requests return the recorded result even after midnight; a Pending remake recorded on the payment day can still be marked Done after midnight.
- **Shared helper/constant (`src/lib/ordering/order-history.ts`, `src/lib/ordering/shared.ts`):** `isSameManilaDay(instant, now = new Date())` reuses `todayInManila`; `REMEDY_WINDOW_ERROR = 'Refunds and remakes are only allowed on the day the order was paid (Asia/Manila).'`.
- **Server actions (`src/app/(app)/orders/refund-actions.ts`):** `recordRemake` and `approveRefund` now select `payments.markedAt` and return `REMEDY_WINDOW_ERROR` when it is not the same Manila day as today. The check runs after the paid-order check and before any allocation/insert/audit; the idempotency lookup stays first so retries work across midnight. `completeRemake` is unchanged.
- **Order detail UI (`src/app/(app)/orders/[id]/page.tsx`, `order-refund-remake.tsx`):** computes `remedyOpen = isSameManilaDay(order.payment.markedAt)` and passes it to `OrderRefundRemake`; when closed, the Refund / remake section shows the message instead of the drink list and remedy buttons. Order details/payment/refund/remake history remain visible.
- **Tests:** `tests/unit/order-history.test.ts` adds a Manila same-day boundary test (7 tests total); `tests/integration/orders.test.ts` adds BR-REF-013 (old payment day rejects refund and remake with no rows/audit; same payment day still allows both; same-key retries after midnight still return the recorded result; new requests next day rejected); `tests/e2e/orders.spec.ts` adds a closed-window test (backdated `payments.marked_at`; Cashier and Manager see the message and no Refund / remake buttons).

### Verified this session — exact commands / results

- `npm run typecheck` — pass.
- `npm run lint` — pass.
- `npm run build` — pass (`/orders/[id]` route compiled; no route change).
- `npx vitest run tests/unit/order-history.test.ts` — **7 passed** (was 6).
- `npx vitest run tests/integration/orders.test.ts -t "BR-REF-013"` — **1 passed** (18 skipped; run before the test title was corrected from BR-REF-011 to BR-REF-013).
- `npx vitest run tests/integration/orders.test.ts` — **19 passed** (136.15s; includes BR-REF-013 after the title fix).
- E2E against production build on port 3100: `$env:PLAYWRIGHT_BASE_URL='http://localhost:3100'; npx playwright test tests/e2e/orders.spec.ts` — **9 passed** (2.5m). Server stopped afterward. `tests/e2e/auth.spec.ts` and `tests/e2e/menu.spec.ts` not rerun.

### Not done / pending

- No database migration and no new dependency.
- The 2 pre-existing cosmetic edits (`scripts/migrate.ts`, `src/lib/ordering/pricing.ts`) remain unstaged in the working tree.
- Slice 7+ and production setup not started.

## 0.1 Historical record (2026-12-28) — Orders history page (BB-FR-010)

### What exists now

- **Scope:** approved requirement BB-FR-010 (Sales history and transaction lookup) — paid orders only (unpaid/cancelled excluded), default today in Asia/Manila, date range (`From`/`To`, `YYYY-MM-DD`) and optional customer first-name search, newest first, `Open order` link. No DB migration, no new dependency; `PLAN.md` and specs updated 2026-12-28 to record the approved paid-only scope and filters.
- **Manila date helpers (`src/lib/ordering/order-history.ts`):** `isValidManilaDate`, `todayInManila`, `manilaDayStartUtc` (UTC+8, no DST), `resolveOrderHistoryFilter` — defaults omitted/blank dates to today, trims/caps search at 100 chars, rejects impossible/malformed dates and `To < From` with clear errors, returns UTC range `[startUtc, endExclusiveUtc)`.
- **Read model (`src/lib/ordering/orders.ts`, types in `shared.ts`):** `getOrdersForHistory({ startUtc, endExclusiveUtc, firstName? })` joins `payments` (paid orders only), filters by Manila range and escaped case-insensitive first-name `ILIKE`, newest first, computes derived `moneyState` and `refundedCentavos` from refunds, item summary `{ productName, quantity }`; never loads discount/ID or payment details.
- **Page + nav (`src/app/(app)/orders/page.tsx` new, `src/app/(app)/layout.tsx`, `src/app/(app)/home/page.tsx`):** `/orders` requires `take_order` (Owner/Manager/Cashier; Barista redirected to `/home?denied=1`), GET filter form (`From`, `To`, `Customer first name`, `Apply`), cards show customer name, Manila date/time, status (`Paid`, `Paid · Partially Refunded`, `Claimed · Refunded`, …), `Payable ₱…` (+ `· Refunded ₱…` when refunded), item summary, `Open order` link; empty state `No paid orders found for this date range.`; `Orders` nav link + Home button for `take_order` roles; bottom nav text adjusted for 6 items on mobile; stale Home copy updated.
- **Tests:** new `tests/unit/order-history.test.ts` (6 tests — UTC+8 day windows, invalid/impossible dates, UTC boundary today, defaults/range, array/trim/cap, errors); `tests/integration/orders.test.ts` adds BB-FR-010 test (paid only, unpaid/cancelled excluded, Manila midnight boundary, case-insensitive/partial/escaped name search, no ID data, refunded order stays with derived state); `tests/e2e/orders.spec.ts` adds history flow (Cashier pays → moves to New order → Orders today → name filter → empty/date-range/inverted-range checks → Manager opens from history and refunds → `Paid · Refunded` + refunded amount shown) and Barista denied `/orders`.

### Verified this session — exact commands / results

- `npm run typecheck` — pass.
- `npm run lint` — pass.
- `npm run build` — pass (adds `/orders` route).
- `npx vitest run tests/unit/order-history.test.ts` — **6 passed**; full unit suite `npx vitest run tests/unit` — **7 files, 109 passed**.
- `npx vitest run tests/integration/orders.test.ts -t "BB-FR-010"` — **1 passed** (17 skipped by filter).
- `npx vitest run tests/integration/orders.test.ts` — **18 passed** (137.93s; a combined run with the unit file hit the transient dev-Supabase 10s `beforeAll` `seedMenu` hook timeout, then passed alone).
- E2E against production build on port 3100: `$env:PLAYWRIGHT_BASE_URL='http://localhost:3100'; npx playwright test tests/e2e/orders.spec.ts` — **8 passed** (2.3m). `tests/e2e/auth.spec.ts` and `menu.spec.ts` not rerun.

### Not done / pending

- Orders history page (BB-FR-010) approved, committed and pushed 2026-12-28. No pagination in v1 (approved; risk noted for very large ranges).
- The 2 pre-existing cosmetic edits (`scripts/migrate.ts`, `src/lib/ordering/pricing.ts`) remain unstaged in the working tree.

## 0.2 Historical record (2026-12-28) — Slice 6: Refund and remake handling

### What exists now

- **Schema/migration (`src/db/schema.ts`, `drizzle/0005_refunds_remakes.sql`):**
  - Enums `refund_method` (`cash`) and `remake_status` (`pending`, `done`).
  - `refunds`: unique `idempotency_key`, `order_id` FK → `orders` RESTRICT, `amount_centavos > 0`, non-empty `reason`, `approved_by` FK → `users` RESTRICT, `method` default `cash`, `created_at`; indexes on `order_id`, `created_at`.
  - `refund_lines`: `refund_id` FK → `refunds` RESTRICT, `order_item_id` FK → `order_items` RESTRICT, `quantity >= 1`, `amount_centavos >= 0`, unique `(refund_id, order_item_id)`; indexes on `refund_id`, `order_item_id`.
  - `remakes`: unique `idempotency_key`, `order_item_id` FK → `order_items` RESTRICT, `quantity >= 1`, non-empty `reason`, `status` default `pending`, `recorded_by` FK → `users` RESTRICT, `recorded_at`, nullable `completed_by` (FK → `users` RESTRICT) / `completed_at`, check `pending ⇔ both null` and `done ⇔ both not null`; indexes `(status, recorded_at)`, `order_item_id`.
  - Migration appended RLS enable + `REVOKE ALL ... FROM anon, authenticated` for all 3 tables. **Applied to dev Supabase project only** via `npm run db:migrate`; no production DB touched.
- **Refund math and shared types (`src/lib/ordering/refunds.ts`, `src/lib/ordering/shared.ts`, `src/lib/validation.ts`):**
  - `discountedUnitRefundCentavos(unitPriceCentavos, discountRateBps)` = discounted per-drink price truncated to whole pesos (`floor(floor(unitPrice × (10000 − bps) / 10000) / 100) × 100`).
  - `allocateRefund(...)`: per-drink refund; caps at remaining unrefunded quantity; partial amount = truncated discounted unit price × quantity; when the request makes every item fully refunded it sets the refund amount to `payable − alreadyRefunded` so total refunds equal `orders.payable_centavos`, putting any remainder above truncated lines on the last `refund_lines.amount_centavos` of that refund. Example: 3 × ₱31.00 with Senior/PWD 20% → payable ₱74.00; refunds ₱24.00, ₱24.00, ₱26.00. Multi-drink remainder can exceed ₱1; remainder non-negative checked.
  - `deriveMoneyState({ hasPayment, refundedCentavos, payableCentavos })` → `unpaid` / `paid` / `partially_refunded` / `refunded`; never stored on `orders`, never changes `fulfillment_status`.
  - Shared types/labels: `MoneyState` + refund labels, `RefundMethod` (`cash`), `RemakeStatus`, `OrderDetailRefund`/`OrderDetailRefundLine`, `OrderDetailRemake`, `refundedQuantity` on `OrderDetailItem` and `QueueOrderItem`, `QueueRemake`, input types, `MAX_REASON_LENGTH = 500`.
  - Strict Zod schemas: `recordRemakeSchema` (`idempotencyKey` uuid, `orderItemId` uuid, `quantity` int ≥ 1, `reason` trimmed non-empty ≤ 500), `completeRemakeSchema` (`remakeId` uuid), `approveRefundSchema` (`idempotencyKey`, `orderId`, `orderItemId`, `quantity`, `reason`); unknown fields (e.g. client amounts/method) rejected.
- **Server actions (`src/app/(app)/orders/refund-actions.ts`):**
  - `recordRemake`: requires `record_remake` (Owner/Manager/Cashier); idempotent retry by same actor returns "Remake already recorded."; requires existing item + payment (paid orders only); rejects `quantity > order_items.quantity`; inserts `pending` remake (multiple remakes per item allowed; per-task quantity `1..ordered`); writes audit `order.remake_recorded` (`money_moved: false`, no price fields); revalidates `/queue` and `/orders/[id]`.
  - `completeRemake`: requires `complete_remake` (Barista/Owner); locks remake row `FOR UPDATE`; rejects non-pending (`This remake is already marked Done. Refresh and try again.`); one-way update to `done` with `completed_by`/`completed_at`; audit `order.remake_completed`; no money/stock rows.
  - `approveRefund`: requires `approve_refund` (Manager/Owner); validates strict input; one transaction locks order `FOR UPDATE` and item rows `FOR UPDATE`; rejects orders without payment; rebuilds already-refunded quantities/amounts from `refund_lines` joined to `refunds`; calls `allocateRefund`; inserts `refunds` (`method: 'cash'` always, even for GCash-paid orders) + `refund_lines`; writes audit `order.refund_approved` with before/after derived money state and amounts (no Senior/PWD ID data); idempotent duplicate key handled (same actor returns "Refund already recorded.", other actor rejected); audit failure rolls everything back; revalidates `/queue` and `/orders/[id]`.
  - `advanceOrderStatus` (`src/app/(app)/queue/actions.ts`) now rejects advancing a fully refunded order (e.g. `This order is fully refunded and cannot be marked Claimed.`).
- **Read models (`src/lib/ordering/orders.ts`):**
  - `getOrderDetail`: loads `refunds` (with approver name + lines) and `remakes` (with recorded-by/completed-by names), `refundedCentavos`, derived `moneyState`, per-item `refundedQuantity`; totals and fulfillment status stay as stored.
  - `getQueueOrders`: excludes fully refunded orders (`sum(refunds) >= payable`) and adds per-item `refundedQuantity` (no prices/payment/discount); removed Slice 5 `shortcut:` comment.
  - `getPendingRemakes`: pending remakes across all orders (including `claimed` orders) with order id, first name, drink name/size, remake quantity, reason, time; **no prices, discounts, or payment data**.
- **UI:**
  - Order detail (`src/app/(app)/orders/[id]/page.tsx`, new `order-refund-remake.tsx`): header shows combined status e.g. `Claimed · Partially Refunded` / `Paid · Refunded`; refunded item count marked `Refunded: x of y`; payment card shows `Refunded in cash: ₱… of ₱…`; for paid orders a `Refund / remake` section lists drinks with remaining count, opens a sheet with units stepper, remedy radio (`Remake (Recommended)`; `Cash refund (Exceptional)` visible only to Manager/Owner with remaining units), required reason, live refund preview incl. full-refund completion notice, confirmation step (shows amount/reason/actor), keeps inputs on connection loss, generates idempotency key on open; history sections list refunds (amount, Cash, approver, time, reason, lines) and remakes (quantity, drink, Pending/Done, recorded/done by, reason). Cashier can record remake but not choose refund.
  - Queue (`src/app/(app)/queue/page.tsx`, new `remake-action-button.tsx`): `Pending remakes (n)` section above order sections; card shows drink/size/quantity, reason, customer first name, time, no prices; `Mark remake done` (Barista/Owner only) with confirmation; partially refunded drinks show `Refunded: x of y`, fully refunded lines struck through, drink count excludes refunded quantities.
- **Tests:**
  - New unit file `tests/unit/refunds.test.ts`: 10 tests — truncation, IP6-01 partial, IP6-02 full-refund payable example, multi-drink remainder above ₱1, no-discount/sub-peso truncation, rejections (over qty, unknown item, fully refunded, invalid qty), full sequence sum equals payable, derived money states, role matrix, strict validation.
  - Integration `tests/integration/orders.test.ts`: updated imports/cleanup (`refund_lines`, `remakes`, `refunds` removed before items/orders/users), existing queue assertion adds `refundedQuantity`, new tests cover IP6-01..07: partial → full lifecycle with GCash→cash method, status preserved when claimed, permissions, idempotency, validation, audit without ID number, audit-failure rollback; fully refunded/ready order leaves queue and claim blocked; concurrent refund race yields exactly one winner; remake paid-only, role rules, cap, pending visible while claimed, one-way completion, idempotency, multiple remakes, audit rollback, minimized projections.
  - Security `tests/integration/security.test.ts`: RLS/revoked grants and Data API block lists include `refunds`, `refund_lines`, `remakes` (15 app tables).
  - E2E `tests/e2e/orders.spec.ts`: adds a temporary Manager user; 7 tests now — new `Cashier records a remake; Barista marks it Done from the queue` (UI + DB) and `Manager approves partial then full cash refund on a GCash-paid order` (2 × ₱71 Senior/PWD → ₱113.00 payable; ₱56.00 then ₱57.00; statuses `Paid · Partially Refunded` / `Paid · Refunded`; refunds table/line checks, payment still GCash, order leaves queue); cleanup removes `refund_lines`, `remakes`, `refunds` before items/orders/users.

### Verified this session — exact commands / results

- `npm run typecheck` — pass.
- `npm run lint` — pass.
- `npm run build` — pass.
- `npm run db:generate -- --name refunds_remakes` — created `drizzle/0005_refunds_remakes.sql`; appended RLS/revoke; `npm run db:migrate` — `Migrations applied.` on dev only.
- `npx vitest run tests/unit/refunds.test.ts` — **10 passed**.
- `npx vitest run tests/unit/refunds.test.ts tests/integration/orders.test.ts tests/integration/security.test.ts` — **3 files, 31 passed**.
- `npm test` — full parallel runs hit 10s hook timeouts on dev Supabase `seedMenu`/cleanup hooks (`tests/integration/orders.test.ts` first run: all other 9 files passed; second run and `npx vitest run --no-file-parallelism`: `menu.test.ts` and `orders.test.ts` beforeAll/afterAll timed out; same transient dev-pooler issue seen in Slice 5, no test assertion failed). Targeted rerun `npx vitest run tests/integration/orders.test.ts` — **17 passed** (227s, dev DB was slow). The 31 targeted tests (10 unit + 17 orders integration + 4 security) all passed.
- E2E against production build on port 3100: `$env:PLAYWRIGHT_BASE_URL='http://localhost:3100'; npx playwright test tests/e2e/orders.spec.ts` — **7 passed** (1.8m).
- `tests/e2e/auth.spec.ts` and `tests/e2e/menu.spec.ts` not rerun this session.

### Not done / pending

- Slice 6 approved, committed and pushed 2026-12-28 as `911438e` (docs status commit follows).
- Working tree still contains the 2 pre-existing cosmetic edits in `scripts/migrate.ts` and `src/lib/ordering/pricing.ts`, left untouched and unstaged.
- Slice 7+ and production setup not started.

## 0.3 Historical record (2026-12-27) — Slice 5: Barista queue and fulfillment statuses

### What exists now

- **Shared rules (`src/lib/ordering/shared.ts`, `src/lib/validation.ts`):**
  - Strict fulfillment transition table `ORDER_STATUS_TRANSITIONS` + `canTransitionOrderStatus(from, to)` (`placed → paid`, `placed → cancelled`, `paid → preparing`, `preparing → ready`, `ready → claimed`; no skips/backwards/repeats).
  - Queue action metadata `ORDER_STATUS_ACTIONS` (`preparing`, `ready`, `claimed`), `ORDER_STATUS_ACTION_FROM`, `ORDER_STATUS_ACTION_LABELS`, `QUEUE_STATUSES`, `QueueOrder`/`QueueOrderItem`/`QueueOrderAddOn` minimized projection types, `AdvanceOrderStatusInput`.
  - `advanceOrderStatusSchema` (strict object: `orderId` uuid, `status` enum `preparing|ready|claimed`; rejects extra/unknown fields).
- **Queue read model (`src/lib/ordering/orders.ts`):**
  - `getQueueOrders()` returns only `paid`, `preparing`, `ready` orders ordered Paid → Preparing → Ready then oldest first.
  - Projection selects only id, first name, fulfillment status, time, drink name/category/size/sugar/Fruit Tea base/note/quantity, and add-on names + included flag. It never selects price, total, discount, payment, or audit fields; caller must hold `view_queue`.
  - Comment marks Slice 6 extension: exclude fully refunded orders once refunds exist.
- **Server action (`src/app/(app)/queue/actions.ts`):**
  - `advanceOrderStatus({ orderId, status })`: server permission check (`mark_preparing_ready` for `preparing`/`ready`; `mark_claimed` for `claimed`), strict validation, one transaction with order row locked `FOR UPDATE`, strict previous-status check, conditional status update, audit `order.status_changed` with `beforeData`/`afterData` fulfillment statuses, revalidates `/queue` and `/orders/[id]`.
  - Conflicts/invalid transitions return a clear refresh message (e.g. `This order is Preparing, not Paid. Refresh and try again.`) and write nothing; audit failure rolls back the status change.
- **UI (`src/app/(app)/queue/page.tsx`, `queue-action-button.tsx`, `refresh-queue-button.tsx`; layout/home):**
  - New `/queue` page for all roles with `view_queue`: "Barista Queue" heading, Refresh button, Paid/Preparing/Ready sections, empty state "No pending orders.", mobile cards showing first name, drink count, time, drinks with options/add-ons/notes, and **no prices, discounts, or payment details** for anyone.
  - Status buttons: `Start preparing` (Paid), `Mark ready` (Preparing) shown only for Barista/Owner; `Mark claimed` (Ready) shown only for Owner/Manager/Cashier. Buttons show `Updating...`, disable while pending, and surface conflict/no-connection messages.
  - `Queue` link added to main nav and home page for all roles; home copy updated. Existing full order detail route still requires `take_order` (Barista denied).
- **Tests:**
  - Unit (`tests/unit/ordering.test.ts`): transition table exhaustive, action → previous status, role matrix (`mark_preparing_ready` = barista/owner; `mark_claimed` = cashier/manager/owner; `view_queue` = all), strict action input validation.
  - Integration (`tests/integration/orders.test.ts`): queue excludes placed/claimed, includes paid with minimized keys and no price/discount/payment/audit text, role denials on direct calls, Barista/Owner preparing-ready, Cashier/Manager claiming, duplicate/skipped/claimed conflicts with refresh message and no write, audit rows for each transition with actor/before/after, audit-failure rollback + retry, missing/invalid input, unauthenticated redirect.
  - E2E (`tests/e2e/orders.spec.ts`): 5 tests now; adds full flow — Cashier pays a fresh order, views the queue without a preparing button or price; Barista opens queue with no `₱`/payment fields, starts preparing, marks ready, has no claim button; Cashier sees Ready card and marks Claimed; card leaves queue; DB status `claimed` and 3 status-change audit rows. Existing Barista denial test also checks `/queue` access with no prices.

### Verified this session — exact commands / results

- `npm run typecheck` — pass.
- `npm run lint` — pass.
- `npm run build` — pass (`/queue` route generated).
- `npx vitest run tests/unit/ordering.test.ts` — **21 passed** (was 18).
- `npx vitest run tests/integration/orders.test.ts` — **14 passed** (was 13). One initial run hit a 10s `beforeAll` hook timeout against dev Supabase; immediate rerun passed (79.2s).
- `npm test` — **9 files, 126 passed, 1 skipped** (expected last-active-Owner integration test on real dev DB).
- E2E orders against production build on port 3100: `$env:PLAYWRIGHT_BASE_URL='http://localhost:3100'; npx playwright test tests/e2e/orders.spec.ts` — **5 passed** (1.0m). First run failed only because the Queue link appeared twice (home card + nav) in the denial test; fixed with `.first()` and full rerun passed.
- `tests/e2e/auth.spec.ts` and `tests/e2e/menu.spec.ts` not rerun this session. No DB migration was needed for Slice 5 (uses existing `orders` status column and `audit_logs`).

### Not done / pending

- Slice 5 approved, committed and pushed 2026-12-27 as `51501b2` (docs status commit follows).
- Slice 6 refunds/remakes (including excluding fully refunded orders from queue and blocking claim), later slices, and production setup not started.

## 0.4 Historical record (2026-12-27) — ADR-009 order input validation hardening

### What exists now

- **Shared validation (`src/lib/validation.ts`, `src/lib/ordering/shared.ts`):**
  - `customerFirstNameSchema`: trim; required; max 100 chars; at least 2 letters; no digits; Unicode letters, spaces, periods, hyphens, apostrophes only; clear errors and never silently changes/drops the value. Used by `createOrderSchema` and the order builder inline error.
  - `discountIdNumberSchema`: optional/blank → `null`; otherwise after trim must exactly match `^[0-9]{2}-[0-9]{4}-[0-9]{3}-[0-9]{7}$` (19 chars, 2-4-3-7 digits with hyphens) for both Senior and PWD; error message never echoes the entered ID. Used by `applyDiscountSchema` and the discount confirmation form.
  - Constants `DISCOUNT_ID_NUMBER_LENGTH = 19`, `DISCOUNT_ID_NUMBER_FORMAT_HINT = 'RR-PPMM-BBB-NNNNNNN'` replace the old 64-char limit.
- **Database (`src/db/schema.ts`, `drizzle/0004_validation_hardening.sql`):**
  - Replaced `orders_first_name_nonempty` with `orders_first_name_valid` (length ≤ 100, trimmed, allowed `[[:alpha:] .'-]`, at least 2 letters via `regexp_replace`).
  - Replaced `discounts_id_number_length` with `discounts_id_number_format` (`NULL` or exact 19-char `RR-PPMM-BBB-NNNNNNN` format). Verified Unicode letter matching on the dev DB (`en_US.UTF-8`, `Peña` passes).
  - **Dev-row cleanup (explicit owner approval):** inspected dev rows and found invalid orders `E`, `12`, `P` and discount `asdasdasdasdas`; owner chose delete, so those 3 orders (with item/add-on/payment/discount/audit dependents) and that discount row were deleted from dev before migration. Migration `0004_validation_hardening` applied to dev only via `npm run db:migrate`; no production DB touched.
- **UI (`src/app/(app)/orders/new/order-builder.tsx`, `src/app/(app)/orders/[id]/order-payment-actions.tsx`):**
  - First-name field shows inline validation error, keeps the value, blocks confirmation until valid; helper text states rules; removed silent truncation (`maxLength`).
  - Discount ID number field uses `type="text"` / `inputMode="text"` (hyphens available on mobile), helper text shows `RR-PPMM-BBB-NNNNNNN` with synthetic example `12-3456-789-0123456`, inline error never echoes the value, blocks applying while invalid, keeps the value so it can be fixed or cleared; blank still applies.
- **Fixtures/tests updated:** synthetic valid IDs (`12-3456-789-0123456` etc.) and letters-only names replace `TEST-ID-...`, numeric/1-letter names.

### Verified this session — exact commands / results

- `npm run db:generate -- --name validation_hardening` created `drizzle/0004_validation_hardening.sql`; `npm run db:migrate` applied to dev (`Migrations applied.`).
- `npm run typecheck` — pass.
- `npm run lint` — pass.
- `npm run build` — pass.
- `npx vitest run tests/unit/ordering.test.ts` — 18 passed (was 15; adds valid first names/Unicode, invalid first names, invalid ID formats/no echo, Senior+PWD valid).
- `npx vitest run tests/integration/orders.test.ts` — 13 passed (was 12; adds VAL-02 invalid ID/first name server rejection, asset unchanged, valid `Peña` accepted, direct DB check-constraint rejections).
- `npm test` — **9 files, 122 passed, 1 skipped** (expected last-active-Owner integration test on real dev DB).
- E2E orders against production build served on port 3100: `$env:PLAYWRIGHT_BASE_URL='http://localhost:3100'; npx playwright test tests/e2e/orders.spec.ts` — **4 passed** (40.6s). Covers invalid first name blocked/kept, invalid ID kept/error without echo/no discount, valid ID applies, blank ID applies.
- `tests/e2e/auth.spec.ts` and `tests/e2e/menu.spec.ts` not rerun this session.

### Not done / pending

- Slice 5 (Barista queue and fulfillment statuses) and later slices not started.
- Owner manual phone check of the new helpers/keyboard remains optional/recommended.

## 0.5 Historical record (2026-12-26) — Slice 4: Senior/PWD discount and manual payment recording

> Historical record of Slice 4 implementation.

## 0.6 Historical record (2026-12-27, docs-only before implementation) — validation rules confirmed and documented

- Owner confirmed the Senior/PWD ID number format (optional; blank allowed; else exact 19-char `RR-PPMM-BBB-NNNNNNN` for both Senior and PWD) and first-name rules (required, max 100, at least 2 letters, no digits, Unicode letters/spaces/period/hyphen/apostrophe only), with server + DB checks and clear errors. Recorded in ADR-009, ADR-004 amendment, PLAN, implementation-plan, specs, TODO. Implementation completed in §0.4 above.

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
| Order options | Sugar 25/50/75/100%; Fruit Tea Tea-Based/Water-Based; per-drink note (max 200 chars); quantity 1–99; first name required and asked once per order (trimmed, max 100 chars, at least 2 letters, no digits, Unicode letters/spaces/period/hyphen/apostrophe only; invalid rejected clearly, no silent drop; server + DB check implemented 2026-12-27 — owner-confirmed 2026-12-27); Praf flavors shown in the Flavor step as separated groups — **Cream-Based first, then Coffee-Based** (owner-confirmed 2026-12-26) |
| Payment | Cash + GCash static QR; cashier visually checks the screenshot; **manual** ("manually marked as paid"); no server payment verification; never say "verified" |
| Discount | Senior/PWD 20% on whole order incl. add-ons; Cashier/Manager/Owner applies after ID check; optional `discounts.id_type`/`id_number` stored only on `discounts`; never in audit logs/reports/CSV/logs; no ID image; blank ID still applies; if entered, ID number must be exactly 19-character `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens) for both Senior and PWD; invalid rejected clearly, no silent drop/auto-strip; server + DB check constraint implemented 2026-12-27 (owner-confirmed 2026-12-27); no stacking |
| Money | Integer centavos; discount first, then truncate final total; store exact_total, payable, rounding_adjustment; discount = `floor(subtotal × 2000 / 10000)` (fractional discount centavo dropped) |
| Order state | Fulfillment: Placed → Paid → Preparing → Ready → Claimed; Cancelled before payment. Money/refund state separate and derived: Unpaid, Paid, Partially Refunded, Refunded |
| Refund/remake | Per drink (unit); partial refund = truncated discounted drink price; final refund completing full refund = `payable − already refunded`, remainder on last refund line (can exceed ₱1); cash only; after Claimed needs Manager/Owner; refunds and remakes only recorded on the same Asia/Manila day as payment (`payments.marked_at`), all roles, no override (owner-confirmed 2026-12-28; BR-REF-013; ADR-004 amendment); remake default remedy, `Pending → Done` by Barista/Owner; per-task qty `1..ordered qty`, no cumulative cap |
| Accounts/session | Password min 8, no forced rotation; Owner temp password + forced first change; 8-hour idle timeout + sign out at shift end; no public signup; Owner MFA deferred |
| Inventory | Ingredient-level manual movements; whole integer units; negative stock blocked; free-text reasons (required except Stock In); no fixed count schedule; no auto-deduct; no cost tracking |
| Reports | Sales summary, Top 5 in selected period, peak times, top category, low/out of stock, stock log; CSV/print; **no profit**; **Net Sales = Gross Sales − Discounts − Truncation − Refunds** |
| Retention | Keep all records in v1; no auto-delete/archive |
| Stack | Next.js + TypeScript + Tailwind + Supabase Auth + PostgreSQL (Supabase Free) + Drizzle ORM; modular monolith; Vercel Hobby when deployed |
| Backups | Manual encrypted SQL file in Owner's cloud drive with 2FA + restricted access; weekly + before migrations/major deploys; restore drill before go-live |

## 2. Repository and implementation state

- **Git:** repository `C:\Users\micha\Downloads\BigBrew_Project` (own repo, `main`), same-day refund/remake window (BR-REF-013) committed/pushed 2026-12-28 (`e1d3f75`); Orders history (BB-FR-010) committed/pushed 2026-12-28 (`987d382`); Slice 6 feature commit `911438e` (committed/pushed 2026-12-28); Slice 5 `51501b2` (2026-12-27); validation hardening `39de4b2`; Slice 4 `6c6493f`; Slice 3 `b02707e`; Slice 2 `30928e0`; Slice 1 `29d56ff`; earlier `c2a732f`, `7a05a17`, `6140cb5`.
- **Working tree:** only the 2 pre-existing cosmetic edits remain uncommitted and unstaged (`scripts/migrate.ts` trailing space, `src/lib/ordering/pricing.ts` removed blank line), preserved untouched. All same-day refund/remake window code, tests, and docs were committed/pushed 2026-12-28. Orders history (BB-FR-010) code/docs committed/pushed as `987d382`. Slice 6 code/docs/migration (`drizzle/0005_refunds_remakes.sql` etc.) committed/pushed as `911438e`. `.env.local` is ignored and was never staged.
- **Docs status update:** Slice 6 approved, committed/pushed 2026-12-28 (`911438e`). Orders history (BB-FR-010) approved, committed/pushed 2026-12-28 (`987d382`). Same-day refund/remake window (BR-REF-013) approved, committed/pushed 2026-12-28 (`e1d3f75`). Slice 7 next.
- **Local env names:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` (transaction pooler 6543 + `?sslmode=require`). No secrets are recorded in docs.
- **Development Supabase project:** created 2026-12-25 (`bigbrew-dev`), public signup disabled, automatic RLS/table grants off, Data API on but blocked for app tables via grants + RLS. Migrations `0000` + `0001` + `0002` + `0003_discounts_payments` + `0004_validation_hardening` + `0005_refunds_remakes` applied; menu seeded; real dev Owner seeded by owner (owner-reported, not re-checked here). Existing invalid dev rows were inspected and deleted with explicit owner approval before migration `0004`.
- **Production Supabase project:** not created (deferred).
- **Hosting/deployment/backups:** not set up (deferred).
- **Test tooling:** installed; browser binaries on this machine only. No CI.

## 3. Documentation changed

### 2026-12-28 (same-day refund/remake window BR-REF-013 implemented)

- `docs/PLAN.md`, `docs/PROGRESS.md`, `docs/TODO.md`, `docs/decisions/004-money-and-refund-rules.md` (2026-12-28 amendment), `docs/implementation-plan.md`, and the specifications `payments-discounts-refunds.md`, `ux-flows.md`, `test-strategy.md`, `requirements-register.md` — record the approved same-day rule, tests, and completed status.
- Code changed: `src/lib/ordering/order-history.ts`, `src/lib/ordering/shared.ts`, `src/app/(app)/orders/refund-actions.ts`, `src/app/(app)/orders/[id]/page.tsx`, `src/app/(app)/orders/[id]/order-refund-remake.tsx`, `tests/unit/order-history.test.ts`, `tests/integration/orders.test.ts`, `tests/e2e/orders.spec.ts`.
- No migration, no new dependency.

### 2026-12-28 (Orders history BB-FR-010 implemented)

- `docs/PLAN.md`, `docs/PROGRESS.md`, `docs/TODO.md`, `docs/implementation-plan.md`, and the specifications `menu-and-ordering.md`, `ux-flows.md`, `roles-permissions.md`, `test-strategy.md`, `requirements-register.md` — record the approved paid-only scope, Today/date-range/first-name filters, permission, tests, and completed status.
- Code added/changed: `src/lib/ordering/order-history.ts` (new), `src/lib/ordering/shared.ts`, `src/lib/ordering/orders.ts`, `src/app/(app)/orders/page.tsx` (new), `src/app/(app)/layout.tsx`, `src/app/(app)/home/page.tsx`, `tests/unit/order-history.test.ts` (new), `tests/integration/orders.test.ts`, `tests/e2e/orders.spec.ts`.
- No migration, no new dependency.

### 2026-12-28 (Slice 6 implemented)

- `docs/PROGRESS.md`, `docs/TODO.md` (no `PLAN.md` change; scope was already approved).
- Code added/changed: `src/db/schema.ts`, `drizzle/0005_refunds_remakes.sql` (+ drizzle meta), `src/lib/ordering/shared.ts`, `src/lib/ordering/refunds.ts` (new), `src/lib/ordering/orders.ts`, `src/lib/validation.ts`, `src/app/(app)/orders/refund-actions.ts` (new), `src/app/(app)/orders/[id]/page.tsx`, `src/app/(app)/orders/[id]/order-refund-remake.tsx` (new), `src/app/(app)/queue/page.tsx`, `src/app/(app)/queue/actions.ts`, `src/app/(app)/queue/remake-action-button.tsx` (new), `tests/unit/refunds.test.ts` (new), `tests/integration/orders.test.ts`, `tests/integration/security.test.ts`, `tests/e2e/orders.spec.ts`.
- New tables `refunds`, `refund_lines`, `remakes` (RLS enabled + anon/authenticated revoked); new audit actions `order.remake_recorded`, `order.remake_completed`, `order.refund_approved`; no new dependency.

### 2026-12-27 (Slice 5 implemented)

- `docs/PLAN.md`, `docs/PROGRESS.md`, `docs/TODO.md`.
- Code added/changed: `src/lib/ordering/shared.ts`, `src/lib/ordering/orders.ts`, `src/lib/validation.ts`, `src/app/(app)/queue/{page.tsx,actions.ts,queue-action-button.tsx,refresh-queue-button.tsx}`, `src/app/(app)/layout.tsx`, `src/app/(app)/home/page.tsx`, `tests/unit/ordering.test.ts`, `tests/integration/orders.test.ts`, `tests/e2e/orders.spec.ts`.
- No new table, migration, or dependency; `audit_logs` records `order.status_changed`.

### 2026-12-27 (validation hardening implemented)

- `docs/PLAN.md`, `docs/PROGRESS.md`, `docs/TODO.md`, `docs/implementation-plan.md`.
- `docs/decisions/004-money-and-refund-rules.md` (2026-12-27 amendment) and new `docs/decisions/009-order-input-validation.md` (Accepted).
- `docs/specifications/data-model.md`, `menu-and-ordering.md`, `payments-discounts-refunds.md`, `requirements-register.md`, `ux-flows.md`, `security.md`, `test-strategy.md`.
- Code/schema/tests changed: `src/lib/validation.ts`, `src/lib/ordering/shared.ts`, `src/db/schema.ts`, `drizzle/0004_validation_hardening.sql`, order builder/discount UI, unit/integration/E2E fixtures and tests.
- Rules enforced: ID number exact `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens, optional blank, invalid rejected clearly with no silent drop/auto-strip), first name validation (min 2 letters, no digits, allowed punctuation/Unicode, max 100), server + DB check constraints; invalid dev rows deleted with owner approval before migration.

### 2026-12-26

- `docs/PROGRESS.md`, `docs/TODO.md`, and `docs/PLAN.md` status (Gate 6/Slice 4 implemented, verified on dev, approved, committed/pushed as `6c6493f`). No specification or ADR change was needed for Slice 4.

## 4. Tests and verification status (cumulative)

- Typecheck, lint, build, and targeted unit/integration tests pass (2026-12-28: 7 unit tests in `order-history.test.ts`, 19 integration tests in `orders.test.ts`). Full parallel `npm test` was not rerun this session; earlier full runs hit dev-Supabase 10s `beforeAll` `seedMenu` hook timeouts — see §0 "Verified"; no assertion failed. E2E orders — 9 passed against production build on port 3100 (2026-12-28). E2E menu/auth were not rerun this session.
- Security controls implemented/tested on dev: RLS + revoked grants + Data API block on all 15 app tables (adds `refunds`, `refund_lines`, `remakes`), active-profile gating, idle signed cookie, generic sign-in errors, server-side permission + state checks on menu/order/discount/payment/queue-status/refund/remake actions and `/orders` (`take_order` only), audit rows for menu changes, order creation, cancellation, discount, payment, fulfillment status, refund, and remake changes without secrets/ID numbers, audit-failure rollback, unique order payment/discount/refund/remake idempotency keys, refund/remake row locking and state checks, last-Owner guard, Auth bans on deactivate, secure production cookies, secret scan clean (Slice 1); ADR-009 validation server + DB check constraints and clear UI errors (2026-12-27); Slice 5 minimized queue projection and strict transitions (2026-12-27); Slice 6 true-remake no-money path, cash-only server-calculated refunds, role gates, derived money state, queue exclusion of fully refunded orders (2026-12-28); Orders history paid-only projection with Manila date bounds, escaped name search, and no ID/payment data (2026-12-28); same-day refund/remake window enforced on server for both actions and reflected in the order screen without writing on rejection (2026-12-28).
- Not verified: real-device shop workflow; production Supabase/Vercel deployment; backup/restore drill; Owner MFA; report priority order; auth/menu E2E reruns after later nav changes; Slice 7+ not started.

## 5. Open questions and blockers

Owner/business:

- Report priority order (not blocking Slice 5).
- Done: invalid dev rows inspected and deleted with explicit owner approval before DB check constraints (migration `0004`); mobile ID input uses `type="text"` / `inputMode="text"` to allow hyphens (owner manual phone check optional).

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
- [x] 2026-12-27 validation rules confirmed and documented (docs-only; ADR-009, ADR-004 amendment, specs/PLAN/PROGRESS/TODO).
- [x] Implement 2026-12-27 order input validation hardening and verify (server validation + DB check constraints `0004` + mobile UI + unit/integration/E2E tests). Committed/pushed 2026-12-27 (`39de4b2`).
- [x] Slice 5 — Barista queue and fulfillment statuses implemented, verified, approved, committed/pushed 2026-12-27 (`51501b2`).
- [x] Slice 6 — Refund and remake handling implemented, verified on dev, approved, committed/pushed 2026-12-28 (`911438e`; migration `0005_refunds_remakes` applied on dev).
- [x] Orders history page (BB-FR-010) implemented and verified on dev 2026-12-28 (paid orders only, Today default, date range + first-name search); approved, committed and pushed 2026-12-28 (`987d382`).
- [x] Same-day refund/remake window (BR-REF-013) approved, implemented, verified on dev, committed and pushed 2026-12-28 (`e1d3f75`; refunds and remakes only on the Asia/Manila payment day, both remedies, all roles; ADR-004 amendment).

## 6. Recommended next task

1. Start **Slice 7 — Ingredient inventory, stock movements, low stock, stock log** (`docs/implementation-plan.md` §5 Slice 7; data-model/roles-permissions/ux specs as needed).

## 7. Session handoff

### Start here next session

Read `AGENTS.md`, `docs/PLAN.md`, this file, and `docs/TODO.md`. Verify the working tree/commit state first — same-day refund/remake window (BR-REF-013) was approved, committed and pushed 2026-12-28 (`e1d3f75`); the Orders history page (BB-FR-010) was committed/pushed 2026-12-28 as `987d382`; Slice 6 was committed/pushed 2026-12-28 as `911438e` (Slice 5 `51501b2`, validation hardening `39de4b2`, Slice 4 `6c6493f`); only the 2 pre-existing cosmetic edits (`scripts/migrate.ts`, `src/lib/ordering/pricing.ts`) remain unstaged. Migration `0005_refunds_remakes` was already applied to the **dev** DB only. Next: open `docs/implementation-plan.md` §5 Slice 7 (inventory) and its specs.

### Important context to preserve

- One branch; staff-only; no customer ordering, delivery, rider, courier, or live tracking in scope.
- Payment is manual; label "manually marked as paid"; never claim server payment verification.
- Money in integer centavos; discount first then truncate final total; Net Sales = Gross Sales − Discounts − Truncation − Refunds. Senior/PWD discount = 20% of whole order incl. paid add-ons; optional `id_type`/`id_number` only on `discounts`, never audit/reports/CSV/logs. When entered, ID number must exactly match 19-character `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens) for both Senior and PWD; blank still allowed; invalid rejected clearly, never silently dropped/auto-stripped; server + DB check constraints implemented 2026-12-27 (owner-confirmed 2026-12-27, ADR-009).
- Customer first name: required; trimmed non-empty; max 100 chars; at least 2 letters; no digits; Unicode letters (including `ñ`), spaces, periods, hyphens, apostrophes only; invalid rejected clearly, never silently changed/dropped; server + DB check constraints implemented 2026-12-27 (owner-confirmed 2026-12-27, ADR-009).
- ID number mobile input uses `type="text"` / `inputMode="text"` so hyphens can be typed; helper shows `RR-PPMM-BBB-NNNNNNN` and inline errors never echo the value. Test fixtures use synthetic valid formats (`12-3456-789-0123456`, letters-only names).
- Orders snapshot category/product/size/base/unit/line prices and add-on prices; later menu edits never change old orders; discount/payment reads join names for display.
- Praf flavors stay one category (₱49/₱59, included Whipped Cream); order builder shows Cream-Based first, then Coffee-Based (owner-confirmed 2026-12-26).
- Fulfillment state and derived money state are separate (`moneyState` = `unpaid` / `paid` / `partially_refunded` / `refunded`, derived from payment + refund sum vs payable; never stored on `orders`); refunds never overwrite fulfillment history. Refunds are per drink, cash only (even for GCash-paid orders), Manager/Owner only, server-calculated; the refund that completes a full refund returns `payable − already refunded` with any remainder on the last refund line. Remake is the default remedy on paid orders: no money/stock rows, quantity `1..ordered` per task (no cumulative cap), `pending → done` one-way (Barista/Owner), pending remakes show on the queue even if the order is Claimed. Fully refunded orders leave the queue and cannot advance. Refunds and remakes can only be recorded on the same Asia/Manila calendar day as the payment (`payments.marked_at`), for both remedies and all roles, no override; idempotent retries still return recorded results and Pending remakes can still be marked Done after midnight (owner-confirmed 2026-12-28; BR-REF-013; ADR-004 amendment).
- Permissions (full matrix in `src/lib/permissions.ts`): take_order/mark_payment/apply_discount/approve_refund(no cashier)/record_remake = Owner/Manager/Cashier per matrix; Preparing/Ready + remake Done = Barista/Owner; Claimed = Owner/Manager/Cashier; menu/prices = Owner/Manager; users = Owner only; on the server always.
- Orders history (`/orders`, BB-FR-010): paid orders only (inner join `payments`; unpaid/cancelled excluded), default Today in Asia/Manila (UTC+8 fixed), inclusive date range + optional case-insensitive first-name search (LIKE wildcards escaped), newest first, `take_order` only (Barista denied); read model never loads discount/ID or payment details; no pagination in v1 (approved).
- Data API lockdown pattern for every new table migration: enable RLS with no permissive policies + revoke all from `anon`, `authenticated`; app DB access is server-only via Drizzle using `DATABASE_URL`.
- Keep `max_pipeline: 1` on the postgres.js client; without it, concurrent queries hang through the Supabase transaction pooler.
- Integration tests use the dev Supabase project only, unique run IDs, and cleanup; cleanup deletes `refund_lines`, `remakes`, `refunds` before order items/orders/users. E2E creates/removes its own temporary auth users (Cashier, Barista, Manager), menu rows, pays, discounts, refunds, remakes, and orders. Use fake data only; never real staff/customer data.
- Menu edits audit before/after and are deactivate-only (no delete path); ordering read hides inactive categories/flavors/add-ons.
- Secrets (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, temporary passwords) and ID numbers never go in code, docs, audit data, logs, or commits.
- Do not commit, push, deploy, or run production migrations without explicit approval. Never commit `.env.local`.

### Current verification status

Slices 1–6 and ADR-009 validation hardening are committed/pushed (`29d56ff`, `30928e0`, `b02707e`, `6c6493f`, `39de4b2`, `51501b2`, `911438e`). Slice 6 is implemented and verified on dev per §0.2 (dev migration `0005_refunds_remakes` applied). The Orders history page (BB-FR-010) is implemented, verified on dev per §0.1 (typecheck, lint, build pass; unit/integration tests; 8 Playwright order E2E tests passed against production build on port 3100), and approved, committed and pushed 2026-12-28 (`987d382`). The same-day refund/remake window (BR-REF-013) is implemented, verified on dev per §0 (typecheck, lint, build pass; 7 unit tests in `order-history.test.ts`, 19 integration tests in `orders.test.ts`, 9 Playwright order E2E tests passed against production build on port 3100), and approved, committed and pushed 2026-12-28 (`e1d3f75`). Slice 7+, and production setup remain not started.
