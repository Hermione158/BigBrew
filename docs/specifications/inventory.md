# Inventory Specification

- **Status:** Draft — content owner-confirmed 2026-12-22; Gate 4 decisions owner-approved 2026-12-24; document review pending
- **Version:** 0.2
- **Last updated:** 2026-12-24
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-007, BB-FR-008, BB-FR-009
- **Related ADRs:** ADR-003

## 1. Purpose

Track ingredient stock honestly with manual movements, so the owner/manager can see what is low, what is out, and what changed — without inventing automatic deductions the shop cannot support.

## 2. Scope

### In scope
- Owner-defined ingredient catalog with units (pack, bottle, piece).
- Manual stock movements: Stock In, Usage/Out, Adjustment, Physical Count.
- Low-stock thresholds and out-of-stock detection.
- Stock log with type, quantity, reason, user, and timestamp.

### Out of scope
- Recipe-based automatic deduction.
- Cost tracking and profit.
- Supplier records, purchase orders, and receiving documents.
- Expiry/batch tracking.

## 3. Actors and permissions

| Actor/role | Allowed actions | Restrictions |
|---|---|---|
| Owner | Add/edit ingredients; record all movements; set thresholds | None |
| Manager | Record movements; set thresholds; view stock log | Cannot remove the owner |
| Cashier | View availability only (if needed) | Cannot adjust stock |
| Barista | View availability only | Cannot adjust stock |

## 4. Preconditions and trigger

- Preconditions: the user is signed in with stock permission; the ingredient exists.
- Trigger: a delivery arrives, stock is used, a count is done, or an adjustment is needed.

## 5. Main workflow

### 5.1 Stock In
1. Manager selects the ingredient.
2. Manager enters the received quantity and an optional note (supplier/reference).
3. The system adds the quantity and records a Stock In movement.

### 5.2 Usage/Out
1. Owner or Manager selects the ingredient.
2. Owner or Manager enters the quantity used and a required free-text reason.
3. The system subtracts the quantity and records the movement; rejected if the result would go below zero.

### 5.3 Adjustment
1. Owner or Manager selects the ingredient.
2. Owner or Manager enters a positive or negative adjustment and a required free-text reason.
3. The system applies it and records the movement; rejected if the result would go below zero.

### 5.4 Physical Count
1. Owner or Manager selects the ingredient (allowed anytime; no fixed schedule).
2. Owner or Manager enters the counted quantity and a required free-text reason.
3. The system records the difference as a count adjustment and sets the stock to the counted quantity.

## 6. Alternate and failure workflows

- **Negative stock:** blocked; the system rejects movements that would make stock go below zero and shows the current quantity.
- **WiFi down:** no offline mode; show a clear connection error. Operational fallback is manual paper records, encoded later when connected.
- **Missing ingredient:** the manager can add it first.
- **Connection lost:** do not save a partial movement; show an error and let the user retry.
- **Duplicate submission:** prevent double-recording of the same movement.

## 7. Business rules

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-INV-001 | Inventory is ingredient-level | Owner | Approved |
| BR-INV-002 | Units are pack, bottle, or piece, set per ingredient | Owner | Approved |
| BR-INV-003 | Movements are manual: Stock In, Usage/Out, Adjustment, Physical Count | Owner | Approved |
| BR-INV-004 | Low stock when quantity ≤ threshold; out of stock when quantity = 0 | Design | Approved |
| BR-INV-005 | No recipe auto-deduction in v1 | Owner | Approved |
| BR-INV-006 | No cost tracking in v1 | Owner | Approved |
| BR-INV-007 | Ingredient data is confidential and owner-managed | Owner | Approved |
| BR-INV-008 | Negative stock is blocked (`current_quantity >= 0`, `quantity_after >= 0`) | Owner | Approved 2026-12-24 |
| BR-INV-009 | Stock quantities are whole units (integer) only; no fractional quantities | Owner | Approved 2026-12-24 |
| BR-INV-010 | Reason is free text: required for Usage/Out, Adjustment, and Physical Count; optional for Stock In | Owner | Approved 2026-12-24 |
| BR-INV-011 | No fixed count schedule; Owner/Manager may record Physical Count anytime | Owner | Approved 2026-12-24 |

## 8. Data requirements

- **Ingredient:** name, unit (pack/bottle/piece), current quantity, low-stock threshold, active.
- **StockMovement:** ingredient, type, quantity delta, quantity before, quantity after, reason, user, timestamp.
- **Validation:** quantity is a whole integer; stock never goes below zero (negative stock blocked); free-text reason required for usage/out, adjustment, and physical count and optional for stock in.
- **Retention:** keep all stock history in v1; no auto-delete or archive (explicit CSV exports and backups serve as archive).
- **Sensitive data:** ingredient names, quantities, and costs are business-confidential.

## 9. Security and privacy

- Only Owner and Manager can adjust stock.
- Audit every movement with the user and timestamp.
- Do not store confidential ingredient data in the repository or documentation.
- Demo and test data must be fake.

## 10. UI states and accessibility

- Loading, empty catalog, low-stock warning, out-of-stock state, validation error, success.
- Large numeric inputs and clear units on a phone.
- Confirmation before a physical count overwrites stock.

## 11. Integrations and dependencies

- Orders do not automatically deduct stock in v1.
- Remakes and waste are recorded as manual movements.
- Reports: low/out-of-stock and stock log (see `reports.md`).

## 12. Acceptance criteria

| ID | Given | When | Then | Status |
|---|---|---|---|---|
| AC-INV-001 | An ingredient | A Stock In is recorded | Quantity increases and a movement is logged | Draft |
| AC-INV-002 | An ingredient | Usage/Out is recorded | Quantity decreases and the reason is logged | Draft |
| AC-INV-003 | A physical count | It is submitted | The system records the difference and sets the counted quantity | Draft |
| AC-INV-004 | Quantity at or below threshold | The stock list is viewed | The ingredient is flagged low | Draft |
| AC-INV-005 | Quantity is zero | The stock list is viewed | The ingredient is flagged out of stock | Draft |
| AC-INV-006 | A cashier account | It tries to adjust stock | The server denies the request | Draft |
| AC-INV-007 | A stock movement | It is saved | Type, quantity, reason, user, and timestamp are recorded | Draft |
| AC-INV-008 | An order is paid | Stock is viewed | No automatic deduction occurred | Draft |

## 13. Test scenarios

- Happy path: stock in, usage, adjustment, count.
- Boundary: zero quantity; exact threshold; count equal to current stock.
- Invalid inputs: negative quantity without adjustment; missing reason; unknown ingredient.
- Permission: cashier/barista blocked from adjustments.
- Failure: connection lost during a movement; duplicate submission.

## 14. Open questions and assumptions

| Item | Type | Owner | Resolution/status |
|---|---|---|---|
| Stock reason list | Question | Owner | Closed 2026-12-24 — free text (required for usage/out, adjustment, physical count; optional for stock in) |
| Count frequency | Question | Owner | Closed 2026-12-24 — no fixed schedule; Owner/Manager may count anytime |
| Negative stock policy | Question | Owner | Closed 2026-12-24 — block |
| Unit conversion | Assumption | Owner | No conversion; one unit per ingredient; whole units only |
| WiFi-down fallback | Question | Owner | Closed 2026-12-24 — manual paper fallback; system shows connection error |
| Fractional stock quantities | Question | Owner | Closed 2026-12-24 — whole integer units only |

## 15. Review and approval

- Reviewed by: Pending
- Approval date: Pending
- Notes: Content was confirmed by the owner in conversation on 2026-12-22; written document review is pending.
