# ADR-003: Ingredient-level inventory with manual stock movements

- **Status:** Accepted
- **Date:** 2026-12-22
- **Decision owner:** Project owner
- **Related requirements/specifications:** BB-DEC-005, BB-DEC-006, BB-DEC-017; BB-FR-007, BB-FR-008, BB-FR-009; `docs/specifications/inventory.md`
- **Supersedes / superseded by:** N/A

## 1. Context

BigBrew tracks inventory **by ingredient**, not by finished product. The stock sheets and recipes are confidential and were not shared. The staff follow a recipe but do not have written measurements (grams/ml). Units are countable: packs, bottles, and pieces. There is no cost tracking.

A decision is needed now because ingredient tracking, recipe deduction, and cost tracking have very different data models and accuracy expectations.

## 2. Decision drivers

- Be honest: do not fabricate stock numbers.
- Respect confidentiality: the owner controls ingredient data.
- Keep v1 simple and usable without exact recipes.
- Leave room for recipe auto-deduction later.
- Support low-stock alerts and a stock log.

## 3. Options considered

### Option A — Manual stock movements plus low-stock thresholds (selected)
- Benefits: works with the current practice; honest; no recipe data needed; owner-defined ingredients and units.
- Drawbacks: manual effort; stock can drift without regular counts; no automatic deduction per sale.
- Risks: if counts are not done, the stock report becomes stale.

### Option B — Recipe-based auto-deduction
- Benefits: automatic deduction per sale; less manual work.
- Drawbacks: requires measured recipes per drink and size; the recipes are confidential and have no written measurements.
- Risks: fabricated numbers; reports look accurate but are not.

### Option C — Finished-product inventory
- Benefits: simple per-item counting.
- Drawbacks: contradicts the real practice (ingredient-level).
- Risks: does not answer the owner's actual stock questions.

## 4. Decision

Adopt **Option A**: ingredient-level inventory with manual stock movements (Stock In, Usage/Out, Adjustment, Physical Count), low-stock thresholds, and a stock log.

Recipe auto-deduction and cost tracking are **deferred**. If the owner later provides measured recipes, an optional recipe table can be added without changing the core model.

## 5. Consequences

- Positive consequences: honest and usable; no confidential data required; owner-defined ingredients; low-stock alerts and stock history.
- Negative consequences / trade-offs: manual entry; no automatic deduction; requires periodic counts.
- Follow-up work: ingredient catalog UI; stock reason list; count frequency; optional recipe table later.

## 6. Security, privacy, and data impact

- Ingredient names, quantities, and costs are owner-managed and confidential.
- Do not store confidential ingredient data in the repository or documentation.
- Demo/test data must be fake.
- Role-based access and audit logging for stock adjustments.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-22
