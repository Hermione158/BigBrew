# BigBrew — Requirements Register

- **Status:** Baseline v1 — owner-confirmed 2026-12-22; Gate 2 updates approved 2026-12-23; Gate 4 outputs reviewed and decisions approved 2026-12-24; price confirmation and optional Senior/PWD ID capture 2026-12-25; Senior/PWD ID number format and customer first-name validation confirmed 2026-12-27; orders history (BB-FR-010) paid-only scope and filters and same-day refund/remake window confirmed 2026-12-28; a few operational details still open
- **Last updated:** 2026-12-28

Statuses: `Approved`, `Under Review`, `Proposed`, `Deferred`, `Out of scope`. Use these IDs consistently in specifications, acceptance criteria, tests, and ADRs.

## Functional requirements

| ID | Requirement | Status | Acceptance criteria |
|---|---|---|---|
| BB-FR-001 | Create an order from the menu: category, flavor, size, sugar, Fruit Tea base, add-ons, first name, per-drink note, quantity | Approved | Given a valid selection and first name (at least 2 letters, no digits, allowed name characters), when the cashier confirms, then the order is saved as Placed with the correct line items; invalid first names show a clear error and are not saved. |
| BB-FR-002 | Menu and category management: Owner or Manager can add/edit flavors, prices, and availability | Approved | Given an Owner or Manager edit, when saved, then the menu reflects the change, old orders keep their original prices, and the change is audited. |
| BB-FR-003 | Product options: 2 sizes, sugar 25/50/75/100, Fruit Tea tea/water, 8 paid add-ons, one included add-on per category | Approved | Given a Fruit Tea order, when no tea/water choice is made, then the order cannot be confirmed. |
| BB-FR-004 | Price calculation: category + size; included add-on free; extra add-ons paid | Approved | Given a Milk Tea Grande with extra Pearl, then the price is ₱39 + ₱10. |
| BB-FR-005 | Payment recording: Cash or GCash; cashier marks the order paid | Approved | Given a confirmed order, when the cashier marks it paid, then the payment method and the marking user are recorded. |
| BB-FR-006 | Digital payment integration with a gateway/webhook | Deferred | Not in v1. Manual recording only; no server-side verification. |
| BB-FR-007 | Ingredient-level inventory with owner-defined ingredients and units | Approved | Given an ingredient, when stock is received, then the stock quantity and a Stock In movement are recorded. |
| BB-FR-008 | Recipe-based automatic stock deduction | Deferred | Not in v1. Requires measured recipes; manual movements only. |
| BB-FR-009 | Stock movements, low-stock thresholds, and stock log | Approved | Given a movement, then type, quantity, reason, user, and timestamp are recorded; low stock is flagged against the threshold. |
| BB-FR-010 | Sales history and transaction lookup | Approved | Given a date range (default Today in Asia/Manila) and optional customer first name, the cashier/manager can find paid orders only (unpaid/cancelled excluded), newest first, with items, payable/refunded state, and an `Open order` link; Barista is denied. |
| BB-FR-011 | Reports: sales summary, top 5, peak times, top by category, low/out of stock, stock log | Approved | Given a period filter, then the report shows values consistent with the recorded orders and stock movements. |
| BB-FR-012 | User accounts and role-based permissions: Owner, Manager, Cashier, Barista | Approved | Given a barista account, when accessing sales reports, then the server denies the request. |
| BB-FR-013 | Customer-facing online ordering | Out of scope | Not in v1. |
| BB-FR-014 | Senior/PWD 20% discount on the whole order, including add-ons | Approved | Given a valid Senior/PWD ID, when the cashier applies the discount, then 20% is deducted from the whole order and the discount is audited; blank ID number still allows the discount, and an entered ID number must match the exact `RR-PPMM-BBB-NNNNNNN` format. |
| BB-FR-015 | Refund and remake: per drink; remake default; cash refund exceptional; remake task Pending → Done on barista queue; refunds after Claimed allowed with Manager/Owner approval; refunds and remakes only on the same Asia/Manila payment day | Approved | Given a wrong flavor on the payment day, when the cashier records a remake, then no money moves and a Pending remake task is shown to the barista. After the payment day, refunds and remakes are rejected and no rows are written. |
| BB-FR-016 | Fulfillment status: Placed → Paid → Preparing → Ready → Claimed; Cancelled (before payment). Money/refund state is derived separately: Unpaid, Paid, Partially Refunded, Refunded | Approved | Given a paid order, when the barista marks Ready, then the cashier can mark Claimed. A full refund does not overwrite fulfillment history. |
| BB-FR-017 | Barista queue on the barista's own phone | Approved | Given a paid order or a Pending remake task, then it appears in the barista queue; the Barista or Owner can mark Preparing/Ready and remake Done. |
| BB-FR-018 | CSV export and print/PDF for reports | Approved | Given a report, when exported, then a CSV file is produced with the same values. |
| BB-FR-019 | Audit log for discounts, refunds, stock adjustments, and payment marking | Approved | Given a refund, then the approver, amount, reason, and timestamp are recorded. |
| BB-FR-020 | Cost tracking and profit report | Deferred | Not in v1. No cost data is recorded. |

## Non-functional requirements

| ID | Quality area | Requirement | Status |
|---|---|---|---|
| BB-NFR-001 | Security | Server-side authentication and authorization; hashed passwords; sessions; least privilege | Approved |
| BB-NFR-002 | Payment security | No server-side verification in v1; status must say "manually marked as paid"; never display "verified" | Approved |
| BB-NFR-003 | Reliability | WiFi required; no offline mode; clear error if the connection drops; do not silently lose the cart | Approved |
| BB-NFR-004 | Performance | The order screen stays responsive on a phone; reports may take longer | Approved |
| BB-NFR-005 | Usability | Mobile-first; large tap targets; minimal typing | Approved |
| BB-NFR-006 | Maintainability | Simple modular design; documentation and tests proportional to risk | Approved |
| BB-NFR-007 | Compatibility | Current mobile browsers (Chrome/Safari) | Approved |
| BB-NFR-008 | Privacy | First name only for customers; optional Senior/PWD ID type and number stored only on `discounts` (never in audit logs, reports, CSV, or logs); confidential ingredient data stays out of the repo and docs | Approved |
| BB-NFR-009 | Money correctness | Integer centavos; discount first, then truncate the final total; store exact/payable/adjustment | Approved |
| BB-NFR-010 | Auditability | Record who applied a discount, approved a refund, adjusted stock, or marked a payment | Approved |

## Business rules

| Rule ID | Rule | Source | Status |
|---|---|---|---|
| BR-MENU-001 | Price is determined by category + size, not by flavor | Owner | Approved |
| BR-MENU-002 | Each category includes one free add-on; extra add-ons are paid | Owner | Approved |
| BR-MENU-003 | Sugar levels are 25/50/75/100; ice is a free-text note per drink | Owner | Approved |
| BR-MENU-004 | Fruit Tea requires a Tea-Based or Water-Based choice | Owner | Approved |
| BR-MENU-009 | Customer first name: required, trimmed non-empty, max 100 characters, at least 2 letters, no digits; Unicode letters (including `ñ`), spaces, periods, hyphens, and apostrophes only; invalid rejected clearly, never silently dropped; server + DB check | Owner | Approved 2026-12-27; ADR-009 |
| BR-PAY-001 | Payment methods are Cash and GCash (static QR); no gateway in v1 | Owner | Approved |
| BR-PAY-002 | The cashier visually checks the GCash screenshot; no server verification | Owner | Approved |
| BR-PAY-003 | Payment happens before the barista prepares the drink | Owner | Approved |
| BR-DISC-001 | Senior/PWD discount is 20% of the whole order, including paid add-ons | Owner | Approved |
| BR-DISC-002 | The cashier applies the discount after checking the physical ID | Owner | Approved |
| BR-DISC-003 | Senior/PWD ID type (`senior`/`pwd`) and ID number are optional on the discount; stored only on `discounts`, never in audit logs, reports, CSV, or logs | Owner | Approved 2026-12-25 |
| BR-DISC-004 | Entered Senior/PWD ID number must exactly match `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits separated by hyphens; 19 characters total) for both Senior and PWD; blank allowed; invalid rejected clearly with no auto-strip/silent drop; server + DB check | Owner | Approved 2026-12-27; ADR-009 |
| BR-MONEY-001 | Compute in integer centavos; apply the discount first, then truncate the final total | Owner | Approved |
| BR-MONEY-002 | Truncation applies to all payment methods, on the grand total | Owner | Approved |
| BR-REF-001 | Refunds are per drink (unit), even when a line has quantity > 1, not automatically the whole order | Owner | Approved 2026-12-23 |
| BR-REF-002 | Remake/replace is the default remedy; no money moves; the remake task appears on the barista queue and is Pending until marked Done by the Barista or Owner | Owner | Approved 2026-12-23 |
| BR-REF-003 | Cash refund is exceptional and requires Manager/Owner approval | Owner | Approved |
| BR-REF-004 | A partial refund uses the affected drink's discounted price, truncated | Design | Approved |
| BR-REF-005 | Total refunds must not exceed the original payable | Design | Approved |
| BR-REF-006 | A full refund returns the original payable, not the sum of per-item truncations | Design | Approved |
| BR-REF-007 | Refunds are paid in cash, even for GCash payments | Owner | Approved |
| BR-REF-008 | Refunds may be recorded after the order is Claimed, with Manager/Owner approval | Owner | Approved 2026-12-23 |
| BR-REF-009 | Refunded quantity per drink cannot exceed the ordered quantity | Design | Approved 2026-12-23 |
| BR-REF-010 | The refund that completes a full refund equals `payable − total already refunded`; remainder on the last refund line (can exceed ₱1 for multi-drink orders) | Owner | Approved 2026-12-24 |
| BR-REF-011 | Remake quantity per task is `1..ordered quantity`; no cumulative remake cap | Owner | Approved 2026-12-24 |
| BR-REF-012 | Remakes recorded by Cashier/Manager/Owner; marked Done by Barista/Owner | Owner | Confirmed 2026-12-24 |
| BR-INV-001 | Inventory is ingredient-level; units are pack/bottle/piece | Owner | Approved |
| BR-INV-002 | Stock movements are manual: Stock In, Usage/Out, Adjustment, Physical Count | Owner | Approved |
| BR-INV-003 | Low-stock thresholds are owner-defined per ingredient | Owner | Approved |
| BR-INV-004 | No recipe auto-deduction and no cost tracking in v1 | Owner | Approved |
| BR-INV-005 | Negative stock is blocked; stock quantities are whole units only | Owner | Approved 2026-12-24 |
| BR-INV-006 | Reason is free text: required for Usage/Out, Adjustment, and Physical Count; optional for Stock In | Owner | Approved 2026-12-24 |
| BR-INV-007 | No fixed count schedule; Owner/Manager may record Physical Count anytime | Owner | Approved 2026-12-24 |
| BR-REP-001 | Reports show sales and stock metrics only; no profit in v1 | Owner | Approved |
| BR-REP-002 | Reports can be exported to CSV and printed/PDF | Owner | Approved |
| BR-REP-003 | Reports use Asia/Manila dates and times | Design | Approved |
| BR-REP-004 | Only Owner and Manager can view reports | Owner | Approved |
| BR-REP-005 | Net Sales = Gross Sales − Discounts − Truncation − Refunds | Owner | Approved 2026-12-24 |
| BR-REP-006 | Top 5 = top 5 items in the selected period filter | Owner | Approved 2026-12-24 |
| BR-AUTH-001 | Passwords minimum 8 characters; no forced periodic rotation | Owner | Approved 2026-12-24 |
| BR-AUTH-002 | Sessions expire after 8 hours idle; sign out at end of shift | Owner | Approved 2026-12-24 |
| BR-AUTH-003 | Owner creates accounts with a temporary password; forced password change on first sign-in | Owner | Approved 2026-12-24 |
| BR-AUTH-004 | Owner and Manager can manage menu/prices; Owner/Manager/Cashier can mark Claimed | Owner | Confirmed 2026-12-24 |
| BR-AUTH-005 | MFA for Owner is deferred (not in v1) | Owner | Approved 2026-12-24 |

## Traceability

| Requirement | Specification | ADR |
|---|---|---|
| BB-FR-001..004, 010, 016, 017 | `menu-and-ordering.md` | ADR-001, ADR-004 |
| BB-FR-005, 006, 014, 015 | `payments-discounts-refunds.md` | ADR-002, ADR-004 |
| BB-FR-007..009 | `inventory.md` | ADR-003 |
| BB-FR-011, 018 | `reports.md` | ADR-005 |
| BB-FR-012, 019 | `roles-permissions.md` | ADR-001 |
| All modules (stack/hosting) | `docs/PLAN.md` | ADR-006 |
| All modules (auth, DB access, data integrity) | `data-model.md`, `security.md`, `ux-flows.md`, `test-strategy.md` | ADR-007 |
| Gate 4 review decisions (2026-12-24) | `data-model.md`, `security.md`, `ux-flows.md`, `test-strategy.md`, module specs | ADR-004 amendment, ADR-007 |
| Order input validation (2026-12-27) | `data-model.md`, `menu-and-ordering.md`, `payments-discounts-refunds.md`, `ux-flows.md`, `security.md`, `test-strategy.md` | ADR-004 amendment, ADR-009 |

## Still open

- Report priority order.
- Backup restore procedure write-up and drill (before go-live).

Resolved 2026-12-24: Gate 4 outputs reviewed; stock reasons (free text), count frequency (no fixed schedule), negative stock (block), fractional quantities (whole units only), Net Sales formula, Top 5 interpretation, remake recorder, Claimed marker, Manager menu edit, partial-refund rounding, first name (required), password policy, session timeout, account creation/reset flow, MFA for Owner (deferred), test tooling approved (Vitest + Playwright), WiFi fallback (manual paper).

Resolved 2026-12-25: prices on the owner-provided list are the confirmed current baseline (only HotBrew product/flavor names follow the printed board as instructed); optional Senior/PWD ID type + number capture on `discounts` only (discount applies with or without them; never in audit logs, reports, CSV, or logs).

Resolved 2026-12-26: "Red Velvet" is the correct spelling; Crush Oreo is still current; Whipped Cream is included-only for Praf (ADR-008).

Resolved 2026-12-27: Senior/PWD ID number (both Senior and PWD) is optional; blank allowed; when entered it must exactly match `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits separated by hyphens, 19 characters); invalid rejected clearly with no auto-strip/silent drop; server validation + DB check constraint. Customer first name: required, max 100 characters, at least 2 letters, no digits, allowed Unicode letters/spaces/period/hyphen/apostrophe; invalid rejected clearly and never silently dropped; server + DB check (ADR-009).
