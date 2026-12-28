# Test Strategy — Money, Refunds, Inventory, Permissions, and Failure Paths

- **Status:** Reviewed — Gate 4 owner review complete 2026-12-24; optional Senior/PWD ID capture approved 2026-12-25; Senior/PWD ID number format and customer first-name validation confirmed and implemented 2026-12-27; orders history tests (BB-FR-010) and same-day refund/remake window tests added 2026-12-28; tests exist for Slices 1–6, ADR-009 validation hardening, Orders history, and the remedy window (see `docs/PROGRESS.md`)
- **Version:** 0.6
- **Last updated:** 2026-12-28
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-001..005, 007, 009..012, 014..019; BB-NFR-001..010
- **Related ADRs:** ADR-002, ADR-003, ADR-004, ADR-005, ADR-006, ADR-007, ADR-009

## 1. Purpose

Decide what evidence proves each risky rule works before writing code. The highest risk is not the number of screens — it is money, refunds, permissions, stock, and duplicate/retry behavior. This strategy is risk-based; a high test count is not the goal.

What tests can and cannot prove:

- **Unit tests** prove calculations and rules in isolation (for example, ₱71.00 → discount ₱14.20 → exact ₱56.80 → payable ₱56.00). They do not prove the database or UI uses them correctly.
- **Integration tests** prove the rule works with real PostgreSQL constraints, transactions, locks, and audit rows. They do not prove a real phone browser can complete the flow.
- **End-to-end tests** prove a critical user journey works through the UI. They do not prove every edge case; keep them few and stable.
- **Manual checks** cover visual layout, accessibility on real phones, and owner acceptance of wording (for example, "manually marked as paid").

## 2. Test levels and tools (approved 2026-12-24)

| Level | Scope | Tool | Environment |
|---|---|---|---|
| Unit | Money math, discount/truncation, refund amount rules, validators, state transitions, permission helper | Vitest (approved) | Local / CI, no DB |
| Integration | Drizzle queries, transactions, row locks, unique/check constraints, audit rows, report queries, CSV data, Supabase Auth role/profile checks | Vitest + real PostgreSQL through Drizzle | Development Supabase project with synthetic data and unique run IDs + cleanup; never production |
| End-to-end | Small set of critical mobile journeys | Playwright (approved) | Preview/development app against development database only |
| Static / build | TypeScript types, lint, production build, dependency audit, secret scan | Next.js defaults + `tsc --noEmit` + existing lockfile audit; exact commands added when project is scaffolded | Local / CI |
| Manual / UAT | Real phone widths, keyboard/accessibility, owner wording and workflow acceptance, backup restore drill | Browser + owner review | Development/preview; fake data only |

Tooling is approved (Vitest + Playwright) but not installed yet; installation starts with the project scaffold in Slice 1. Playwright MCP is available for interactive browser checks during development; the Playwright test package is used for automated E2E tests in the repo. No CI workflow is configured yet; do not invent script names before `package.json` exists.

## 3. Test data and environments

- **Synthetic data only:** fake customer first names (valid examples like `Jo-Ann`, `Maria`, `MJ`), fake staff emails, fake ingredient names and quantities, fake notes, fake Senior/PWD ID numbers in the synthetic format `RR-PPMM-BBB-NNNNNNN` (for example `12-3456-789-0123456`, which is not a real ID). Never copy real ingredient data, real customer names, real ID numbers, or real sales records into fixtures, screenshots, docs, or prompts.
- **Separate databases:** integration tests run against the **development Supabase project** only (Supabase Free allows two projects: production + development), never the production database. Preview deployments must not point to production. Do not run destructive seed/reset operations without explicit approval.
- **Clean up only what the test created:** use unique test run identifiers; avoid truncating shared tables. For integration tests, wrap where practical and delete test-created records in dependency order only if needed.
- **Deterministic time:** money/report tests freeze the clock and verify Asia/Manila boundaries. Report date filters use Asia/Manila; database timestamps stay UTC.
- **No real payments:** no live GCash transfer, no real screenshots, no payment gateway. Payment is always manual in v1; tests verify wording and recorded actor/time.
- **Fake accounts:** create test accounts for each role (Owner, Manager, Cashier, Barista) plus inactive and no-profile auth users in the dev project only.
- **Migrations:** test migrations against the development database after a backup; verify constraints and Supabase Data API lockdown grants (anon/authenticated denied) after applying.

## 4. Priority matrix

| Area | Risk | Must-prove behaviors | Primary level |
|---|---|---|---|
| Money and pricing | High | Category + size price; included add-on free; paid extras charged; same-name products distinct; discount first then truncate; snapshots protect old orders | Unit + integration |
| Refunds | High | Per-unit even when line qty > 1; cap by ordered quantity and original payable; full refund = original payable; partial = discounted truncated price; final refund tops up to payable with remainder on the last refund line; cash only; after Claimed allowed with approval; concurrency safe | Unit + integration |
| Payments and discounts | High | Manual payment wording; one payment per order; payment amount = payable; one Senior/PWD discount, no stacking; optional ID type/number saved only on discounts (never audit/reports/CSV/logs); exact 19-character `RR-PPMM-BBB-NNNNNNN` ID format for Senior and PWD; blank ID allowed; invalid ID rejected clearly with DB constraint; audit rows | Unit + integration + E2E |
| Order input validation | High | First name validation (required, max 100, at least 2 letters, no digits, allowed Unicode letters/spaces/period/hyphen/apostrophe) and ID number format enforced on client feedback, server, and DB check constraint; invalid rejected clearly, never silently dropped; valid punctuation/Unicode accepted | Unit + integration + E2E |
| Permissions and auth | High | Full allowed/denied role matrix; unauthenticated denied; inactive/former staff denied; Barista payload has no prices/payments/reports; server denies direct calls | Unit + integration + E2E |
| Fulfillment status | High | Strict transitions; cancel before payment; Preparing/Ready Barista/Owner only; full refund leaves queue and blocks Claimed; partial refund keeps remaining drinks moving | Integration + E2E |
| Remake | High | Default remedy, no money moves; Pending appears on barista queue even after Claimed; Done by Barista/Owner only; no auto stock deduction | Integration + E2E |
| Inventory | High | Stock In/Usage/Adjustment/Physical Count; negative stock blocked; free-text reason required except stock in; thresholds; atomic movement + quantity update; concurrent movements do not lose updates; idempotency | Integration + E2E |
| Duplicate/retry/failure | High | Double tap/retry creates one order/refund/remake/stock movement; no duplicate payment; transaction rollback leaves no partial write; safe messages on connection loss | Integration + E2E |
| Audit trail | High | Sensitive actions record actor, action, entity, time in same transaction; rollback if audit fails; no secrets or Senior/PWD ID numbers; append-only | Integration |
| Reports and export | Medium–High | Summary reconciles: Gross − Discounts − Truncation − Refunds = Net Sales (approved formula); Top 5 in the selected period filter; filters/timezone; empty period; CSV matches screen; no profit; permissions | Integration + E2E |
| Security/platform | High | Data API lockdown (anon/authenticated denied); validation/XSS/SQL injection; CSRF/origin; safe errors; secrets not in client bundle; backup restore tested | Integration + manual + static |
| UX/accessibility | Medium | Labels, contrast, tap targets, focus, keyboard, non-color-only states, mobile + desktop rendering, loading/empty/error/permission states | Manual + E2E |

## 5. High-priority test scenarios (starting set)

### 5.1 Money, discount, payment

- **MON-01:** ₱71.00 order with Senior/PWD → discount ₱14.20, exact ₱56.80, truncation ₱0.80, payable ₱56.00. Same truncation for Cash and GCash.
- **MON-02:** Milk Tea Grande + extra Pearl → base ₱39 + included free Pearls + paid Pearl ₱10 = unit ₱49; quantity 2 → line ₱98. (Using the confirmed menu price list as sample fixture values.)
- **MON-03:** Exact total already a whole peso → truncation ₱0.00; payable equals exact total. Decimal boundary like `.99` truncates down, never rounds up.
- **MON-04:** Owner changes a price after an order exists → old order displays and reports original snapshot price; new order uses new price.
- **MON-05:** Payment marking on `placed` order writes payment + status `paid` + audit in one transaction; forced failure rolls back all three. Second attempt/retry does not create a second payment.
- **MON-06:** Discount on order writes discount + updated totals + audit; second discount on same order rejected; discount without correct role denied; discount applies with no ID fields; optional ID type and valid synthetic-format number stored only on `discounts` and absent from audit, reports, CSV, and logs.
- **MON-07:** Senior/PWD discount with ID type and valid synthetic-format ID number (for example `12-3456-789-0123456`) → saved on discount row only for both `senior` and `pwd`; audit, reports, CSV, and logs exclude it; same action without ID fields succeeds with empty ID fields; invalid ID number (letters, digits-only no hyphens, wrong grouping/length, extra spaces/symbols) shows a clear error, writes no discount/totals/audit, keeps the input for correction, and is rejected by a direct DB insert (check constraint).

### 5.2 Refunds and remakes

- **REF-01:** Order line quantity 3 → refund 1 unit succeeds, updates cumulative refunded quantity to 1; refund 3 more units rejected (would exceed ordered quantity).
- **REF-02:** Cumulative refunds never exceed payable; once payable is reached state is `Refunded`; below payable and above zero is `Partially Refunded`.
- **REF-03:** Full refund of an order with per-item truncation returns the original payable, not the sum of per-drink truncated lines. Example: 3 drinks × ₱31.00 with Senior/PWD → discount ₱18.60, exact ₱74.40, payable ₱74.00; per-drink truncated ₱24.00; refunding two drinks gives ₱48.00 and the final drink's refund is ₱26.00 (remainder on the last line) so the total is ₱74.00. The remainder can exceed ₱1 for multi-drink orders. Partial refunds before the final one use the truncated ₱24.00 per drink.
- **REF-04:** GCash-paid order → refund method recorded as Cash.
- **REF-05:** Claimed order → Manager/Owner refund approved succeeds; fulfillment remains `Claimed`; state shows `Claimed · Partially/Refunded`; Cashier approval denied.
- **REF-06:** Two concurrent refunds where only one fits within quantity/payable → exactly one succeeds under row locking; the other is rejected cleanly.
- **REF-07:** Duplicate refund submit with same idempotency key → one refund; different key but invalid cap → rejected.
- **REM-01:** Record remake → no payment/refund row, Pending remake task appears in barista queue even if order is Claimed; Barista/Owner marks Done; Manager/Cashier cannot mark Done; stock unchanged automatically. Per-task quantity cap is `1..ordered quantity`; a second remake beyond the ordered quantity is allowed (no cumulative cap); Cashier/Manager/Owner can record.
- **REF-08 (BR-REF-013):** Refund and remake on the payment day in Asia/Manila succeed; once the Manila payment day has ended, new refund/remake calls are rejected with the closed-window message and write no refund/remake/audit rows; same-idempotency-key retries of already-recorded same-day requests still return the recorded result; completing an existing Pending remake after midnight still succeeds; the order screen shows the message and no Refund / remake buttons. Unit tests cover the UTC+8 day boundary.

### 5.3 Permissions and sessions

- **AUTH-01:** Every cell of the role matrix has an allowed test and a denied test at the server action/route level.
- **AUTH-02:** Unauthenticated request to every protected page/action is rejected.
- **AUTH-03:** Inactive `users` row or missing profile with valid Supabase Auth session is denied on next request; deactivation revokes access.
- **AUTH-04:** Barista queue/detail responses contain no price, discount, payment, report, or audit fields; Barista request to reports/payments is denied by the server.
- **AUTH-05:** Only Owner can manage users; last active Owner cannot be removed or deactivated; role changes are audited.
- **AUTH-06:** Direct calls (not just UI navigation) to Preparing/Ready, remake Done, refund approval, stock adjustment, reports, and menu/prices edits obey the matrix (Manager menu edit allowed; Cashier/Barista denied).
- **AUTH-07:** A new staff account created by the Owner with a temporary password → first sign-in forces a password change (minimum 8 characters) before any app screen/action is accessible; normal access works after the change.
- **AUTH-08 (session):** An idle session expires after 8 hours (app-level enforcement if Supabase does not provide it); deactivated user is denied on the next request even with an existing session token.

### 5.4 Inventory

- **INV-01:** Stock In 5 on current 3 → movement before 3 / after 8 and ingredient quantity 8, atomic; audit row exists.
- **INV-02:** Usage/Out of 4 on current 3 → rejected (negative stock is blocked); Adjustment that would go below zero rejected. Missing reason on usage/adjustment/count rejected; reason is free text and optional only on stock in.
- **INV-03:** Adjustment positive/negative updates stock and logs signed delta; zero-delta adjustment rejected.
- **INV-04:** Physical Count equal to current → quantity unchanged, movement recorded; count different → delta recorded and stock set to counted quantity.
- **INV-05:** Threshold boundary: quantity equal to threshold is low; quantity below threshold is low; quantity zero is out of stock.
- **INV-06:** Two concurrent stock out movements that would both fit from stale data → second must re-check locked current stock; no lost update or negative stock.
- **INV-07:** Paid order and remake do not change stock automatically; only a recorded manual movement does.
- **INV-08:** Cashier/Barista stock adjustment denied; Owner/Manager allowed; duplicate retry with same idempotency key records one movement.

### 5.5 Status, reports, failures, security

- **ORD-01:** Valid transitions only: placed→paid, paid→preparing, preparing→ready, ready→claimed, placed→cancelled. Invalid skips/backwards transitions rejected; fully refunded order not in queue and cannot be marked claimed.
- **ORD-02 (BB-FR-010):** Orders history lists paid orders only (unpaid/cancelled excluded), defaults to Today in Asia/Manila, uses inclusive UTC+8 date boundaries, supports case-insensitive partial first-name search with LIKE wildcards escaped, newest first; refunded orders keep derived money state; no Senior/PWD ID or payment data returned; invalid/inverted dates show clear errors; Barista denied.
- **REP-01:** Mixed period (orders with discounts, truncation, refunds) satisfies Gross − Discounts − Truncation − Refunds = Net Sales (approved formula); Top 5 reflects only the selected period filter; empty period returns zeros/empty state, not NaN/error.
- **REP-02:** Report date filters use Asia/Manila boundaries; CSV values match on-screen values; export failure returns an error, not a truncated/partial file; no profit value appears.
- **FAIL-01:** Connection loss during confirm/pay/refund/stock movement shows an error and does not report success; retry with same idempotency key creates/returns one result.
- **FAIL-02:** Duplicate submit while a request is pending or retried cannot create duplicate order, payment, discount, refund, remake, or stock movement.
- **SEC-01:** Supabase Data API test with anon/authenticated credentials cannot read or write any app table (RLS + revoked grants check).
- **SEC-02:** XSS payloads in first name, note, ingredient name, and reason render as text; SQL injection payloads in search/filter inputs do not bypass queries; errors do not leak stack traces or secrets.
- **SEC-03:** Client bundle/environment check confirms DB URL and service-role/secret key are not exposed; mutation requests from a foreign origin are rejected (CSRF/origin check).
- **REC-01:** Manual backup restore into a development project succeeds and app data matches; documented date/result in `PROGRESS.md` (before go-live).

### 5.6 Order input validation

- **VAL-01:** First name validation (owner-confirmed 2026-12-27): valid names like `Jo`, `MJ`, `Maria`, `Jo-Ann`, `Ma. Cristina`, `D'Angelo`, and `Peña` pass; invalid names like `A`, `1`, `123`, `Juan123`, blank/whitespace-only, punctuation-only (`@@`), or over 100 characters are rejected clearly by client and server, create no order row, and are rejected by a direct DB insert (check constraint). The value is trimmed at the edges but not silently changed/dropped.
- **VAL-02:** Senior/PWD ID number validation (owner-confirmed 2026-12-27): blank/whitespace-only is allowed and stored as null; `RR-PPMM-BBB-NNNNNNN` format (2-4-3-7 digits separated by hyphens, 19 characters total) passes for both `senior` and `pwd`; invalid values (`asdasd`, `A`, `123-456`, digits-only without hyphens, wrong group lengths, 18/20 characters, internal spaces, extra symbols) fail on client, server, and direct DB insert; invalid input never silently drops the value or applies a discount.

## 6. Quality gates by stage

1. **Per slice:** narrow unit tests for new rules + relevant integration tests; run affected tests, typecheck, lint, and build.
2. **Before calling a slice done:** all its acceptance criteria have evidence; denied-permission tests for new actions; audit checks; no failing gates.
3. **Before Gate 7 acceptance:** full money/refund/inventory/permission/duplicate suites pass; critical E2E smoke passes on preview/development; security checks (Data API lockdown, secrets, input handling) pass; accessibility/mobile manual checklist done.
4. **Before go-live (Gate 8):** backup restore drill passed; Owner UAT completed on realistic fake data; production migration/backup/deploy plan approved; known limitations (manual GCash check, no MFA unless added, free-tier pause) accepted.
5. **Reporting rule:** report exact commands and results in `PROGRESS.md`; never claim a test ran if it was skipped or not available.

## 7. Remaining test inputs needed

| Item | Why tests wait |
|---|---|
| Backup restore procedure (write and test at go-live) | REC-01 drill before Gate 8 |

Resolved on 2026-12-24: test tooling approved (Vitest + Playwright, install in Slice 1); integration tests on the dev Supabase project; refund rounding rule and full-refund line allocation (REF-03 example above); negative stock blocked and stock reasons free text; Net Sales formula and Top 5 in the selected period; first name required; remake recorder/Claimed marker/Manager menu edit confirmed.

Resolved on 2026-12-25: owner-provided prices confirmed as the current baseline (use them in fixtures); optional Senior/PWD ID type/number stored only on `discounts`, excluded from audit/reports/CSV/logs, with tests for both with-ID and without-ID discount paths (MON-06/MON-07).

Resolved on 2026-12-27: Senior/PWD ID number must be blank or exactly `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits, 19 characters, hyphens at fixed positions) for both Senior and PWD; first name must be at least 2 letters, no digits, max 100 characters, with Unicode letters/spaces/period/hyphen/apostrophe allowed. Tests must cover valid, invalid, and blank cases at unit, integration (including DB check constraints), and E2E levels; existing fixtures using `TEST-ID-...` must move to synthetic valid-format IDs (ADR-009).

Resolved on 2026-12-28: Orders history (BB-FR-010) is paid-only with Today default, inclusive date range + first-name search, newest first, `take_order` roles only; covered by unit (`order-history.test.ts`), integration (`orders.test.ts` BB-FR-010), and E2E (`orders.spec.ts` history flow + Barista denial).

Resolved on 2026-12-28: Refunds and remakes are only recorded on the same Asia/Manila day as the payment (`payments.marked_at`), for all roles, with no override; covered by unit (`order-history.test.ts`), integration (`orders.test.ts` BR-REF-013), and E2E (`orders.spec.ts` closed-window flow).

## 8. Learning note

Start with **unit tests for money** because cents and truncation are easy to break silently. Then add **integration tests** that use the real database, so a rule cannot pass in a function while being skipped by the transaction or constraint. Keep **E2E tests few** — one full order, one refund/remake, one stock flow, one permissions smoke — because they are slower and only prove the journey, not all edge cases.
