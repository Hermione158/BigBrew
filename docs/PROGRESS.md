# BigBrew — Progress and Session Handoff

- **Last updated:** 2026-12-25
- **Overall status:** Gates 0–5 complete; Gate 5 plan recorded in `docs/implementation-plan.md`; prerequisites pending; no application code yet
- **Current SDLC phase:** Gate 5 complete — prerequisites before Gate 6 (Slice 1)
- **Current task:** Complete prerequisites (own Git repo, Supabase dev/prod projects, `.env.local`), then start Slice 1

> This is a concise handoff, not a conversation transcript. Update it after every meaningful session. Never invent completed work or test results.

## 0. Completed this session (2026-12-25) — Gate 5 plan, price baseline, optional ID capture

- Wrote `docs/implementation-plan.md` (v1.0): all 9 approved vertical slices with user outcome, scope, affected tables, acceptance criteria, security checks, and tests; detailed Slice 1 scope (scaffold, `users` + `audit_logs` migration with RLS/revoke lockdown, sign-in, forced password change, permission helper, Owner user management, one-time Owner seed script); prerequisites; cross-slice definition of done; open items.
- **Price correction (owner clarification):** the printed board was only used for HotBrew product/flavor names as instructed; the product list and prices came from the owner. Prices on the list are the confirmed current baseline (no "outdated board/provisional" caveat); Owner/Manager can still edit prices in the system. Removed the blanket "provisional" wording from the docs.
- **Optional Senior/PWD ID capture (owner-approved):** `discounts.id_type` (`senior`/`pwd`) and `discounts.id_number` are nullable; the discount applies with or without them; stored only on `discounts`; excluded from `audit_logs`, reports, CSV exports, logs, and error messages; not shown to Barista; no ID image; validation trims and caps length (e.g. 64).
- Updated docs: `docs/implementation-plan.md` (v1.1 — Slice 2 seed wording; Slice 4 optional ID scope/AC/tests; Slice 6 note; open items), `docs/PLAN.md` (confirmed decisions, rules, privacy, BB-DEC-021, open items), `docs/TODO.md`, `docs/specifications/menu-and-ordering.md` (v0.4), `data-model.md` (v0.3), `security.md` (v0.3), `payments-discounts-refunds.md` (v0.4), `roles-permissions.md` (v0.5), `requirements-register.md`, `ux-flows.md` (v0.3), `test-strategy.md` (v0.3), `docs/decisions/004-money-and-refund-rules.md` (2026-12-25 amendment), and this handoff.
- No application code, schema, migrations, dependencies, or tests created or run. Git repository still not initialized for `BigBrew_Project`.

## 1. Completed 2026-12-24 — Gate 4 owner review

- Owner reviewed all Gate 4 outputs (`data-model.md`, `security.md`, `ux-flows.md`, `test-strategy.md`); ADR-007 was already accepted.
- Approved decisions:
  - **Data model and stock:** negative stock blocked; whole integer units only; free-text stock reasons (required for Usage/Out, Adjustment, Physical Count; optional for Stock In); `settings` table dropped (17 tables); first name required (asked once per order); `users.must_change_password` added; refund rounding rule finalized; per-task remake cap `1..ordered qty` with no cumulative cap; no Senior/PWD ID column in v1 (amended 2026-12-25 — optional `id_type`/`id_number` on `discounts`; see §0); keep all records in v1.
  - **Security and accounts:** password minimum 8 characters, no forced rotation; 8-hour idle timeout + sign out at shift end; Owner sets a temporary password and the staff member is forced to change it on first sign-in; Owner MFA deferred; Manager can edit menu/prices; remakes recorded by Cashier/Manager/Owner and marked Done by Barista/Owner; Claimed marked by Owner/Manager/Cashier.
  - **UX:** English-only UI; first name asked once at order start/review; cart preview shows Subtotal only (discount breakdown on the Placed order screen); Manager bottom nav includes Menu; resolved all open UX items.
  - **Tests:** Vitest + Playwright approved (install in Slice 1); integration tests run on the dev Supabase project with unique run IDs + cleanup; Playwright MCP available for interactive checks; Net Sales formula confirmed; Top 5 = top 5 in the selected period; refund rounding example + AUTH-07/AUTH-08 tests added.
  - **Operations:** no fixed stock count schedule (Owner/Manager anytime); WiFi-down fallback is manual paper; backups are encrypted SQL files in the Owner's cloud drive with 2FA and restricted access; prices from the owner list were confirmed as the current baseline on 2026-12-25 (see §0).
- Approved **Gate 5 plan (recorded 2026-12-25 in `docs/implementation-plan.md`):** 9 vertical slices (auth → menu → order → payment → queue → refund → inventory → reports → hardening), the detailed Slice 1 scope, and the one-time Owner seed script approach.
- Updated all affected docs (see §4). No code, schema, migrations, or tests created.

## 2. Confirmed facts

| Area | Confirmed |
|---|---|
| Business | BigBrew milk tea shop; **one branch**; **staff-only** system |
| People | Owner (off-site), Manager, Cashier, Barista; each has their own phone |
| Devices | Phones; **WiFi at the counter**; no offline mode; WiFi-down fallback = manual paper, records entered when connected |
| Current process | Paper-based; no computer at the counter |
| Menu | 5 categories, 46 flavors, 2 sizes, 8 paid add-ons; one included add-on per category |
| Prices | Milk Tea / Fruit Tea / Ice Coffee / HotBrew: ₱29 Medio / ₱39 Grande; Praf: ₱49 / ₱59; **confirmed current baseline** (owner clarification 2026-12-25), Owner/Manager can still update in the system |
| Order options | Sugar 25/50/75/100%; Fruit Tea tea/water; **per-drink** note; **first name required, asked once per order** |
| Payment | Cash + GCash static QR; cashier visually checks the screenshot; **no server verification**; label "manually marked as paid" |
| Discount | Senior/PWD 20% on the whole order, including add-ons; Cashier/Manager/Owner applies; **optional** ID type (`senior`/`pwd`) + number stored only on `discounts` when provided; never in audit logs, reports, CSV, or logs; no ID image (owner-approved 2026-12-25) |
| Money | Integer centavos; discount first, then truncate the final total; all payment methods |
| Order status | Fulfillment: Placed → Paid → Preparing → Ready → Claimed; Cancelled before payment. Money/refund state derived separately: Unpaid, Paid, Partially Refunded, Refunded |
| Permissions | Preparing/Ready and remake Done: Barista/Owner. Claimed: Owner/Manager/Cashier. Remake recorder: Cashier/Manager/Owner. Menu/prices: Owner/Manager. Users: Owner only |
| Refund/remake | Per drink (unit); partial refund = truncated discounted drink price; the refund completing a full refund equals `payable − already refunded` with remainder on the last refund line (can exceed ₱1 for multi-drink orders); cash only; refunds after Claimed need Manager/Owner approval; remake default remedy, task Pending → Done on barista queue; per-task qty `1..ordered qty`, no cumulative cap |
| Accounts/session | Password min 8 chars, no forced rotation; Owner temp password + forced password change on first sign-in (`must_change_password`); 8-hour idle timeout + sign out at shift end; no public signup; Owner MFA deferred |
| UI language | English only |
| Inventory | Ingredient-level; manual stock movements; units pack/bottle/piece; **whole integer units only**; **negative stock blocked**; free-text reasons (required except Stock In); no fixed count schedule; no auto-deduct; no cost tracking |
| Reports | Sales summary, top 5 in selected period, peak times, top by category, low/out of stock, stock log; CSV/print; **no profit**; **Net Sales = Gross Sales − Discounts − Truncation − Refunds** |
| Retention | Keep all records in v1; no auto-delete or archive |
| Architecture | Modular monolith |
| Stack | Next.js + TypeScript + Tailwind CSS |
| Auth and DB access | Supabase Auth + `@supabase/ssr`; Drizzle ORM + `drizzle-kit`; server-side role checks; Supabase Data API locked down (ADR-007) |
| Database | Supabase Free PostgreSQL (separate development and production projects) |
| Hosting | Vercel Hobby; free `*.vercel.app` domain; custom domain deferred |
| Backups | Manual SQL exports: encrypted SQL file in the Owner's cloud drive with 2FA and restricted access; weekly + before migrations/major deploys; restore drill required before go-live |
| Testing | Vitest + Playwright approved (not installed); integration tests on dev Supabase project only; synthetic/fake data only |

## 3. Repository and implementation state

- Repository: documentation only. No application code, package manifest, test tooling, schema, or migrations.
- Git: `BigBrew_Project` is now its **own Git repository** (`main`, root commit `c2a732f`: `AGENTS.md`, `docs/`, `.gitignore`; no secrets). No remote yet. The home folder `C:\Users\micha` still has its own unrelated changes; never commit those here.
- Database: Supabase Free **development project created**; `.env.local` has the dev keys (not committed). Connection not yet tested (no app code). Production project not created yet.
- Hosting/deployment: not set up yet.
- Backups: not implemented; restore procedure not written or tested.
- Payment provider integration: none (manual recording only).
- Application tests: none — no application code exists. Vitest + Playwright are approved; installation starts with the Slice 1 scaffold.
- Security controls: planned in `security.md`; none implemented or verified yet.

## 4. Documentation changed or created in the 2026-12-24 session

Updated:

- `docs/specifications/data-model.md` (v0.2) — removed `settings` (17 tables); added `users.must_change_password`; `customer_first_name` required; refund allocation rule with example; closed all §8 schema decisions.
- `docs/specifications/security.md` (v0.2) — password/session/account/MFA decisions; role matrix updates; negative stock block; backup storage; WiFi fallback; §11 decisions.
- `docs/specifications/ux-flows.md` (v0.2) — English-only UI; first name asked once at order start/review; cart preview Subtotal only; Manager nav Menu; remake cap; resolved all UX items.
- `docs/specifications/test-strategy.md` (v0.2) — tooling approved; dev Supabase project; Net Sales/Top 5; stock reasons; REF-03 rounding example; AUTH-07/AUTH-08; §7 remaining only backup drill.
- `docs/specifications/payments-discounts-refunds.md` (v0.3) — added BR-REF-010..012 and AC-PAY-013/014; resolved open questions.
- `docs/specifications/inventory.md` (v0.2) — added BR-INV-008..011; updated validation/retention; resolved open questions.
- `docs/specifications/reports.md` (v0.2) — confirmed Net Sales formula and Top 5 in selected period; resolved retention.
- `docs/specifications/menu-and-ordering.md` (v0.3) — Manager menu edit; required first name asked once; Claimed roles.
- `docs/specifications/roles-permissions.md` (v0.4) — matrix update; BR-AUTH-011..015; AC-AUTH-011..014; data requirements; open questions resolved.
- `docs/specifications/requirements-register.md` — statuses, rules, traceability, remaining open list.
- `docs/decisions/004-money-and-refund-rules.md` — dated amendment for the refund allocation rounding rule.
- `docs/PLAN.md` — Gate 4 complete / Gate 5 next; confirmed decisions rows; refund rounding; NFR language/retention; BB-DEC-009/010 closed; BB-DEC-020 added; remaining open items; SDLC status.
- `docs/TODO.md` — rewritten for Gate 5 plan, prerequisites, Slice 1, remaining confirmations, and resolved reference.
- `docs/PROGRESS.md` — this handoff.

Gate 5 plan created 2026-12-25: `docs/implementation-plan.md`.

## 5. Tests and verification

- Application tests: none run — no application code or test runner installed.
- Lint/type checks/build: none run.
- Documentation check: manual edits applied with grep checks for leftover "Open"/Taglish strings in the Gate 4 docs; no automated docs check.
- Security verification: none. Data API lockdown, role checks, transactions, idempotency, and backup restore are planned only and must be tested once implemented.
- Shop workflow verification: owner confirmations this session (see §1); no new shop observation.
- Price list: **confirmed** as the current baseline by the owner on 2026-12-25 (owner-provided list; HotBrew names from printed board as instructed). Owner/Manager can still update prices in the system.
- Senior/PWD ID record-keeping: **optional** (owner-approved 2026-12-25) — `discounts.id_type` + `id_number`, stored only on the discount, excluded from audit logs/reports/CSV/logs; not yet verified with an accountant (compliance requirement not assessed, capture is available if needed).

## 6. Open questions and blockers

Owner/business (soft, not blocking Gate 5 documentation):

- "Rev Velvet" spelling; whether the Crush Oreo add-on is still current.
- Report priority order.

Before implementation:

- [x] Record the Gate 5 plan in `docs/implementation-plan.md` (done 2026-12-25).
- [x] Initialize `BigBrew_Project` as its own Git repository (done 2026-12-25; `main`, root commit `c2a732f` with docs + `.gitignore` only).
- [x] Dev Supabase Free project created; `.env.local` filled (gitignored) + `.env.example` committed (2026-12-25). Uses new key names: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` + `SUPABASE_SECRET_KEY`; `DATABASE_URL` = transaction pooler (6543) + `?sslmode=require`.
- [ ] Create the Supabase Free production project (not needed until go-live prep).
- [ ] Write and test the manual backup restore procedure before go-live.
- [ ] Install approved test tooling during the Slice 1 scaffold.

No application code or schema until the prerequisites are set up.

## 7. Recommended next task

1. **Prerequisites:** initialize the project's own Git repo; create Supabase dev + prod projects; configure `.env.local` (names in `docs/implementation-plan.md` §4).
2. **Slice 1 (from `docs/implementation-plan.md` §5):** scaffold Next.js + TypeScript + Tailwind + Drizzle + `@supabase/ssr` + Vitest/Playwright; initial migration (`users`, `audit_logs`, RLS lockdown); first Owner seed script; sign-in; forced password change; Owner user management; permission helper; tests.
3. Confirm implementation choices noted in `implementation-plan.md` §7 before adding any dependency (validation library, script runner, session-idle enforcement).

## 8. Session handoff

### Start here next session

Read `AGENTS.md`, `docs/PLAN.md`, this file, and `docs/TODO.md`. Open `docs/implementation-plan.md` for the current slice and only the spec relevant to the task; do not load every spec by default.

### Current phase and task

- Phase: Gate 5 complete — prerequisites before Gate 6 (Slice 1).
- Task: complete prerequisites (own Git repo, Supabase dev/prod projects, `.env.local`), then start Slice 1 per `docs/implementation-plan.md`.

### Important context to preserve

- One branch; staff-only; no customer ordering, delivery, or rider features.
- Payment is manual. Never claim server-side payment verification; label "manually marked as paid".
- Inventory is ingredient-level and manual; whole units only; negative stock blocked; free-text reasons (required except Stock In); no fixed count schedule; no recipe auto-deduction and no cost tracking in v1.
- Money uses integer centavos; discount first, then truncate final total; store exact_total, payable, rounding_adjustment.
- Fulfillment status and money/refund state are separate; refunds never overwrite fulfillment history.
- Refunds are per drink (unit). Partial refund = truncated discounted drink price; the refund completing a full refund = `payable − already refunded`, remainder on the last refund line (can exceed ₱1 for multi-drink orders). Cash only; refunds after Claimed need Manager/Owner approval.
- Remake is the default remedy; recorded by Cashier/Manager/Owner; Pending → Done marked by Barista/Owner; per-task quantity cap `1..ordered qty`, no cumulative cap.
- Permissions: Preparing/Ready and remake Done = Barista/Owner; Claimed = Owner/Manager/Cashier; menu/prices = Owner/Manager; users = Owner only.
- Accounts: password min 8 chars, no forced rotation; Owner temp password + forced first-login change (`users.must_change_password`); 8-hour idle timeout + sign out at shift end; no public signup; Owner MFA deferred.
- Senior/PWD discount: optional `discounts.id_type` (`senior`/`pwd`) + `id_number`; discount works with or without them; stored only on `discounts`; never in audit logs, reports, CSV, or logs; no ID image (owner-approved 2026-12-25).
- English-only UI; first name required and asked once per order; `settings` table dropped (17 tables).
- Reports: Net Sales = Gross Sales − Discounts − Truncation − Refunds; Top 5 in selected period; no profit.
- Retention: keep all records in v1. Backups: encrypted SQL file in Owner's cloud drive with 2FA + restricted access; restore drill before go-live.
- Stack: Next.js + TypeScript + Tailwind + Supabase Free PostgreSQL + Vercel Hobby; modular monolith; free tier only.
- Auth/DB: Supabase Auth + Drizzle ORM; server-side role checks are the main guard; Supabase Data API locked down (RLS enabled, no permissive policies, revoke `anon`/`authenticated`); DB URL/service key server-only; migrations explicit, not auto-run on Vercel build; transaction pooler uses `prepare: false`.
- Test tooling approved: Vitest + Playwright (install in Slice 1); integration tests on dev Supabase project only; Playwright MCP for interactive checks.
- Approved **Gate 5 plan (recorded 2026-12-25 in `docs/implementation-plan.md`):** 9 vertical slices (auth, menu, order, payment, queue, refund, inventory, reports, hardening); Slice 1 scope = scaffold + migration (`users`, `audit_logs`, RLS) + first Owner seed script + sign-in + forced password change + Owner user management + permission helper + tests.
- Prices: owner-provided product list and prices are the confirmed current baseline (2026-12-25); only HotBrew product/flavor names follow the printed board as instructed. Owner/Manager can still update prices in the system; old orders keep snapshots.
- Confidential ingredient data, real customer records, costs, and secrets must stay out of the repository and docs.

### Next concrete action

Complete prerequisites (own Git repo, Supabase dev/prod projects, `.env.local`), then start Slice 1 as detailed in `docs/implementation-plan.md`.

### Current verification status

Documentation only. No application tests, migrations, security checks, payment transactions, backups, or deployments have been run.
