# ADR-005: Sales and stock reports in v1; profit deferred

- **Status:** Accepted
- **Date:** 2026-12-22
- **Decision owner:** Project owner
- **Related requirements/specifications:** BB-DEC-013; BB-FR-011, BB-FR-018, BB-FR-020; BB-NFR-004; `docs/specifications/reports.md`
- **Supersedes / superseded by:** N/A

## 1. Context

The owner/manager wants reports for:

- Top 5 best-selling items, by day/month.
- Peak customer times by day/hour/month.
- Top-selling category (Milk Tea, Fruit Tea, Praf, HotBrew, Ice Coffee).
- Low-stock and out-of-stock ingredients.
- A stock log.
- Sales metrics: Gross Sales, Net Sales, Discounts, Transactions, Items Sold, Average Sale, with date filters.
- CSV export and print.

They also asked for profit. However, the business does **not** track ingredient costs, so profit cannot be computed honestly.

## 2. Decision drivers

- Deliver the reports the owner actually needs.
- Do not fabricate a profit number.
- Capture the data needed for future reports.
- Keep v1 simple.

## 3. Options considered

### Option A — Sales and stock reports only (selected)
- Benefits: delivers real value; honest; no cost data needed; simpler.
- Drawbacks: no profit report.
- Risks: the owner may expect profit later; cost tracking would be a new feature.

### Option B — Add cost tracking and profit now
- Benefits: full financial reporting.
- Drawbacks: requires purchase cost per ingredient, which the business does not track; extra data entry; more scope.
- Risks: inaccurate profit if costs are incomplete.

### Option C — No reports in v1
- Benefits: smallest scope.
- Drawbacks: misses a key owner requirement.
- Risks: the system would not answer the owner's main questions.

## 4. Decision

Adopt **Option A**: sales and stock reports in v1. Profit is **deferred** until cost tracking exists.

Reports included:

1. Sales summary: Gross Sales, Net Sales, Discounts, Refunds, Truncation adjustment, Transactions, Items Sold, Average Sale.
2. Top 5 best-selling items; filter by period.
3. Peak customer times by day/hour/month.
4. Top-selling by category.
5. Low-stock and out-of-stock ingredients.
6. Stock log.
7. CSV export; print/PDF through the browser.

## 5. Consequences

- Positive consequences: useful, honest reports; no fabricated profit; simpler data model.
- Negative consequences / trade-offs: no profit; cost tracking is a future feature.
- Follow-up work: capture timestamps, item categories, discounts, refunds, and stock movements from day one; define report filters; implement CSV/print.

## 6. Security, privacy, and data impact

- Reports are visible to Owner and Manager only.
- No confidential ingredient costs in the repository or docs.
- Export files may contain sales data; handle them as business records.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-22
