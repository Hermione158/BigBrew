# BigBrew — To-Do and Next Actions

- **Status:** Living document
- **Last updated:** 2026-12-26
- **How to use:** Keep this short. Move finished items to `docs/PROGRESS.md`; do not leave completed work here.

## 1. Now — Start Slice 2

Gate 6 in progress. **Slice 1 (auth, roles, staff accounts) is implemented, verified on the dev Supabase project, and committed/pushed 2026-12-26** (details/evidence in `docs/PROGRESS.md` §0). The real dev Owner was seeded by the owner (owner-reported).

- [x] Commit and push Slice 1 (done 2026-12-26; `.env.local` never staged).
- [x] Seed the real dev Owner (`OWNER_NAME`, `OWNER_EMAIL`, `OWNER_TEMP_PASSWORD` → `npm run seed:owner`); owner reported done.
- [ ] Start **Slice 2 — Menu catalog and menu/price management** (`docs/implementation-plan.md` §5 Slice 2): migration (`categories`, `products`, `price_rules`, `add_ons`, `included_add_ons` + RLS lockdown), owner-confirmed menu seed, Owner/Manager menu screens + audits, server permissions, tests.
- [ ] Slice 3: order creation and pricing (after Slice 2).

## 2. Before go-live (deferred until Slice 9/Gate 8)

- [ ] Create the Supabase Free **production** project (separate from dev; never point dev/preview at prod); configure Vercel env; apply migrations explicitly.
- [ ] Write and test the manual encrypted SQL backup + restore procedure (Owner's cloud drive, 2FA, restricted access); restore drill in Slice 9.
- [ ] Seed the production Owner with real values via `npm run seed:owner` (env vars only, never committed).

## 3. Remaining owner confirmations

- [ ] Confirm **"Rev Velvet" spelling** and whether the **Crush Oreo** add-on is still current.
- [ ] Confirm the **report priority order**.

## 4. Later — Implementation slices (Gate 5 plan approved 2026-12-24)

- [x] Slice 1: authentication, roles, and staff accounts (implemented, verified on dev, committed/pushed 2026-12-26).
- [ ] Slice 2: menu catalog and menu/prices management. **Next.**
- [ ] Slice 3: order creation and pricing (including included/paid add-ons).
- [ ] Slice 4: discount and manual payment recording (Senior/PWD, truncation).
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
- Tooling installed in Slice 1: Zod, `tsx`, Vitest, Playwright; dev DB migration applied; Data API locked down (RLS + revoked grants).
- Accounts/security: password min 8 / no forced rotation; Owner temp password + forced first change; 8-hour idle timeout; no public signup; Owner MFA deferred.
- Product rules confirmed 2026-12-24/25: prices baseline, optional Senior/PWD ID fields only on `discounts`, refund rounding/remake rules, stock rules, Net Sales/Top 5, retention, backup storage — see `docs/PROGRESS.md` §1.
