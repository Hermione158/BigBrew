# BigBrew — To-Do and Next Actions

- **Status:** Living document
- **Last updated:** 2026-12-25
- **How to use:** Keep this short. Move finished items to `docs/PROGRESS.md`; do not leave completed work here.

## 1. Now — Gate 5 plan, prerequisites, then Slice 1

Gate 4 owner review is complete (2026-12-24). No application code, schema, or tests exist yet.

- [x] Record the approved Gate 5 plan (9 slices + Slice 1 scope) in `docs/implementation-plan.md` (done 2026-12-25).
- [x] Initialize `BigBrew_Project` as its own Git repository (done 2026-12-25; root commit `c2a732f`, docs only).
- [ ] Create separate Supabase Free projects for development and production; put dev URL/keys in `.env.local` (gitignored; never share or commit). **Dev project `bigbrew-dev` + `.env.local` done 2026-12-25; prod project pending.**
- [ ] Write and test the manual backup restore procedure before go-live (encrypted SQL file in the Owner's cloud drive with 2FA and restricted access).
- [ ] Slice 1: scaffold + initial migration + first Owner seed script + sign-in + forced password change + Owner user management + permission helper + tests.

## 2. Remaining owner confirmations

- [ ] Confirm **"Rev Velvet" spelling** and whether the **Crush Oreo** add-on is still current.
- [ ] Confirm the **report priority order**.

## 3. Later — Implementation slices (Gate 5 plan approved 2026-12-24; not started)

Do not start until the Gate 5 plan is recorded and the prerequisites above are done. (Plan is recorded; prerequisites remain.)

- [ ] Slice 1: authentication, roles, and staff accounts.
- [ ] Slice 2: menu catalog and menu/prices management.
- [ ] Slice 3: order creation and pricing (including included/paid add-ons).
- [ ] Slice 4: discount and manual payment recording (Senior/PWD, truncation).
- [ ] Slice 5: barista queue and fulfillment statuses.
- [ ] Slice 6: refund and remake handling.
- [ ] Slice 7: ingredient inventory, stock movements, low stock, stock log.
- [ ] Slice 8: reports and CSV/print.
- [ ] Slice 9: audit review, hardening, and backup restore drill.

## 4. Documentation maintenance

- [ ] Update `docs/PROGRESS.md` after every meaningful session.
- [ ] Update `docs/PLAN.md` only when the owner approves a meaningful scope or design change.
- [ ] Add an ADR for each significant technical or product decision.
- [ ] Keep specifications focused; do not load every document by default.
- [ ] Never store confidential ingredient data, costs, customer records, or secrets in the repository or docs.

## 5. Resolved (reference, 2026-12-24)

Gate 4 review completed: `data-model.md`, `security.md`, `ux-flows.md`, `test-strategy.md`, and ADR-007 reviewed; decisions recorded in specs and `PLAN.md`.

- Prices: owner-provided product list and prices confirmed as the current baseline (2026-12-25); only HotBrew product/flavor names follow the printed board as instructed. Owner/Manager can still edit prices in the system.
- Senior/PWD ID: optional `id_type` (`senior`/`pwd`) + `id_number` stored only on `discounts`; discount applies with or without them; never in audit logs, reports, CSV, or logs; no ID image (2026-12-25).

- Stock: negative stock blocked; whole units only; free-text reasons (required except Stock In); no fixed count schedule (Owner/Manager anytime); WiFi-down fallback is manual paper.
- Refunds/remakes: partial refund = truncated discounted price per drink; final refund completing a full refund tops up to payable, remainder on the last refund line; remake per-task cap `1..ordered qty`, no cumulative cap; remakes recorded by Cashier/Manager/Owner, Done by Barista/Owner.
- Permissions: Manager can edit menu/prices; Claimed marked by Owner/Manager/Cashier; first name required and asked once per order.
- Accounts/security: password min 8 chars/no forced rotation; Owner temp password + forced first-login change; 8-hour idle timeout; Owner MFA deferred.
- Reports: Net Sales = Gross Sales − Discounts − Truncation − Refunds; Top 5 in the selected period; keep all records in v1.
- Tooling: Vitest + Playwright approved (install in Slice 1); integration tests on the dev Supabase project; Playwright MCP for interactive checks.
