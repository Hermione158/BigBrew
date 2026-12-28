# BigBrew — Implementation Plan (Gate 5)

- **Status:** Approved in conversation 2026-12-24; recorded 2026-12-25; order input validation rules confirmed 2026-12-27 (ADR-009); Orders history page (BB-FR-010) approved addition 2026-12-28; same-day refund/remake window approved 2026-12-28 (ADR-004 amendment)
- **Version:** 1.4
- **Last updated:** 2026-12-28
- **Owner:** Project owner
- **Related:** `docs/PLAN.md`, `docs/PROGRESS.md`, `docs/TODO.md`, `docs/decisions/ADR-006`, `docs/decisions/ADR-007`, `docs/decisions/ADR-009`, `docs/specifications/*`
- **Applies to:** v1 only (staff-only, one branch, Next.js + TypeScript + Tailwind, Supabase Free PostgreSQL + Auth, Drizzle ORM, Vercel Hobby)

## 1. Purpose

Turn the approved v1 requirements into **nine small vertical slices** built one at a time. Each slice must leave the app working, testable, and documented before the next starts. This plan does not change any approved business rule; where the specs disagree with this document, the specs and ADRs win.

## 2. How we work

- **One slice at a time.** Finish a slice's acceptance criteria and tests before starting the next. If implementation reveals a conflict with a spec or ADR, stop and ask instead of patching around it.
- **Prerequisites first.** Do not scaffold code until the prerequisites in §4 are done.
- **Vertical, not horizontal.** Each slice adds its schema, server logic, screens, permissions, audit, and tests together.
- **Server is the source of truth.** Prices, discount, truncation, refunds, stock, and every permission check happen on the server. UI visibility is never the security control.
- **No silent scope creep.** No recipe auto-deduction, cost/profit, payment gateway, customer accounts, delivery, or offline mode.
- **Verification:** after each slice run typecheck, lint, build, and the relevant tests (unit + integration on the dev Supabase project, plus E2E where listed). Record exact commands and results in `docs/PROGRESS.md`. Never claim a check ran if it did not.
- **Script names** (`npm run ...`) are defined in `package.json` during Slice 1 and reported in `PROGRESS.md`; do not assume names before then.
- **Data safety:** synthetic/fake data only in dev/tests/docs; never real ingredient names, customer records, costs, or secrets in the repository. Integration tests run only on the **development** Supabase project with unique run IDs and cleanup of only what the test created.

## 3. Slice overview

| Slice | Outcome | Main tables | Key rules | Depends on |
|---|---|---|---|---|
| 1 | Staff sign-in, roles, staff accounts | `users`, `audit_logs` | RBAC, forced password change, 8h idle, Data API lockdown | Prerequisites |
| 2 | Menu catalog and price/availability management | `categories`, `products`, `price_rules`, `add_ons`, `included_add_ons` | Category + size pricing; included add-on free; Owner/Manager edit | 1 |
| 3 | Order creation and pricing | `orders`, `order_items`, `item_add_ons` | Snapshots, first name required, per-drink options, idempotency | 2 |
| 4 | Discount and manual payment recording | `payments`, `discounts` | 20% discount, truncation, manual "marked as paid" | 3 |
| 5 | Barista queue and fulfillment statuses | (uses `orders`, `order_items`) | Strict transitions; role-specific queue payload | 4 |
| 6 | Refund and remake handling | `refunds`, `refund_lines`, `remakes` | Per-drink caps; full-refund top-up; cash only; Pending → Done | 5 |
| 7 | Ingredient inventory and stock log | `ingredients`, `stock_movements` | Manual movements; negative blocked; whole units; reasons | 1 (independent of 2–6) |
| 8 | Reports, CSV export, print | (read models over all tables) | Net Sales formula; Top 5 in period; Asia/Manila | 4, 6, 7 |
| 9 | Audit review, hardening, backup restore drill | `audit_logs` (view only) | Full regression, security checks, restore test | 1–8 |

Notes:

- Slices 2–6 follow the counter workflow; Slice 7 can be done in parallel with 2–6 if the owner prefers, but the default order above is sequential.
- Slice 8 needs real refund and stock records to reconcile against, so it comes after 6 and 7.

---

## 4. Prerequisites (before Slice 1)

- [x] **Own Git repository:** initialized as its own repo 2026-12-25 (`main`, docs + `.gitignore`; `.env.local` ignored).
- [x] **Development Supabase project:** created 2026-12-25; public signup disabled (verified); migration applied 2026-12-26.
- [ ] **Production Supabase project:** still open — create before go-live only (separate Free project; never point preview/dev at production).
- [x] **Local env:** `.env.local` (gitignored) with dev values; `.env.example` committed with **names only**:
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (browser-safe, Auth only; Supabase publishable key `sb_publishable_...`, replaces legacy anon key)
  - `SUPABASE_SECRET_KEY`, `DATABASE_URL` (server-only; never `NEXT_PUBLIC_`, never in docs/logs; Supabase secret key `sb_secret_...`, replaces legacy service_role key; `DATABASE_URL` uses the transaction pooler on port 6543 with `?sslmode=require`)
- [x] **Supabase Auth settings (dev):** public signup disabled; idle timeout enforced app-side with a signed `bb_idle` cookie (8 hours) and verified in Slice 1 tests; cookie flags checked (production cookies `secure`; `bb_idle` HttpOnly).
- [ ] **Backup procedure:** write the manual encrypted SQL backup + restore steps before go-live; the restore drill happens in Slice 9 (REC-01). Deferred.

---

## 5. Slice details

### Slice 1 — Authentication, roles, and staff accounts (detailed)

**User outcome:** A staff member signs in on their phone with their own account. A new or reset account must set its own password (min 8 characters) before using the app. The Owner can create staff accounts, change roles, reset passwords, and deactivate accounts. Every role is checked on the server, and the Supabase Data API exposes nothing.

**Scope:**

1. **Scaffold:** Next.js (App Router) + TypeScript + Tailwind CSS; Drizzle ORM + `drizzle-kit`; `postgres` driver (`prepare: false` for Supabase transaction pooler); `@supabase/ssr`; Vitest + Playwright; `.env.example`. Keep one module folder per domain (`auth/users`, `menu`, `ordering`, `payments`, `fulfillment`, `inventory`, `reports`, `audit`) and shared server helpers (DB client, Supabase clients, permissions). Plain Tailwind components first — no UI kit or icon dependency.
2. **Initial migration:** `user_role` enum + `users` and `audit_logs` tables exactly as in `data-model.md` §6.1 (indexes, FKs `RESTRICT`, timestamps). Add migration SQL that, for every app table: enables RLS with **no permissive policies** and revokes all privileges from `anon` and `authenticated`. Apply to development first; inspect generated SQL before applying. Migrations are explicit commands, never auto-run on Vercel build.
3. **Supabase Auth wiring:** server/browser clients with `@supabase/ssr`; middleware refreshes cookies but is never the only guard. Server verifies the auth user (`getUser()`), then loads the active `users` row. No public signup UI; signup disabled in Supabase. Sign-in and sign-out screens/actions with generic wrong-credential error (no account enumeration).
4. **Session and account gating:** inactive or missing `users` row is denied on every request even with a valid auth token. Deactivation sets `is_active=false` and revokes/bans the auth user so existing sessions stop. Enforce the **8-hour idle timeout** (verify Supabase settings; if it cannot enforce idle time, track last activity server-side and require sign-in again). Sign out is reachable from every screen.
5. **Forced password change:** when `users.must_change_password = true`, every app screen and action redirects/blocks to a "Set your new password" form until the user sets a password of at least 8 characters; then clear the flag. Works for new accounts and Owner resets.
6. **Permission helper:** one server module, deny by default, mapping role → allowed permissions from `roles-permissions.md` §3. Every page, server action, and route handler calls it (in addition to auth). New permissions are added to this helper and tested as slices grow.
7. **Owner user management (Owner only):** list staff; create account (name, email, role, temporary password) via server-only Supabase Admin API + insert `users` row with `must_change_password = true`; edit name/role; reset password via new temporary password; deactivate/reactivate (revoke sessions). No delete action. Protect the **last active Owner** (cannot be deactivated, demoted, or removed). Every create/role change/reset/deactivation writes an `audit_logs` row in the same transaction (or immediately after auth action with safe failure handling and no secrets in audit data). Temporary passwords are never logged or stored in app tables.
8. **Role-aware shell basics:** sign-in, set-password, Owner Users screen, a simple role-appropriate home placeholder per role, sign-out. Clear loading, error, permission-denied, and session-expired states; 44px tap targets; English-only copy.
9. **One-time Owner seed script:** manual server script run against a chosen project (dev first, then prod after a backup). Reads `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, plus owner name/email and a temporary password from local shell env (never committed). Creates the Supabase Auth user (email confirmed) with the temporary password, then inserts the `users` row with role `owner` and `must_change_password = true`. Safeguards: refuses if an active Owner already exists; refuses a temporary password shorter than 8 characters; prints only non-secret summary (user id, email, role); no password in output, history files, or audit data. The Owner changes the password on first sign-in.

**Affected tables:** `users`, `audit_logs` (`user_role` enum). No other tables yet.

**Acceptance criteria:**

- **IP1-01:** Valid active staff signs in with email + password and lands on their role-appropriate home; wrong credentials show a generic error that does not reveal whether the email exists. *(AC-AUTH-001)*
- **IP1-02:** A new or reset account signing in with the temporary password must set a new password (min 8 chars) before any app screen or action is accessible; normal access works after. *(AC-AUTH-011)*
- **IP1-03:** Only the Owner can list/create/edit/deactivate staff accounts; Cashier, Barista, and Manager are denied by the server on direct calls. *(AC-AUTH-006)*
- **IP1-04:** Creating an account, changing a role, resetting a password, or deactivating/reactivating writes an audit row with actor, action, entity, before/after (as applicable), and timestamp; no password or temp password appears in audit data. *(AC-AUTH-008)*
- **IP1-05:** The last active Owner cannot be deactivated, demoted, or removed.
- **IP1-06:** A deactivated user is denied on the next request even with an existing session; a valid auth user without an active `users` row is denied. *(AUTH-03)*
- **IP1-07:** No activity for more than 8 hours requires signing in again; sign out is available on every screen. *(AC-AUTH-007/014)*
- **IP1-08:** With the publishable/anon key, the Supabase Data API cannot read or write `users` or `audit_logs` (RLS enabled, no permissive policies, `anon`/`authenticated` privileges revoked). *(SEC-01)*
- **IP1-09:** The Owner seed script creates exactly one first Owner with a temporary password and `must_change_password = true`; it refuses when an active Owner already exists and does not print secrets.
- **IP1-10:** Service-role key and database URL never appear in the browser bundle or `NEXT_PUBLIC_*` variables. *(SEC-03)*

**Security checks:** RLS + revoked grants on both tables (tested, not just reviewed); server-only secrets; role read from `users.role` in PostgreSQL, never from client input or JWT metadata; generic sign-in errors; last-Owner protection; inactive-user denial on every server entry point; audit written atomically; passwords handled only by Supabase Auth; temp passwords not logged; security headers sanity check.

**Tests:**

- Unit: permission helper allow/deny per role; password length validator (min 8); idle-session check; audit payload excludes secrets.
- Integration (dev Supabase): user create/role change/deactivate/reset + audit rows; rollback leaves no partial write; last-active-Owner rejection; inactive and missing-profile denial; Data API lockdown check (`anon`/`authenticated` denied on `users`, `audit_logs`).
- E2E (few, dev/preview): sign-in → forced password change → home; Owner creates staff user and new user completes first sign-in; non-owner cannot open Users; sign out. *(AUTH-01, 02, 03, 05, 07, 08, SEC-01)*
- Manual: verify Supabase public signup is disabled and cookie flags/expiry behavior per current docs.

**Done when:** IP1-01..10 have evidence; typecheck, lint, and build pass; `docs/PROGRESS.md` records commands/results and the real script names.

---

### Slice 2 — Menu catalog and menu/price management

**User outcome:** Owner and Manager can see the full menu (5 categories, 46 flavors, 2 sizes, 8 paid add-ons, one included add-on per category) and edit names, prices, availability, and included add-ons on a phone. Cashiers see only active items when ordering. Changes are audited and later menu edits never change old orders.

**Scope:**

- Migration: `categories`, `products` (with `sub_group` for Praf), `price_rules`, `add_ons`, `included_add_ons`, enums, indexes, constraints per `data-model.md` §6.2. RLS lockdown on all new tables.
- Seed the owner-confirmed menu list from `menu-and-ordering.md` §7 with the confirmed prices (explicit seed/migration step; price baseline confirmed 2026-12-25; Owner/Manager can still edit prices in the system). No confidential data here — menu is public menu data.
- Owner/Manager screens: menu overview by category; edit category display order/active; add/edit flavor, Praf sub-group, active; edit price per category + size (integer centavos); add/edit add-on price and active; set one included add-on per category.
- No delete path — deactivate only. Inactive categories/flavors/add-ons hidden from ordering reads.
- Audit every name/price/active/included-add-on change with actor and before/after.
- Cashier/Menu read model returns active categories → flavors → prices → included add-on + paid add-ons; Barista has no menu management access.

**Affected tables:** `categories`, `products`, `price_rules`, `add_ons`, `included_add_ons`, `audit_logs`.

**Acceptance criteria:**

- **IP2-01:** Menu shows the confirmed 5 categories, 46 flavors, 2 sizes, 8 paid extras + included-only Whipped Cream (9 add-on rows), and one free included add-on per category (5 included mappings). *(AC-MENU-001/004; ADR-008)*
- **IP2-02:** Owner and Manager can update a price, availability, or add-on; the change is audited (actor, before/after); Cashier and Barista are denied by the server. *(AC-AUTH-012, BB-FR-002)*
- **IP2-03:** Price is per category + size; same-named flavors/add-ons in different categories remain distinct (`UNIQUE(category_id, name)`; add-on names separate). *(BR-MENU-001/007)*
- **IP2-04:** Inactive categories/flavors/add-ons are hidden from the ordering menu read; no delete action exists.
- **IP2-05:** Only one included add-on per category can exist (`included_add_ons` PK).

**Security checks:** manage-menu permission on every mutation; input validation (names/lengths, non-negative integer centavos, enum size, booleans); parameterized queries; audit in the same transaction; RLS lockdown on new tables.

**Tests:** unit — price/input validation, included-add-on rule; integration — edits + audit rows, unique constraints, permission denials, inactive filtering, rollback on audit failure; E2E smoke — Manager edits a price and it is audited.

---

### Slice 3 — Order creation and pricing

**User outcome:** A Cashier/Manager/Owner builds an order on a phone: first name once, then category → flavor → size → sugar → (Fruit Tea base) → included add-on shown free → extra paid add-ons → per-drink note → quantity. The server calculates and snapshots prices; confirming saves the order as **Placed** and a double-tap/retry never creates two orders.

**Scope:**

- Migration: `orders`, `order_items`, `item_add_ons`, enums, checks, indexes per `data-model.md` §6.3. RLS lockdown.
- Server pricing module (integer centavos): unit price = category+size base + paid add-on prices; line total = unit × quantity; subtotal = sum of line totals; discount 0; exact total = subtotal; payable = `floor(exact_total / 100) * 100`; rounding adjustment = exact − payable. Keep generic so Slice 4 reuses it.
- Order confirmation transaction: validate first name (required; trimmed non-empty; max 100 chars; at least 2 letters; no digits; Unicode letters/spaces/period/hyphen/apostrophe only — owner-confirmed 2026-12-27, ADR-009; never silently drop/change), active menu items/prices, size, sugar (25/50/75/100), Fruit Tea base required only for Fruit Tea, quantity ≥ 1, add-on rules (included row free with `price_centavos = 0`; extras paid); snapshot product/category/size/prices/notes; insert order + items + item add-ons under the client `idempotency_key` (duplicate key returns the existing order). Reject unavailable/changed items clearly instead of silently repricing.
- Cancel: `placed` order with no payment → `cancelled`; nothing else cancellable.
- Mobile screens: first-name step/field, category grid, flavor list, drink options with live preview, cart review with Subtotal only + Edit/Remove + Add another drink, Confirm. Connection loss keeps the cart in memory, shows "No connection. Not saved yet.", retry uses same idempotency key. Buttons disabled while pending.
- Order detail screen (Placed · Unpaid) showing lines and totals; primary actions appear in Slice 4.

**Affected tables:** `orders`, `order_items`, `item_add_ons`, `audit_logs` (status cancel), reads from menu tables.

**Acceptance criteria:**

- **IP3-01:** Milk Tea Grande defaults to ₱39 + included Pearls free; extra Pearl adds ₱10; a mixed order subtotal equals the sum of line totals. *(AC-MENU-001/002/008; MON-02)*
- **IP3-02:** Fruit Tea without Tea-Based/Water-Based cannot be confirmed; missing/invalid first name (single letter, digits, disallowed characters, over 100 chars), missing size/sugar, and quantity < 1 are rejected on the server. *(AC-MENU-003/011/012; BR-MENU-009; ADR-009)*
- **IP3-03:** Confirming creates Placed order + items + add-ons in one transaction with snapshot prices; later menu price changes do not alter the order; unavailable items are rejected. *(MON-04)*
- **IP3-04:** Same idempotency key retried/double-tapped returns the same order with no duplicate rows; forced failure rolls back all rows.
- **IP3-05:** Barista cannot open order creation or read order prices; only Owner/Manager/Cashier can create/cancel orders.
- **IP3-06:** Cancel works only from Placed with no payment; paid/preparing/ready/claimed orders cannot be cancelled.

**Security checks:** order permission on every action; server-side validation at trust boundary; price/availability read from DB, never client; parameterized queries; RLS lockdown; audit for cancellation; safe errors; cart preserved on connection loss.

**Tests:** unit — pricing (base, included/paid add-ons, quantity, truncation with zero discount), validation; integration — order transaction, idempotent duplicate, rollback, snapshot immutability, unavailable rejection, cancel transitions, permission denials; E2E — full phone order creation and cancel.

---

### Slice 4 — Senior/PWD discount and manual payment recording

**User outcome:** The Cashier/Manager/Owner applies a 20% Senior/PWD discount after checking the physical ID, sees exact total, truncation, and payable separately, then marks the order paid as Cash or GCash. The UI and records say **"manually marked as paid"** — never "verified". The paid order enters the barista queue.

**Scope:**

- Migration: `payments`, `discounts`, enums, `UNIQUE(order_id)`, checks per `data-model.md` §6.4. RLS lockdown.
- Discount action (Owner/Manager/Cashier): only on an unpaid Placed order with no existing discount; writes `discounts` row (20% of subtotal; optional `id_type` (`senior`/`pwd`) and `id_number` when the ID is shown — blank allowed; otherwise after trimming must exactly match 19-character `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens) for both Senior and PWD — owner-confirmed 2026-12-27, ADR-009; invalid rejected clearly with no auto-strip/silent drop; DB check constraint; never in audit/reports/CSV/logs), recalculates `discount_centavos`, `exact_total_centavos`, `payable_centavos`, `rounding_adjustment_centavos`, audit — one transaction. No stacking; second attempt rejected. Confirmation sheet reminds ID check; ID type/number fields are optional and blank ID never blocks the discount; invalid entered ID blocks until fixed or cleared; no ID image is captured.
- Payment action (Owner/Manager/Cashier): choose Cash or GCash; confirmation sheet shows method + payable and GCash reminder that the system does not verify; transaction inserts `payments` (`status = manual_paid`, `amount = payable`), updates `orders.fulfillment_status` `placed → paid` (conditional update), writes audit. Duplicate/retry returns conflict/current state — never a second payment. Cannot mark paid when cancelled.
- Order screen states: Unpaid/Paid shown separately from fulfillment; money state derived (Unpaid/Paid; refund states come in Slice 6). Wording check across UI.
- Barista role has no access to discount/payment actions or data.

**Affected tables:** `payments`, `discounts`, `orders`, `audit_logs`.

**Acceptance criteria:**

- **IP4-01:** ₱71.00 order with Senior/PWD → discount ₱14.20, exact ₱56.80, truncation ₱0.80, payable ₱56.00; same truncation for Cash and GCash. *(AC-PAY-003; MON-01; MON-03)*
- **IP4-02:** Discount writes discount row + totals + audit atomically; second discount rejected; discount succeeds with empty ID fields; optional Senior/PWD ID type and valid-format number are saved only on `discounts` and never appear in audit, reports, CSV, or logs; invalid ID number is rejected clearly with no discount/totals/audit changes and no silent drop; Barista denied, Cashier/Manager/Owner allowed. *(MON-06; MON-07; VAL-02; AC-PAY-015/016/017/018/019; BR-DISC-004; ADR-009)*
- **IP4-03:** Marking paid writes payment (method, amount = payable, marked_by, time) + status `paid` + audit in one transaction; forced failure rolls back all three; second attempt/retry creates no second payment; amount always equals payable. *(MON-05)*
- **IP4-04:** GCash payment is labelled "manually marked as paid" everywhere; word "verified" never appears for payments. *(AC-PAY-001/002; BB-NFR-002)*
- **IP4-05:** Payment amount mismatch, unpaid/cancelled/already-paid orders are rejected cleanly.

**Security checks:** permission helper on discount/payment actions; server recalculation only; `UNIQUE(order_id)` + conditional status update for idempotency; audit atomicity; optional ID number blank or exact 19-character `RR-PPMM-BBB-NNNNNNN` format (server + DB check, no auto-strip/silent drop, errors don't echo it), kept only on `discounts`, excluded from audit payloads/logs/reports/CSV, role-limited display (not Barista); no secrets/card data/ID images; RLS lockdown. Before adding DB constraints, inspect existing dev rows and get explicit owner approval before any cleanup.

**Tests:** unit — discount/truncation math including already-whole totals and `.99` boundaries; optional ID field validation (valid format for Senior/PWD, blank allowed, invalid rejected); first-name validation; integration — discount + payment transactions, discount with and without ID fields, invalid ID/first-name rejection including direct DB check constraints, audit/report/CSV exclusion of ID number, duplicate prevention, rollback, audit, permission denials; E2E — apply discount (with valid ID fields and blank ID), invalid ID shows clear error and does not apply, invalid first name blocks order confirmation, mark GCash paid, see wording and paid state.

---

### Slice 5 — Barista queue and fulfillment statuses

**User outcome:** The Barista sees paid orders on their own phone, grouped Paid → Preparing → Ready, with drink details/notes but **no prices or payment details**, and marks Preparing then Ready. The Owner/Manager/Cashier sees the Ready order and marks it Claimed. Status transitions are strict and enforced on the server.

**Scope:**

- Queue queries: Paid orders and Preparing/Ready orders (not Claimed, not fully refunded — refund fields added in Slice 6); Barista projection omits all prices, discounts, payment methods, reports, audit fields.
- Status actions: `paid → preparing` and `preparing → ready` (Barista/Owner only); `ready → claimed` (Owner/Manager/Cashier). Conditional updates so concurrent devices get a refresh/conflict message instead of double transitions. Owner/Manager/Cashier may view the queue.
- Refund/remake status note: fully refunded orders leave the queue and cannot be claimed (enforced fully once Slice 6 adds refunds).
- Audit order status changes (who/when). Order screen shows fulfillment and money state separately.
- Empty/loading/error states, pull-to-refresh or refresh button, mobile cards.

**Affected tables:** `orders` (status updates), `order_items` (read), `audit_logs`.

**Acceptance criteria:**

- **IP5-01:** Valid transitions only: `placed → paid`, `paid → preparing`, `preparing → ready`, `ready → claimed`, `placed → cancelled`; skips/backwards/invalid states rejected. *(ORD-01)*
- **IP5-02:** Only Barista/Owner mark Preparing/Ready; Manager/Cashier denied by server on direct calls. Only Owner/Manager/Cashier mark Claimed; Barista denied. *(AC-AUTH-009/010/013; AUTH-06)*
- **IP5-03:** Barista queue/detail responses contain no price, discount, payment, report, or audit fields; Barista requests to those routes are denied. *(AUTH-04)*
- **IP5-04:** A fully refunded order (once Slice 6 exists) is excluded from the queue and cannot be marked Claimed.
- **IP5-05:** Conflicting updates from two devices show a clear refresh message; no invalid transition is written.

**Security checks:** role checks on every status route; record-level state checks; barista projection minimized server-side; conditional updates; RLS lockdown unchanged.

**Tests:** unit — transition table and role matrix for each action; integration — conditional updates, concurrent conflict, barista payload shape, audit rows; E2E — barista marks Preparing/Ready, cashier marks Claimed.

---

### Slice 6 — Refund and remake handling

**User outcome:** From any order paid on the same Asia/Manila day (including Claimed), a Cashier/Manager/Owner can record a **remake** (default remedy, no money moves, appears Pending on the barista queue until Barista/Owner marks Done). A **cash refund** is exceptional and only Manager/Owner can approve. Refunds are per drink, never exceed ordered quantity or payable, and a completed full refund returns exactly the original payable. After the payment day, the order screen shows the closed-window message instead of the Refund / remake controls.

**Scope:**

- Migration: `refunds`, `refund_lines`, `remakes`, enums, checks, indexes per `data-model.md` §6.4. RLS lockdown.
- Remake action (record: Cashier/Manager/Owner): per `order_item`, quantity `1..ordered quantity` per task (no cumulative cap), required reason, idempotency key; status `pending`, no money rows, no stock deduction. Mark Done (Barista/Owner): `pending → done` sets `completed_by/at`; one-way; conditional update. Pending remakes appear in barista queue even after order is Claimed.
- Refund action (approve: Manager/Owner only): requires existing payment, reason, cash only, idempotency key; lock order + item rows in transaction; re-check cumulative refunded quantity per item ≤ ordered quantity and cumulative refunds ≤ payable.
- Same-day remedy window (BR-REF-013, added 2026-12-28): both `recordRemake` and `approveRefund` reject when `payments.marked_at` is not on today's Asia/Manila date, with `Refunds and remakes are only allowed on the day the order was paid (Asia/Manila).`; no rows or audit are written. Idempotent retries check the existing idempotency key first; `completeRemake` is not blocked. The order screen hides the Refund / remake controls and shows the same message.
- Refund amount rule: partial = truncated discounted unit price × quantity; the refund that completes a full refund sets the order's total refunds equal to `payable_centavos` (`amount = payable − already refunded`), remainder above truncated line amounts placed on the last `refund_lines.amount_centavos` row of that refund. Worst-case remainder can exceed ₱1 for multi-drink orders.
- Derived money state: Unpaid / Paid / Partially Refunded / Refunded computed from payments + refunds; never stored on `orders`, never changes `fulfillment_status`. Fully refunded → excluded from barista queue and cannot be marked Claimed (update Slice 5 queries/rules). Partially refunded → refunded drinks marked; remaining drinks still move through preparation.
- UI: Refund/remake sheet with Remake recommended, Cash refund exceptional, server-calculated preview, confirmation, remaining refundable units; order detail shows e.g. `Claimed · Partially Refunded`. Audit every refund, refund approval, remake record/complete.

**Affected tables:** `refunds`, `refund_lines`, `remakes`, `orders` (read/lock), `order_items` (read/lock), `payments` (existence and `marked_at` check), `audit_logs`.

**Acceptance criteria:**

- **IP6-01:** Refund 1 unit from a line of quantity 3 succeeds; cumulative refunded quantity can never exceed ordered quantity; cumulative refunds can never exceed payable. *(REF-01/02)*
- **IP6-02:** Full refund returns the original payable, not the sum of per-drink truncations: 3 drinks × ₱31.00 with Senior/PWD → payable ₱74.00; two partial refunds ₱24.00 each; final refund ₱26.00; total ₱74.00 (remainder may exceed ₱1 for multi-drink orders). *(REF-03; AC-PAY-013)*
- **IP6-03:** Refund method is always cash, even for GCash-paid orders. *(REF-04; AC-PAY-009)*
- **IP6-04:** Only Manager/Owner can approve refunds; Cashier/Barista denied by server. Refunds allowed after Claimed; fulfillment status unchanged (`Claimed · Partially Refunded`/`Claimed · Refunded`). *(REF-05; AC-AUTH-005; AC-PAY-011)*
- **IP6-05:** Concurrent refunds where only one fits → exactly one succeeds under row locking; the other is rejected cleanly; duplicate idempotency key returns one refund. *(REF-06/07)*
- **IP6-06:** Remake record creates a Pending task visible to the Barista even for a Claimed order and moves no money or stock; quantity per task `1..ordered qty` with no cumulative cap; record roles Cashier/Manager/Owner; Done roles Barista/Owner only; `pending → done` one-way. *(REM-01; AC-PAY-005/012/014; AUTH-010)*
- **IP6-07:** Fully refunded order leaves the barista queue and cannot be marked Claimed; partially refunded order shows refunded drinks and remaining drinks keep moving.
- **IP6-08:** Refund and remake succeed on the Asia/Manila payment day and are rejected with no rows/audit once that day ends; retrying an already-recorded request next day still returns the recorded result; marking a Pending remake Done after midnight still succeeds; the order screen shows the closed-window message and no Refund / remake buttons. *(BR-REF-013; AC-PAY-020/021; REF-08)*

**Security checks:** role checks on record/approve/done; state checks (payment required, payment-day window, idempotency, caps); row locks (`FOR UPDATE`) and DB checks; audit in same transaction; no secrets; Senior/PWD ID number never copied into refund/remake/audit rows; RLS lockdown.

**Tests:** unit — refund allocation math (partial, completing, remainder, multi-drink), remake cap validation, and Manila same-day helper; integration — row-lock concurrency, caps, GCash→cash method, claimed-order refund, duplicate/old-day rejections, audit, permission denials, queue exclusion; E2E — record remake → barista marks Done; Manager partial refund then full refund; closed window after backdating `marked_at`.

---

### Orders history page (BB-FR-010) — approved addition 2026-12-28

**User outcome:** Owner/Manager/Cashier open `/orders` and see paid orders for Today (Asia/Manila) by default, or filter by inclusive `From`/`To` dates and optional customer first name (newest first). They can open an order to record a remake or approve a refund; unpaid and cancelled orders never appear.

**Scope:**

- Page `/orders` requires `take_order` (Barista denied); GET filter form (`From`, `To`, `Customer first name`, `Apply`); cards show customer first name, Manila date/time, combined status (`Paid`, `Paid · Partially Refunded`, `Claimed · Refunded`, …), payable/refunded amount, item summary, and `Open order` link; empty state and clear invalid/inverted-date errors.
- Read model joins payments (paid orders only), filters `[startUtc, endExclusiveUtc)` with UTC+8 day boundaries, escapes `%`/`_`/`\` in case-insensitive first-name search, computes derived money state/refunded total; never loads Senior/PWD ID or payment details.
- `Orders` nav/Home links for `take_order` roles; no DB migration, no new dependency; no pagination in v1.

**Affected tables:** reads `orders`, `order_items`, `payments`, `refunds`.

**Acceptance criteria:**

- **IP6.1-01:** Paid orders appear with items/status/payable; unpaid and cancelled orders are excluded; refunded orders stay with derived money state; no ID fields returned.
- **IP6.1-02:** Default Today (Asia/Manila), inclusive range boundaries, invalid/impossible and `To < From` errors; first-name search is case-insensitive/partial/escaped; Barista denied by server.

**Tests:** unit — Manila date/range helpers; integration — paid-only, boundary, search, refunded state, no ID data; E2E — Cashier finds paid order, unpaid excluded, Manager opens and refunds from history.

---

### Slice 7 — Ingredient inventory, stock movements, low stock, stock log

**User outcome:** The Owner manages ingredients (name, unit, threshold, active). Owner/Manager record manual Stock In, Usage/Out, Adjustment, and Physical Count on a phone. Negative stock is impossible, whole units only, reasons are free text (required except Stock In), low/out-of-stock is visible, and every movement is in the stock log with user and time. Orders and remakes never auto-deduct stock.

**Scope:**

- Migration: `ingredients`, `stock_movements`, enums, checks, indexes per `data-model.md` §6.5. RLS lockdown.
- Ingredient management: create/edit ingredient (Owner; Manager can set thresholds and view); unit `pack`/`bottle`/`piece`, one per ingredient; no cost field; no delete — deactivate. No real ingredient names in repo/tests (fake data only).
- Movements (Owner/Manager): Stock In (`quantity_delta > 0`, reason optional); Usage/Out (`delta < 0`, reason required); Adjustment (nonzero signed delta, reason required); Physical Count (counted quantity, reason required; delta may be zero; sets stock to counted quantity). Reject if result < 0 with current quantity shown. Whole integers only. Idempotency key per movement.
- Every movement: lock ingredient row, validate against locked current stock, insert movement + update `ingredients.current_quantity` + audit in one transaction.
- Derived low stock (`current_quantity <= low_stock_threshold`) and out of stock (`= 0`); stock log newest first with filters by ingredient/type/date; manual reference note (no schedule).
- No automatic deduction from paid orders or remakes (test it).

**Affected tables:** `ingredients`, `stock_movements`, `audit_logs`.

**Acceptance criteria:**

- **IP7-01:** Stock In 5 on current 3 → movement before 3/after 8, ingredient quantity 8, audit row, atomic. *(INV-01; INV-07; AC-INV-001/008)*
- **IP7-02:** Usage/Out or Adjustment that would go below zero is rejected; negative deltas without adjustment type rejected; zero-delta adjustment rejected; whole integers only. *(INV-02/03; AC-INV-002)*
- **IP7-03:** Missing reason rejected for Usage/Out, Adjustment, Physical Count; optional only for Stock In. *(INV-02)*
- **IP7-04:** Physical Count equal to current records zero delta and unchanged stock; different count sets stock to counted quantity with delta. *(INV-04; AC-INV-003)*
- **IP7-05:** Threshold boundary: quantity ≤ threshold flagged low; quantity 0 flagged out of stock. *(INV-05; AC-INV-004/005)*
- **IP7-06:** Concurrent movements cannot lose updates or produce negative stock (row lock re-check); duplicate idempotency key records one movement. *(INV-06/08)*
- **IP7-07:** Cashier/Barista denied stock changes; Owner/Manager allowed per rules (ingredient add/edit Owner only).

**Security checks:** role checks on every stock route; validation (integer, reason presence/length); parameterized queries; audit + stock update atomic under row lock; confidential ingredient data never in repo/docs/tests; RLS lockdown.

**Tests:** unit — movement rules, reason rules, low/out derivation; integration — atomic movement + audit, rollback, concurrency, idempotency, permission denials, no auto-deduction; E2E — record Stock In and Usage/Out; see low-stock badge and log entry.

---

### Slice 8 — Reports, CSV export, and print/PDF

**User outcome:** Owner/Manager open Reports, choose Today / This week / This month / Custom date / All time (Asia/Manila), and see reconciled sales summary, Top 5 items in that period, peak times, top category, low/out-of-stock, and stock log. They can export CSV whose values match the screen or print/PDF via the browser. No profit number appears.

**Scope:**

- Read-model queries over orders, order items, payments, discounts, refunds, stock movements with Asia/Manila period boundaries (timestamps stored UTC).
- Sales summary metrics: Gross Sales (paid orders' line totals before discounts/refunds; excludes cancelled), Discounts, Truncation, Refunds, **Net Sales = Gross − Discounts − Truncation − Refunds**, Transactions (paid orders), Items Sold, Average Sale (Net Sales ÷ Transactions; empty when 0).
- Top 5 items by quantity in the **selected period filter** (revenue secondary); peak customer times by hour/day/month; top category (quantity/revenue); low stock/out of stock; stock log.
- Filters: today, this week, this month, custom date range (reject end before start), all time. Empty period returns zeros/empty state, not NaN/error.
- CSV export (server-generated; values identical to screen; error returns clear error, never a partial file) and print stylesheet for browser print/PDF.
- No profit value or cost columns anywhere. Export warning: files contain sales data — store safely, do not commit to Git. Role check Owner/Manager only.

**Affected tables:** reads all business tables; no new tables.

**Acceptance criteria:**

- **IP8-01:** Mixed period with discounts, truncation, and refunds satisfies Gross − Discounts − Truncation − Refunds = Net Sales; summary, transactions, items sold, average sale shown. *(REP-01; AC-REP-001/003; AC-REP-004)*
- **IP8-02:** Top 5 reflects only the selected period filter; category/peak times follow Asia/Manila boundaries; empty period shows zeros/empty state. *(REP-01/02)*
- **IP8-03:** CSV values match screen values; export failure yields an error, not truncated/partial file; print layout fits a page. *(AC-REP-002)*
- **IP8-04:** Reports and exports allowed for Owner/Manager only; Cashier/Barista denied by server. *(AC-REP-005)*
- **IP8-05:** Low-stock/out-of-stock and stock log show current data with type, quantity, reason, user, timestamp; no profit field or cost data anywhere. *(AC-REP-006/007/008)*

**Security checks:** Owner/Manager permission on every report and export route; parameterized queries; date-range validation; CSV injection protection (escape leading formula characters); exports not logged with data; no secrets; no confidential test data.

**Tests:** unit — period boundary conversion (UTC ↔ Asia/Manila), Net Sales/average formulas, Top 5 tie/empty handling, CSV formatting; integration — reconciliation against mixed seeded dev data, filters, denied roles, low/out stock, report CSV matches query; E2E — open reports, switch filter, export CSV, print view.

---

### Slice 9 — Audit review, hardening, and backup restore drill

**User outcome:** The Owner can review sensitive audit history (who marked paid, applied discounts, approved refunds, changed stock/menu/roles). The app passes the full security and regression checks, and a manual backup has been restored successfully on the development project before go-live.

**Scope:**

- Owner audit log viewer (filter by date/actor/entity/action; read-only, append-only; no passwords/tokens/secrets in rows).
- Security hardening: security headers/CSP verified against current Next.js docs; CSRF/origin checks verified for server actions/routes; rate-limit considerations; dependency and secret scan; confirm no server-only env var leaks into client bundles; production Supabase settings checklist (signup disabled, MFA on dashboards, key hygiene).
- Full test pass: unit, integration (dev project), critical E2E smoke on development/preview (not production); mobile width + accessibility manual checklist (tap targets, focus, contrast, labels, error/empty/loading states).
- Write and execute manual **backup + restore drill (REC-01)**: encrypted SQL export from dev → restore into another dev database/clean schema → verify row counts/sample data; document procedure (without credentials) and date/result in `PROGRESS.md`. Weekly + before migrations/major deploys.
- Free-tier operations notes: manual unpause procedure; explicit production deployment steps requiring owner approval; do not auto-migrate on build.

**Affected tables:** `audit_logs` (read view; no new writes beyond existing actions).

**Acceptance criteria:**

- **IP9-01:** Owner can view and filter audit records; Cashier/Barista/Manager cannot open the audit view; no secret data appears in any audit row. *(BB-FR-019)*
- **IP9-02:** SEC-01 (Data API lockdown on all 17 app tables), SEC-02 (XSS/SQL injection payloads handled safely), SEC-03 (secrets not in client bundle; foreign-origin mutations rejected) pass.
- **IP9-03:** All money/refund/inventory/permission/duplicate suites and critical E2E smoke pass on development; typecheck, lint, build, and dependency audit pass with reported commands.
- **IP9-04:** REC-01 backup/restore drill on the dev project succeeds with matching data and is recorded in `PROGRESS.md`.
- **IP9-05:** Manual phone-width/accessibility and owner UAT checklist completed on fake data; known limitations documented (manual GCash check, no Owner MFA, free-tier pause, manual backups).

**Security checks:** full test-strategy §6 gates; secret scan of repo and client bundle; RLS/revoke verification across all tables; production readiness checklist (not switching production on without explicit approval).

**Tests:** security and regression suites as above; backup restore drill manual + documented.

---

## 6. Cross-slice definition of done

A slice is done only when:

1. Its acceptance criteria have test/manual evidence.
2. New schema has constraints, indexes, RLS lockdown, and a reviewed migration.
3. Every new action/page/route has a server permission check with allow/deny tests.
4. Sensitive writes write an audit row in the same transaction.
5. Typecheck, lint, build, and the relevant unit/integration/E2E tests pass (exact commands listed in `PROGRESS.md`).
6. Docs touched: `docs/PROGRESS.md` updated; `docs/TODO.md` trimmed; specifications updated only if the owner approves a rule change; ADR for any new significant technical choice or dependency.
7. No secrets, real ingredient data, real customer data, or exported business files committed.

## 7. Open items and assumptions (carried from `PLAN.md`)

Confirmed 2026-12-25:

- The owner-provided product list and prices are the confirmed current baseline; only HotBrew product/flavor names follow the printed board as instructed. Owner/Manager can still edit prices in the system; old orders keep snapshot prices.
- Senior/PWD ID capture is optional: `discounts.id_type` (`senior`/`pwd`) and `discounts.id_number` are stored only on the discount when provided; the discount applies with or without them; never in audit logs, reports, CSV, or logs; no ID image.

Confirmed 2026-12-26:

- "Red Velvet" is the correct spelling (not "Rev Velvet").
- Crush Oreo is still current (₱15).
- Whipped Cream is included-only for Praf, not a paid extra: 9 `add_ons` rows = 8 paid extras + Whipped Cream (`is_extra = false`).

Confirmed 2026-12-27 (ADR-009, docs updated before code):

- Senior/PWD ID number is optional; blank allowed; when entered must exactly match `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits separated by hyphens = 16 digits + 3 hyphens = 19 characters) for both Senior and PWD; invalid rejected clearly, never silently dropped/auto-stripped; server validation + DB check constraint; mobile input hint must allow hyphens.
- Customer first name is required after trim; max 100 characters; at least 2 letters; no digits; allowed Unicode letters (including `ñ`), spaces, periods, hyphens, apostrophes; invalid rejected clearly, never silently changed/dropped; server validation + DB check constraint.
- Validation hardening implemented 2026-12-27: shared server/client validation, PostgreSQL check constraints (`drizzle/0004_validation_hardening.sql` applied to dev), mobile helper/errors and hyphen-permitting ID input, unit/integration/E2E tests, synthetic valid fixtures. Existing invalid dev rows were inspected and deleted after explicit owner approval before migration.

Still open:

- Report priority order — owner confirmation (does not block Slice 8 defaults).
- Backup restore procedure and drill — before go-live (Slice 9).
- Implementation choices to confirm at the start of the relevant slice (explain before adding any dependency):
  - Server input validation library/approach (Slice 1).
  - Script runner for the Owner seed script and migrations (Slice 1).
  - Exact session-idle enforcement level if Supabase Auth does not enforce 8-hour idle (Slice 1).
  - Test script names and CI (none configured yet) (Slice 1).
- Supabase Free project pause after one week of inactivity — manual unpause; documented in Slice 9.

## 8. Traceability

- Requirements and rules: `docs/specifications/requirements-register.md`, `roles-permissions.md`, `menu-and-ordering.md`, `payments-discounts-refunds.md`, `inventory.md`, `reports.md`.
- Data shapes and invariants: `docs/specifications/data-model.md`.
- Controls and threats: `docs/specifications/security.md`.
- Screens and flows: `docs/specifications/ux-flows.md`.
- Test strategy and scenarios (MON/REF/REM/AUTH/INV/ORD/REP/FAIL/SEC/REC): `docs/specifications/test-strategy.md`.
- Architecture: ADR-006 (stack/hosting), ADR-007 (Auth + Drizzle, Data API lockdown).
