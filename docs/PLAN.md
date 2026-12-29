# BigBrew POS and Inventory — Project Plan

- **Project name:** BigBrew POS and Inventory System
- **Document status:** Baseline v1 — owner-confirmed 2026-12-22; Gate 2–3 decisions approved 2026-12-23; BB-DEC-019 (Supabase Auth + Drizzle ORM) approved 2026-12-24; Gate 4 outputs reviewed and decisions approved 2026-12-24; Gate 5 plan recorded 2026-12-25; price baseline confirmed and optional Senior/PWD ID capture approved 2026-12-25; Senior/PWD ID number format and customer first-name validation confirmed 2026-12-27 (ADR-009); orders history (BB-FR-010) paid-only scope and filters approved 2026-12-28; same-day refund/remake window approved 2026-12-28 (ADR-004 amendment)
- **Last updated:** 2026-12-28
- **Project phase:** Gates 0–5 complete; Gate 6 in progress (Slice 1 committed/pushed; Slice 2 committed/pushed; Slice 3 committed/pushed; Slice 4 approved, committed and pushed 2026-12-27 as `6c6493f`; ADR-009 validation hardening committed/pushed 2026-12-27 as `39de4b2`; Slice 5 approved, committed and pushed 2026-12-27 as `51501b2`; Slice 6 approved, committed and pushed 2026-12-28 as `911438e`; Orders history page (BB-FR-010) implemented, verified on dev, approved, committed and pushed 2026-12-28; same-day refund/remake window implemented, verified on dev, approved, committed and pushed 2026-12-28 (`e1d3f75`); Slice 7 next)
- **Project type:** Self-project for capstone preparation (no fixed deadline)

> This plan records what the owner confirmed during discovery on 2026-12-22. Items marked **Open** must not be treated as decided. Do not implement a business rule until its source and owner approval are recorded.

## 1. Project overview

BigBrew is a milk tea shop with **one branch**. The working goal is a **web-based, staff-only POS and inventory system** that replaces the current paper-based process.

Current real-world setup:

- Orders are written by hand; there is no computer at the counter.
- Payment is cash or GCash through a **static QR code**. The customer shows the GCash receipt screenshot; the cashier visually confirms it. There is no server-side payment verification.
- Inventory is tracked **by ingredient**, not by finished product.
- Staff: Owner (off-site), Manager, Cashier, Barista. Each has their own phone. There is WiFi at the counter.

## 2. Scope baseline v1

### 2.1 In scope (Must)

- Staff authentication and role-based access: Owner, Manager, Cashier, Barista.
- Menu catalog: 5 categories, 46 flavors, 2 sizes, 8 paid add-ons, category-based pricing, one included add-on per category. Whipped Cream is included-only for Praf (not a paid extra) — ADR-008.
- Order creation: category → flavor → size → sugar level → Fruit Tea base (tea/water) → add-ons → first name → per-drink note (ice) → quantity.
- Price calculation, including the free included add-on and paid extra add-ons.
- Senior/PWD 20% discount on the whole order, applied by the cashier after a physical ID check.
- Payment recording: Cash and GCash (manual; cashier marks paid).
- Fulfillment status flow: Placed → Paid → Preparing → Ready → Claimed; Cancelled (before payment). Money/refund state is derived separately: Unpaid, Paid, Partially Refunded, Refunded.
- Barista queue on the barista's own phone (Preparing / Ready, plus Pending remake tasks).
- Refund and remake handling: per drink; remake is the default remedy; cash refund is exceptional and needs Manager/Owner approval; refunds after Claimed are allowed with Manager/Owner approval; refunds and remakes can only be recorded on the same Asia/Manila day as the payment.
- Orders history lookup (BB-FR-010): `/orders` shows paid orders only (unpaid/cancelled excluded), default Today in Asia/Manila, inclusive date range (`From`/`To`) + optional customer first-name search, newest first, `Open order` link; no pagination in v1.
- Ingredient inventory: owner-defined ingredients, units (pack/bottle/piece), manual stock movements, low-stock thresholds, stock log.
- Reports: sales summary, top 5 items, peak times, top by category, low/out-of-stock, stock log; CSV export and print/PDF.
- Audit trail for discounts, refunds, stock adjustments, and payment marking.
- Money handling in integer centavos; final total truncated to whole pesos after discount.

### 2.2 Should (conditional, after v1)

- Optional recipe table: the owner enters amounts; auto-deduct only where a recipe is configured.
- Cost tracking per ingredient, to enable a profit report.
- Optional GCash reference capture (future improvement).

### 2.3 Out of scope (Won't, v1)

- Customer-facing website or online ordering.
- Customer mobile app, rider app, delivery management, courier integration, live tracking.
- Payment gateway or webhook integration (PayMongo, Xendit, Maya, etc.).
- Multiple branches.
- Loyalty points, promotions beyond Senior/PWD, vouchers.
- Expiry/batch tracking.
- Supplier records, purchase orders, stock receiving documents.
- Thermal receipt printer.
- Offline mode.
- Profit report (blocked by missing cost data).
- Recipe-based automatic stock deduction (blocked by missing measurements).

## 3. Confirmed decisions

| Area | Confirmed decision | Recorded in |
|---|---|---|
| Branch | One branch | ADR-001 |
| Users | Staff only; no customer accounts or ordering | ADR-001 |
| Devices | Phones; WiFi at the counter; no offline mode | ADR-001 |
| Payment | Cash + GCash static QR; cashier marks paid; no gateway | ADR-002 |
| Inventory | Ingredient-level; manual stock movements; no auto-deduct | ADR-003 |
| Money | Integer centavos; 20% Senior/PWD; truncate final total after discount | ADR-004 |
| Refund | Per item; remake default; cash refund exceptional; manager approval | ADR-004 |
| Reports | Sales and stock reports; no profit in v1 | ADR-005 |
| Roles | Owner, Manager, Cashier, Barista; server-side permissions | roles-permissions spec |
| Order/refund model | Fulfillment status separate from derived money/refund state; per-drink refunds; per-drink ice note; remake task on barista queue | Gate 2 decisions; specs updated 2026-12-23 |
| Permissions | Preparing/Ready: Barista and Owner only; refunds after Claimed allowed with Manager/Owner approval | Gate 2 decisions; specs updated 2026-12-23 |
| Stack & hosting | Modular monolith: Next.js + TypeScript + Tailwind; Supabase Free PostgreSQL; Vercel Hobby; free `*.vercel.app`; manual backups | ADR-006 |
| Auth & data access | Supabase Auth for staff sign-in; app roles in `users`; server-side permission checks; Drizzle ORM + `drizzle-kit` migrations; Supabase Data API locked down (RLS no policies, no anon/authenticated grants) | ADR-007 |
| Staff accounts & sessions | Password minimum 8 characters, no forced rotation; Owner sets temporary password with forced change on first sign-in; 8-hour idle timeout + sign out at shift end; Owner MFA deferred | Gate 4 review 2026-12-24; `security.md` |
| Permissions (Gate 4) | Manager can edit menu/prices; Claimed marked by Owner/Manager/Cashier; remakes recorded by Cashier/Manager/Owner and marked Done by Barista/Owner | Gate 4 review 2026-12-24; `roles-permissions.md` |
| Stock rules | Negative stock blocked; whole units only; free-text reason required except Stock In; no fixed count schedule; WiFi-down fallback is manual paper | Gate 4 review 2026-12-24; `inventory.md` |
| Refund rounding | Partial refund = truncated discounted price per drink; final refund completing a full refund tops up to original payable, remainder on last refund line (can exceed ₱1 for multi-drink orders) | Gate 4 review 2026-12-24; ADR-004 amendment |
| UX & reports | English-only UI; first name required and asked once per order; Net Sales = Gross Sales − Discounts − Truncation − Refunds; Top 5 in selected period; all records kept in v1; backups = encrypted SQL file in Owner's cloud drive with 2FA | Gate 4 review 2026-12-24; `ux-flows.md`, `reports.md`, `security.md` |
| Test tooling | Vitest + Playwright approved; integration tests on the dev Supabase project (unique run IDs + cleanup); Playwright MCP for interactive checks | Gate 4 review 2026-12-24; `test-strategy.md` |
| Price baseline & Senior/PWD ID | Owner-provided prices are the confirmed current baseline (HotBrew names follow the printed board as instructed); optional Senior/PWD ID type/number stored only on `discounts`, never in audit logs, reports, CSV, or logs | Owner confirmation 2026-12-25; `menu-and-ordering.md`, `data-model.md`, `security.md`, `payments-discounts-refunds.md`, ADR-004 amendment |
| Order input validation | Senior/PWD ID number (same format for Senior and PWD): optional; blank allowed; if entered, exactly 19 characters `RR-PPMM-BBB-NNNNNNN` (2 digits, `-`, 4 digits, `-`, 3 digits, `-`, 7 digits = 16 digits + 3 hyphens); invalid rejected clearly, never silently dropped or auto-stripped; DB check constraint. Customer first name: required, trimmed non-empty, max 100 chars, at least 2 letters, no digits, Unicode letters/spaces/period/hyphen/apostrophe only; invalid rejected clearly; DB check constraint | Owner confirmation 2026-12-27; ADR-009; `data-model.md`, `menu-and-ordering.md`, `payments-discounts-refunds.md`, `ux-flows.md`, `security.md`, `test-strategy.md` |
| Orders history (BB-FR-010) | Paid orders only (unpaid/cancelled excluded); default Today in Asia/Manila (UTC+8); inclusive `From`/`To` date range + optional customer first-name search; newest first; `Open order` link; Owner/Manager/Cashier only (`take_order`), Barista denied; no pagination in v1; no Senior/PWD ID or payment details in the list | Owner approval 2026-12-28; `menu-and-ordering.md`, `ux-flows.md`, `test-strategy.md`; implemented per `docs/PROGRESS.md` |
| Refund/remake same-day window | Refunds and remakes can only be recorded on the same Asia/Manila calendar day as the payment (`payments.marked_at`), for both remedies and all roles, with no override; retries of already-recorded requests stay idempotent; marking an existing Pending remake Done is not blocked | Owner approval 2026-12-28; ADR-004 amendment; `payments-discounts-refunds.md`, `ux-flows.md`, `test-strategy.md`; implemented per `docs/PROGRESS.md` |

## 4. Users and access control

| Role | Location | Main use | Restrictions |
|---|---|---|---|
| Owner | Off-site | Reports, menu/prices, users, stock, all actions; mark Preparing/Ready as backup | None (highest) |
| Manager | On-site | Reports, approve refunds, stock in/adjust/count | Cannot mark Preparing/Ready; cannot remove the owner account |
| Cashier | Counter phone | Orders, payments, Senior/PWD discount after ID check, mark Claimed | Cannot mark Preparing/Ready; cannot approve refunds or manage users |
| Barista | Own phone | View order queue, mark Preparing / Ready, handle remake tasks | Cannot see sales, take payment, or apply discounts |

Authorization is enforced on the server, not only hidden in the UI. See `docs/specifications/roles-permissions.md`.

Gate 2 permissions confirmed 2026-12-23: only the **Barista and Owner** can mark Preparing/Ready. Remake tasks move `Pending → Done`, marked by the Barista or Owner. Refunds after Claimed are allowed with Manager/Owner approval on the same Asia/Manila payment day.

## 5. Business rules

### 5.1 Menu and pricing

- Price is determined by **category + size**, not by flavor.
- Milk Tea, Fruit Tea, Ice Coffee, and HotBrew: ₱29 Medio / ₱39 Grande.
- Praf: ₱49 Medio / ₱59 Grande.
- Each category includes one add-on for free: Milk Tea → Pearls; Fruit Tea → Crystals; Ice Coffee → Cream Puff; Praf → Whipped Cream; HotBrew → Cream Puff.
- Extra add-ons are paid at the listed add-on price.
- Sugar levels: 25%, 50%, 75%, 100%.
- Fruit Tea requires a Tea-Based or Water-Based choice.
- Ice has no fixed levels; it is captured as a free-text note on **each drink** (for example, "extra ice"), not once for the whole order.
- Customer first name is captured for order calling and must be trimmed non-empty, at most 100 characters, contain at least 2 letters, no digits, and only Unicode letters (including `ñ`), spaces, periods, hyphens, and apostrophes (owner-confirmed 2026-12-27; ADR-009). Invalid names show a clear error and block order confirmation; they are never silently changed or dropped.
- The owner's confirmed product list and prices are the source of truth (prices confirmed as the current baseline 2026-12-25; HotBrew product/flavor names follow the printed board as instructed by the owner). Owner/Manager can still edit prices in the system; old orders keep snapshot prices.

### 5.2 Discount

- Senior/PWD: **20% off the whole order**, including paid add-ons.
- The cashier applies the discount after checking the physical ID.
- Senior/PWD ID type (`senior`/`pwd`) and ID number are **optional** (owner-approved 2026-12-25): if the ID is shown and the number is entered, it is stored only on the `discounts` row; if left blank, the discount still applies. Never write it to `audit_logs`, reports, CSV exports, or logs; no ID image is captured.
- When an ID number is entered, it must exactly match the 19-character format `RR-PPMM-BBB-NNNNNNN` — 2 digits, `-`, 4 digits, `-`, 3 digits, `-`, 7 digits (16 digits + 3 hyphens) — for both Senior and PWD (owner-confirmed 2026-12-27; ADR-009). Invalid input shows a clear error, blocks applying the discount, is never silently dropped or auto-stripped, is rejected by server validation and a PostgreSQL check constraint, and must be fixed or cleared (blanking it still allows the discount).

### 5.3 Payment

- Methods: Cash and GCash (static QR).
- The cashier visually checks the customer's GCash receipt screenshot.
- There is **no server-side verification**. The system records the payment as "manually marked as paid by the cashier", not "verified".
- Payment happens before the barista prepares the drink.
- GCash refunds are paid back in cash.

### 5.4 Money handling

- Compute in integer centavos; never use floating point for money.
- Apply the discount first, then **truncate the final total** to whole pesos (floor).
- Truncation applies to all payment methods, on the grand total.
- Store `exact_total`, `payable`, and `rounding_adjustment` so reports reconcile.
- Example: ₱71.00 − 20% = ₱56.80 → payable ₱56.00, adjustment ₱0.80.

### 5.5 Refund and remake

- Refunds are **per drink (unit)**, even when an order line has quantity > 1; not automatically the whole order. Refunded quantity cannot exceed the ordered quantity.
- Default remedy for a wrong item: **remake/replace**, with no money movement. Record the remake as a task on the barista queue (`Pending → Done`, marked by the Barista or Owner). Its stock effect is recorded manually as a stock movement; there is no automatic deduction.
- Cash refund is exceptional (for example, a bad seal caused a spill) and requires **Manager/Owner approval**.
- Refunds may be recorded **after Claimed**, with Manager/Owner approval, within the same payment day.
- Refunds and remakes can only be **recorded on the same Asia/Manila calendar day as the payment** (`payments.marked_at`), for both remedies and all roles, with no override (owner-approved 2026-12-28; ADR-004 amendment). Retrying an already-recorded request with the same idempotency key still returns the recorded result; a Pending remake recorded on the payment day can still be marked Done after midnight.
- Partial refund amount: the affected drink's discounted unit price, truncated, × quantity. The refund that completes a full refund equals `payable − total already refunded`, with the remainder above the truncated lines placed on the last refund line (same transaction). Total refunds never exceed the original payable.
- Full refund: refund the original payable, not the sum of per-drink truncated amounts. Example: 3 drinks × ₱31.00 with Senior/PWD → payable ₱74.00; partial refunds are ₱24.00 per drink; the final refund is ₱26.00 so the total is ₱74.00. The remainder can exceed ₱1 for multi-drink orders.
- Remake quantity per task is `1..ordered quantity`; no cumulative remake cap. Remakes are recorded by Cashier/Manager/Owner and marked Done by Barista/Owner.
- Refund method: cash only.

### 5.6 Inventory

- Ingredient-level tracking.
- Units: pack, bottle, piece (owner-defined per ingredient).
- Manual stock movements: Stock In, Usage/Out, Adjustment, Physical Count.
- Low-stock thresholds per ingredient; low/out-of-stock reporting.
- Stock log records type, quantity, reason, user, and timestamp.
- No recipe auto-deduction and no cost tracking in v1.
- Ingredient names, quantities, and costs are owner-managed and confidential; they must not be stored in the repository or documentation. Demo data must be fake.

### 5.7 Reports

- Sales summary: Gross Sales, Net Sales, Discounts, Refunds, Truncation adjustment, Transactions, Items Sold, Average Sale.
- Top 5 best-selling items; filter by period.
- Peak customer times by day/hour/month.
- Top-selling by category.
- Low-stock and out-of-stock ingredients.
- Stock log.
- Filters: today, this week, this month, custom date, all time.
- Export to CSV; print/PDF through the browser.
- **No profit report** in v1 (no cost data).

## 6. Key workflows

### 6.1 Order flow (current practice)

1. Customer chooses the order.
2. Cashier writes the order.
3. Cashier confirms the order.
4. Customer pays (cash or GCash).
5. Cashier checks the GCash screenshot and, for Senior/PWD, the physical ID.
6. Barista prepares the drink.
7. Barista places the finished order near the cashier.
8. Cashier calls the customer's first name.

### 6.2 Order statuses

Fulfillment status:

```
Placed → Paid → Preparing → Ready → Claimed
   ↓
Cancelled (before payment)
```

Money/refund state (derived from Payment and Refund records; does not overwrite fulfillment status):

```
Unpaid → Paid → Partially Refunded → Refunded
```

- The barista queue shows paid orders with unrefunded items that are not yet Claimed, plus Pending remake tasks (even when the original order is already Claimed).
- A fully Refunded order leaves the barista queue and cannot be marked Claimed.
- A partially refunded order shows which drinks were refunded; the remaining drinks still move through preparation.
- A remake is recorded per drink and tracked as `Pending → Done` (marked by the Barista or Owner), separate from the fulfillment and money/refund states.
- Refunds may be recorded after Claimed with Manager/Owner approval on the same payment day; refunds and remakes are only recorded on that day (Asia/Manila).

## 7. Non-functional requirements

- **Mobile-first:** designed for phone screens; large tap targets; minimal typing.
- **Connectivity:** WiFi at the counter; no offline mode. Show a clear error if the connection drops and do not silently lose the cart.
- **Security:** server-side authorization; hashed passwords (min 8 chars, no forced rotation); sessions (8-hour idle timeout, sign out at shift end); least privilege; Owner MFA deferred.
- **Audit:** record who applied a discount, approved a refund, adjusted stock, or marked a payment.
- **Privacy:** customer first name only; optional Senior/PWD ID type and number stored only on `discounts` (never in audit logs, reports, CSV, or logs); no confidential ingredient data in the repository or docs.
- **Language:** English-only UI copy (owner decision 2026-12-24).
- **Retention:** keep all records in v1; no auto-delete or archive.
- **Performance:** the order screen must stay responsive on a phone; reports may take longer.
- **Compatibility:** current mobile browsers (Chrome/Safari).
- **Maintainability:** simple modular design; documentation and tests proportional to risk.
- **Money correctness:** integer centavos; truncation rules; report reconciliation.

## 8. Open decisions register

| ID | Decision | Status | Result / next action |
|---|---|---|---|
| BB-DEC-001 | Branch model | Closed | One branch |
| BB-DEC-002 | Website users | Closed | Staff only |
| BB-DEC-003 | Payment flow | Closed | Counter; manual recording |
| BB-DEC-004 | Payment gateway | Closed | None in v1; future option |
| BB-DEC-005 | Inventory model | Closed | Ingredient-level |
| BB-DEC-006 | Recipe deduction | Closed | Manual stock; auto-deduct deferred |
| BB-DEC-007 | Menu variants | Closed | 5 categories, 46 flavors, 2 sizes, 8 add-ons; sugar 25/50/75/100; Fruit Tea tea/water; per-drink ice note; first name |
| BB-DEC-008 | Roles | Closed | Owner, Manager, Cashier, Barista |
| BB-DEC-009 | Stock workflow | Closed | Manual movements; free-text reasons; no fixed count schedule; negative stock blocked; whole units only (Gate 4 review 2026-12-24) |
| BB-DEC-010 | Reports/hardware/connectivity | Closed | Reports defined (Net Sales formula, Top 5 in selected period); phones + WiFi with manual paper fallback when WiFi is down; hosting in ADR-006 (Gate 4 review 2026-12-24) |
| BB-DEC-011 | Money rounding | Closed | Truncate final total after discount; all payments |
| BB-DEC-012 | Refund/remake | Closed | Per drink; remake default; cash refund exceptional; Manager/Owner approval; refunds allowed after Claimed; same-day refund/remake window approved 2026-12-28 (BB-DEC-023) |
| BB-DEC-013 | Profit report | Closed | Deferred (no cost data) |
| BB-DEC-014 | Barista handoff | Closed | Barista's own phone |
| BB-DEC-015 | Discount approval | Closed | Cashier after ID check |
| BB-DEC-016 | HotBrew sizes | Closed | Medio ₱29 / Grande ₱39 |
| BB-DEC-017 | Inventory approach | Closed | Manual stock + low stock |
| BB-DEC-018 | Stack/hosting | Closed | Modular monolith: Next.js + TypeScript + Tailwind; Supabase Free PostgreSQL; Vercel Hobby; free `*.vercel.app`; manual backups; ADR-006 |
| BB-DEC-019 | Auth and data-access approach | Closed | Supabase Auth (`@supabase/ssr`) for staff sign-in; roles in app `users` table; server-side authorization; Drizzle ORM + `drizzle-kit` for PostgreSQL access/migrations; Data API lockdown with RLS no-policy + revoked `anon`/`authenticated` grants; ADR-007 approved 2026-12-24 |
| BB-DEC-020 | Gate 4 policies and data rules | Closed | Password min 8/no forced rotation; Owner temp password + forced first-login change; 8-hour idle timeout; Owner MFA deferred; Manager menu edit; remake/Claimed permissions; negative stock block; whole units; free-text reasons; refund rounding rule; first name required; English UI; Net Sales/Top 5 definitions; retention; backup storage; Vitest + Playwright approved (Gate 4 review 2026-12-24) |
| BB-DEC-021 | Price baseline and optional Senior/PWD ID capture | Closed | Owner-provided prices confirmed current baseline; HotBrew names from printed board as instructed (2026-12-25). Optional `discounts.id_type` (`senior`/`pwd`) + `id_number`; discount works with or without them; never in audit logs, reports, CSV, or logs; no ID image (owner-approved 2026-12-25) |
| BB-DEC-022 | Order input validation (ID number and first name) | Closed | Senior/PWD ID number optional; blank allowed; if entered, exactly 19-char `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens) for both Senior and PWD; invalid rejected clearly, no auto-strip/silent drop; DB check constraint. First name: required, max 100 chars, at least 2 letters, no digits, Unicode letters/spaces/period/hyphen/apostrophe only; invalid rejected clearly; DB check constraint. Confirmed 2026-12-27; ADR-009; implemented 2026-12-27 (migration `0004_validation_hardening` applied to dev; invalid dev rows deleted after explicit owner approval) |
| BB-DEC-023 | Refund/remake time window | Closed | Refunds and remakes can only be recorded on the same Asia/Manila calendar day as the payment (`payments.marked_at`); applies to both remedies and all roles, no override; idempotent retries of already-recorded requests still succeed; marking an existing Pending remake Done is not blocked. Confirmed 2026-12-28; ADR-004 amendment |

### Remaining open items

- Confirm the report priority order.
- Write and test the manual backup restore procedure before go-live (encrypted SQL file in the Owner's cloud drive with 2FA).

Resolved 2026-12-26: "Red Velvet" is the correct spelling; Crush Oreo is still current; Whipped Cream is included-only for Praf (`add_ons.is_extra = false`, 9 add-on rows = 8 paid extras + Whipped Cream; ADR-008).

## 9. SDLC status

| Gate | Status |
|---|---|
| Gate 0 — Initiation and feasibility | ✅ Complete — GO |
| Gate 1 — Requirements engineering | ✅ Baseline v1 complete; a few operational details open |
| Gate 2 — System analysis and domain modeling | ✅ Complete — state machine, data concepts, and invariants owner-confirmed 2026-12-23 |
| Gate 3 — Architecture and technology decisions | ✅ Complete — ADR-006 accepted 2026-12-23 |
| Gate 4 — Data, security, and experience design | ✅ Complete — owner review 2026-12-24; decisions approved |
| Gate 5 — Implementation planning | ✅ Complete — 9 slices + Slice 1 scope approved 2026-12-24; recorded in `docs/implementation-plan.md` 2026-12-25 |
| Gate 6 — Implementation | 🔄 In progress — Slice 1 committed/pushed 2026-12-26; Slice 2 approved, committed/pushed 2026-12-26; Slice 3 (order creation and pricing) implemented, verified on dev, and committed/pushed 2026-12-26 (`b02707e`); Slice 4 (Senior/PWD discount and manual payment recording) implemented, verified on dev 2026-12-26, approved, committed/pushed 2026-12-27 (`6c6493f`); ADR-009 order input validation hardening committed/pushed 2026-12-27 (`39de4b2`; migration `0004_validation_hardening` applied to dev); Slice 5 (Barista queue and fulfillment statuses) implemented, verified on dev, approved, committed/pushed 2026-12-27 (`51501b2`); Slice 6 (refund and remake handling) implemented, verified on dev, approved, committed/pushed 2026-12-28 (`911438e`); Orders history page (BB-FR-010) implemented, verified on dev, approved, committed and pushed 2026-12-28; same-day refund/remake window (BR-REF-013) implemented, verified on dev, approved, committed and pushed 2026-12-28 (`e1d3f75`); Slice 7 next |
| Gate 7 — Verification | ⬜ Not started |
| Gate 8 — Deployment and operation | ⬜ Not started |

## 10. Approval rules

- Development setup is complete (own Git repo, dev Supabase project, `.env.local`); Slices 1–6, ADR-009 validation hardening, the Orders history page (BB-FR-010), and the same-day refund/remake window are implemented and verified on dev (2026-12-28). The production Supabase project and backup restore procedure remain deferred until before go-live (Gate 8).
- Follow the stack and hosting decision in ADR-006; do not assume a different stack, payment gateway, roles, or inventory rules.
- Do not run production migrations, process real payments, reset business data, or deploy publicly without explicit approval and a recovery plan.
- Update this plan when the owner approves a meaningful scope or design change. Record significant decisions as ADRs.
- Never store confidential ingredient data, costs, customer records, or secrets in the repository or documentation.
