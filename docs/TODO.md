# BigBrew — To-Do and Next Actions

- **Status:** Living document
- **Last updated:** 2026-12-26
- **How to use:** Keep this short. Move finished items to `docs/PROGRESS.md`; do not leave completed work here.

## 1. Now — Slice 4 review, then Slice 5

Gate 6 in progress. **Slice 1 (auth, roles, staff accounts)**, **Slice 2 (menu catalog and menu/price management)**, and **Slice 3 (order creation and pricing)** are committed/pushed (details/evidence in `docs/PROGRESS.md` §0). Slice 3 was approved and pushed 2026-12-26 as `b02707e`; it includes the Praf Cream-Based/Coffee-Based flavor separation, server-side order pricing, snapshot prices, idempotency, cancellation, and tests. Menu seeded (5 categories, 46 flavors, 2 sizes, 8 paid extras + included-only Whipped Cream, 5 inclusions). **Slice 4 is implemented and verified on dev 2026-12-26, awaiting owner review/approval and commit.**

- [x] **Slice 4 — Senior/PWD discount and manual payment recording** (`docs/implementation-plan.md` §5 Slice 4): implemented and verified on dev 2026-12-26 (migration `0003_discounts_payments`, discount/payment actions, order screen UI, unit/integration/E2E tests; details in `docs/PROGRESS.md` §0). **Not committed/pushed — awaiting owner approval.**
- [ ] Owner review/approve Slice 4; then commit and push (not without explicit approval).
- [ ] Start **Slice 5 — Barista queue and fulfillment statuses** (`docs/implementation-plan.md` §5 Slice 5), then Slice 6+: refunds/remakes, inventory, reports, audit/hardening.

## 2. Before go-live (deferred until Slice 9/Gate 8)

- [ ] Create the Supabase Free **production** project (separate from dev; never point dev/preview at prod); configure Vercel env; apply migrations explicitly.
- [ ] Write and test the manual encrypted SQL backup + restore procedure (Owner's cloud drive, 2FA, restricted access); restore drill in Slice 9.
- [ ] Seed the production Owner with real values via `npm run seed:owner` (env vars only, never committed).

## 3. Remaining owner confirmations

- [ ] Confirm the **report priority order**.

## 4. Later — Implementation slices (Gate 5 plan approved 2026-12-24)

- [x] Slice 1: authentication, roles, and staff accounts (implemented, verified on dev, committed/pushed 2026-12-26).
- [ ] Slice 2: menu catalog and menu/prices management (implemented, verified on dev, committed/pushed 2026-12-26).
- [x] Slice 3: order creation and pricing (implemented and verified on dev 2026-12-26; approved, committed/pushed as `b02707e` 2026-12-26).
- [x] Slice 4: Senior/PWD discount and manual payment recording (implemented and verified on dev 2026-12-26; awaiting owner review/approval/commit).
- [ ] Slice 5: barista queue and fulfillment statuses.
- [ ] Slice 6: refund and remake handling.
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
- [x] Slice 4 implemented and verified on dev 2026-12-26: migration `0003_discounts_payments` applied; typecheck/lint/build pass; `npm test` 9 files, 118 passed + 1 expected skip; 4 order E2E tests passed against production build on port 3100 (discount math, audited without ID data, manual payment wording, Cash/GCash). **Not committed/pushed — awaiting owner approval.**
