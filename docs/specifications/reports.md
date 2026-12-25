# Reports Specification

- **Status:** Draft — content owner-confirmed 2026-12-22; Gate 4 decisions owner-approved 2026-12-24; document review pending
- **Version:** 0.2
- **Last updated:** 2026-12-24
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-011, BB-FR-018, BB-FR-020
- **Related ADRs:** ADR-005

## 1. Purpose

Give the owner and manager the sales and stock answers they asked for — best sellers, peak times, category performance, low stock, and stock history — without fabricating a profit number the data cannot support.

## 2. Scope

### In scope
- Sales summary metrics with date filters.
- Top 5 best-selling items.
- Peak customer times.
- Top-selling by category.
- Low-stock and out-of-stock ingredients.
- Stock log.
- CSV export and print/PDF.

### Out of scope
- Profit report (no cost data).
- Cost tracking.
- Customer-level analytics (no customer accounts).
- Real-time dashboards.

## 3. Actors and permissions

| Actor/role | Allowed actions | Restrictions |
|---|---|---|
| Owner | View and export all reports | None |
| Manager | View and export all reports | Cannot remove the owner |
| Cashier | None | Cannot view reports |
| Barista | None | Cannot view reports |

## 4. Preconditions and trigger

- Preconditions: the user is signed in as Owner or Manager.
- Trigger: the user opens the reports screen or exports a report.

## 5. Main workflow

1. User selects a report.
2. User selects a period filter: today, this week, this month, custom date, or all time.
3. The system calculates the report from recorded orders, payments, discounts, refunds, and stock movements.
4. User reviews the on-screen values.
5. User exports to CSV or prints/PDF.

## 6. Alternate and failure workflows

- **No data in the period:** show an empty state, not an error.
- **Invalid date range:** show a validation error.
- **Connection lost:** show an error; do not export a partial file.
- **Large export:** allow it to complete or show a progress state.

## 7. Business rules

### 7.1 Metric definitions

| Metric | Definition | Notes |
|---|---|---|
| Gross Sales | Sum of line-item totals for paid orders, before discounts and refunds | Excludes cancelled orders |
| Discounts | Sum of Senior/PWD discounts | |
| Truncation adjustment | Sum of rounding adjustments | |
| Refunds | Sum of approved refunds | |
| Net Sales | Gross Sales − Discounts − Truncation − Refunds | Approved 2026-12-24; equals amount collected |
| Transactions | Count of paid orders | Excludes cancelled |
| Items Sold | Sum of quantities in paid orders | Refunded items reported separately |
| Average Sale | Net Sales ÷ Transactions | Empty when Transactions = 0 |
| Top 5 | Top 5 items by quantity sold in the selected period filter | Approved 2026-12-24; revenue shown as a secondary column |
| Peak times | Count of paid orders by hour/day/month | Uses Asia/Manila timezone |
| Top by category | Quantity/revenue by category | Milk Tea, Praf, Fruit Tea, Ice Coffee, HotBrew |
| Low stock | Ingredients with quantity ≤ threshold | |
| Out of stock | Ingredients with quantity = 0 | |

### 7.2 Rules

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-REP-001 | Reports show sales and stock metrics only; no profit in v1 | Owner | Approved |
| BR-REP-002 | Reports can be exported to CSV and printed/PDF | Owner | Approved |
| BR-REP-003 | Reports use Asia/Manila dates and times | Design | Approved |
| BR-REP-004 | Only Owner and Manager can view reports | Owner | Approved |
| BR-REP-005 | Report values must reconcile: Gross − Discounts − Truncation − Refunds = Net Sales | Design | Approved |

## 8. Data requirements

- Orders: timestamps, status, payment method, totals, discount, truncation adjustment, refunds.
- Order items: product, category, size, quantity, line total.
- Stock movements: ingredient, type, quantity, reason, user, timestamp.
- No cost data in v1.
- Export files may contain business sales data; handle them as business records.

## 9. Security and privacy

- Owner/Manager only; server-side authorization.
- Exported CSV files contain sales data; do not commit them to the repository.
- No customer contact data beyond first names.

## 10. UI states and accessibility

- Loading, empty, error, and success states.
- Phone-friendly tables or cards; readable numbers.
- Clear date filter and export buttons.
- Print layout that fits a page.

## 11. Integrations and dependencies

- Orders and payments: `menu-and-ordering.md`, `payments-discounts-refunds.md`.
- Stock: `inventory.md`.
- No external analytics service.

## 12. Acceptance criteria

| ID | Given | When | Then | Status |
|---|---|---|---|---|
| AC-REP-001 | A period with paid orders | The sales summary is opened | Gross, Discounts, Truncation, Refunds, Net Sales, Transactions, Items Sold, and Average Sale are shown | Draft |
| AC-REP-002 | A report on screen | CSV is exported | The CSV values match the screen | Draft |
| AC-REP-003 | A report with discounts and truncation | It is calculated | Gross − Discounts − Truncation − Refunds = Net Sales | Draft |
| AC-REP-004 | A report screen | Profit is requested | No profit value is shown | Draft |
| AC-REP-005 | A cashier account | Reports are requested | The server denies the request | Draft |
| AC-REP-006 | An ingredient at or below threshold | Low-stock report is opened | The ingredient is listed | Draft |
| AC-REP-007 | Stock movements exist | Stock log is opened | Type, quantity, reason, user, and timestamp are shown | Draft |
| AC-REP-008 | An empty period | A report is opened | An empty state is shown | Draft |

## 13. Test scenarios

- Happy path: a day with mixed categories, discounts, and refunds.
- Boundary: no transactions; a single transaction; exact whole-peso totals; totals with truncation.
- Invalid inputs: invalid date range; end date before start date.
- Permission: cashier/barista blocked.
- Failure: connection lost during export.

## 14. Open questions and assumptions

| Item | Type | Owner | Resolution/status |
|---|---|---|---|
| Net Sales definition | Question | Owner | Closed 2026-12-24 — Gross Sales − Discounts − Truncation − Refunds |
| Top 5 by day/month | Assumption | Owner | Resolved 2026-12-24 — Top 5 items in the selected period filter (Today/Week/Month/Custom/All), not per-hour tables |
| Top 5 by quantity vs revenue | Assumption | Owner | Quantity, with revenue secondary |
| Report priority order | Question | Owner | Open |
| Report retention | Question | Owner | Closed 2026-12-24 — keep all records in v1; no auto-delete or archive |
| Timezone | Assumption | Design | Asia/Manila |

## 15. Review and approval

- Reviewed by: Pending
- Approval date: Pending
- Notes: Content was confirmed by the owner in conversation on 2026-12-22; written document review is pending.
