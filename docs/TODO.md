# BigBrew — To-Do and Next Actions

- **Status:** Living document
- **Last updated:** 2026-12-28
- **How to use:** Keep this short. Move finished items to `docs/PROGRESS.md`; do not leave completed work here.

## 1. Now — Slice 7 next

Gate 6 in progress. **Slice 1 (auth, roles, staff accounts)**, **Slice 2 (menu catalog and menu/price management)**, **Slice 3 (order creation and pricing)**, **Slice 4 (Senior/PWD discount and manual payment recording)**, **ADR-009 validation hardening**, **Slice 5 (Barista queue and fulfillment statuses)**, **Slice 6 (refund and remake handling)**, the **Orders history page (BB-FR-010)**, and the **same-day refund/remake window (BR-REF-013)** are implemented, verified on dev, approved, and committed/pushed (details/evidence in `docs/PROGRESS.md`). Slice 4 was `6c6493f`; validation hardening was `39de4b2`; Slice 5 was `51501b2`; Slice 6 was approved, committed and pushed 2026-12-28 as `911438e` (migration `0005_refunds_remakes` applied on dev only); Orders history (BB-FR-010) was approved, committed and pushed 2026-12-28 as `987d382` (paid orders only, Today default, date range + first-name search); the same-day refund/remake window (BR-REF-013) was approved, committed and pushed 2026-12-28 as `e1d3f75` (refunds and remakes only on the Asia/Manila payment day; ADR-004 amendment).

- [x] **Slice 4 — Senior/PWD discount and manual payment recording** (`docs/implementation-plan.md` §5 Slice 4): implemented and verified on dev 2026-12-26 (migration `0003_discounts_payments`, discount/payment actions, order screen UI, unit/integration/E2E tests; details in `docs/PROGRESS.md` §0.5). Approved, committed and pushed 2026-12-27 (`6c6493f`).
- [x] Confirm validation rules raised 2026-12-27: Senior/PWD ID number optional; blank allowed; if entered, exactly 19-character `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens) for both Senior and PWD; customer first name required, max 100 chars, at least 2 letters, no digits, Unicode letters/spaces/period/hyphen/apostrophe only; invalid rejected clearly, never silently dropped (ADR-009).
- [x] Apply confirmed 2026-12-27 rules to docs only (`docs/PLAN.md`, `docs/implementation-plan.md`, `docs/PROGRESS.md`, `docs/decisions/004` amendment + new `ADR-009`, specifications). Review/approve docs before committing.
- [x] Inspected existing dev `orders.customer_first_name` and `discounts.id_number` rows 2026-12-27; showed invalid rows (`E`, `12`, `P`; discount `asdasdasdasdas`) and got explicit owner approval to delete the invalid rows (deleted with dependent rows).
- [x] Implement validation hardening 2026-12-27: shared server/client validation, PostgreSQL check constraints (`drizzle/0004_validation_hardening.sql` applied to dev), mobile helper/errors and ID input that allows hyphens, unit/integration/E2E tests, fixture updates; typecheck/lint/build/full tests/E2E passed.
- [x] Implement **Slice 5 — Barista queue and fulfillment statuses** 2026-12-27 (`/queue` page, minimized queue projection, strict `paid → preparing → ready → claimed` server actions with role checks, conflicts, audit, UI, unit/integration/E2E tests); verified on dev; approved, committed and pushed 2026-12-27 (`51501b2`).
- [x] Implement **Slice 6 — Refund and remake handling** 2026-12-28 (`refunds`/`refund_lines`/`remakes` migration `0005` applied on dev; refund math, server actions with role checks/locks/idempotency/audit, derived money states, queue exclusion + claim block, pending remakes on queue, order detail UI, unit/integration/E2E tests); approved, committed and pushed as `911438e`. Details in `docs/PROGRESS.md` §0.2.
- [x] Implement **Orders history page (BB-FR-010)** 2026-12-28: paid orders only (unpaid/cancelled excluded), Today default (Asia/Manila), date range + customer first-name search, `Open order` link, Orders nav/Home links, unit/integration/E2E tests; details in `docs/PROGRESS.md` §0.1. Approved, committed and pushed 2026-12-28 (`987d382`).
- [x] Owner review/approval of Orders history (BB-FR-010), committed and pushed 2026-12-28.
- [x] Implement **same-day refund/remake window (BR-REF-013)** 2026-12-28: refunds and remakes can only be recorded on the same Asia/Manila day as the payment (`payments.marked_at`), both remedies and all roles; server check in `approveRefund` and `recordRemake`; order screen shows the closed-window message; idempotent retries and remake Done still work; unit/integration/E2E tests; details in `docs/PROGRESS.md` §0. Approved, committed and pushed 2026-12-28 (`e1d3f75`).
- [ ] Start **Slice 7 — Ingredient inventory, stock movements, low stock, stock log** (`docs/implementation-plan.md` §5 Slice 7), followed by reports and audit/hardening.

## 2. Before go-live (deferred until Slice 9/Gate 8)

- [ ] Create the Supabase Free **production** project (separate from dev; never point dev/preview at prod); configure Vercel env; apply migrations explicitly.
- [ ] Write and test the manual encrypted SQL backup + restore procedure (Owner's cloud drive, 2FA, restricted access); restore drill in Slice 9.
- [ ] Seed the production Owner with real values via `npm run seed:owner` (env vars only, never committed).

## 3. Remaining owner confirmations

- [ ] Confirm the **report priority order**.

## 4. Later — Implementation slices (Gate 5 plan approved 2026-12-24)

- [x] Slice 1: authentication, roles, and staff accounts (implemented, verified on dev, committed/pushed 2026-12-26).
- [x] Slice 2: menu catalog and menu/prices management (implemented, verified on dev, committed/pushed 2026-12-26).
- [x] Slice 3: order creation and pricing (implemented and verified on dev 2026-12-26; approved, committed/pushed as `b02707e` 2026-12-26).
- [x] Slice 4: Senior/PWD discount and manual payment recording (implemented and verified on dev 2026-12-26; approved, committed/pushed as `6c6493f` 2026-12-27).
- [x] Slice 5: barista queue and fulfillment statuses (implemented and verified on dev 2026-12-27; approved, committed/pushed as `51501b2`).
- [x] Slice 6: refund and remake handling (implemented and verified on dev 2026-12-28; approved, committed/pushed as `911438e`).
- [x] Orders history page (BB-FR-010): paid orders only, Today default, date range + first-name search (implemented and verified on dev 2026-12-28; approved, committed/pushed 2026-12-28 as `987d382`).
- [x] Same-day refund/remake window (BR-REF-013): refunds and remakes only on the Asia/Manila payment day (implemented and verified on dev 2026-12-28; approved, committed/pushed 2026-12-28 as `e1d3f75`).
- [ ] Slice 7: ingredient inventory, stock movements, low stock, stock log.
- [ ] Slice 8: reports and CSV/print.
- [ ] Slice 9: audit review, hardening, and backup restore drill.

## 5. Documentation maintenance

- [ ] Update `docs/PROGRESS.md` after every meaningful session.
- [ ] Update `docs/PLAN.md` only when the owner approves a meaningful scope or design change.
- [ ] Add an ADR for each significant technical or product decision.
- [ ] Keep specifications focused; do not load every document by default.
- [ ] Never store confidential ingredient data, costs, customer records, or secrets in the repository or docs.

## 6. Resolved (reference)

- Development Supabase project created 2026-12-25; `.env.local` filled (gitignored; new key names `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` + `SUPABASE_SECRET_KEY`, pooler `DATABASE_URL` with `sslmode=require`); `.env.example` names only.
- Tooling installed in Slice 1: Zod, `tsx`, Vitest, Playwright; dev DB migrations `0000` + `0001` applied; Data API locked down (RLS + revoked grants on all app tables); menu seeded via `npm run seed:menu`.
- Accounts/security: password min 8 / no forced rotation; Owner temp password + forced first change; 8-hour idle timeout; no public signup; Owner MFA deferred.
- Product rules confirmed 2026-12-24/25: prices baseline, optional Senior/PWD ID fields only on `discounts`, refund rounding/remake rules, stock rules, Net Sales/Top 5, retention, backup storage — see `docs/PROGRESS.md` §1.
- [x] Slice 3 implemented and verified on dev 2026-12-26: migration `0002_orders` applied; typecheck/lint/build pass; `npm test` 9 files, 109 passed + 1 expected skip; order E2E 2 passed against production build on port 3100 (including Praf Cream-Based then Coffee-Based flavor groups). Approved, committed and pushed as `b02707e` 2026-12-26.
- Product rules confirmed 2026-12-26: "Red Velvet" spelling, Crush Oreo still current (₱15), Whipped Cream included-only for Praf (8 paid extras + Whipped Cream; ADR-008); no free extras (paid extras price above 0; quantity 1–99; note max 200 chars; audit order creation).
- [x] Slice 4 implemented, verified on dev, approved, committed and pushed 2026-12-27 as `6c6493f`: migration `0003_discounts_payments` applied; typecheck/lint/build pass; `npm test` 9 files, 118 passed + 1 expected skip; 4 order E2E tests passed against production build on port 3100 (discount math, audited without ID data, manual payment wording, Cash/GCash).
- [x] Validation rules confirmed 2026-12-27 and applied to docs only (ADR-009, ADR-004 amendment, PLAN/implementation-plan/PROGRESS/TODO, specs): ID number blank or exact `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens, same for Senior/PWD), invalid rejected clearly with no silent drop/auto-strip; first name max 100, at least 2 letters, no digits, allowed Unicode letters/spaces/period/hyphen/apostrophe. Implemented 2026-12-27 (code, migration `0004_validation_hardening`, tests; invalid dev rows deleted with explicit owner approval), committed/pushed as `39de4b2`.
- [x] Slice 5 implemented and verified on dev 2026-12-27 (no migration needed): `/queue` with minimized projection, strict status actions/role checks/conflicts/audit, unit/integration/E2E tests; typecheck/lint/build pass; `npm test` 9 files = 126 passed + 1 expected skip; 5 order E2E tests passed on production build port 3100. Approved, committed/pushed as `51501b2`.
- [x] Slice 6 implemented and verified on dev 2026-12-28: migration `0005_refunds_remakes` applied on dev only; refund/remake math, actions, read models, UI, audit, unit/integration/E2E tests; typecheck/lint/build pass; targeted unit/integration tests pass; 7 order E2E tests passed on production build port 3100. Approved, committed and pushed as `911438e`.
- [x] Orders history page (BB-FR-010) implemented and verified on dev 2026-12-28: paid orders only, Today default (Asia/Manila), date range + first-name search, no migration/new dependency, typecheck/lint/build pass, 6 new unit tests (109 unit tests total) and 18 order integration tests pass, 8 order E2E tests pass on production build port 3100. Approved, committed and pushed 2026-12-28 (`987d382`).
- [x] Same-day refund/remake window (BR-REF-013) implemented and verified on dev 2026-12-28: both refunds and remakes rejected after the Asia/Manila payment day with no rows/audit; idempotent retries and remake Done still work; closed-window message replaces Refund / remake buttons; no migration/new dependency; typecheck/lint/build pass; unit, integration, and E2E tests pass. Approved, committed and pushed 2026-12-28 (`e1d3f75`).
