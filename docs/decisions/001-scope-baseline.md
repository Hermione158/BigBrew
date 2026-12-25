# ADR-001: Single-branch, staff-only, mobile-first web application

- **Status:** Accepted
- **Date:** 2026-12-22
- **Decision owner:** Project owner
- **Related requirements/specifications:** BB-DEC-001, BB-DEC-002, BB-DEC-010; BB-NFR-005, BB-NFR-007; `docs/specifications/roles-permissions.md`
- **Supersedes / superseded by:** N/A

## 1. Context

BigBrew is a milk tea shop with one branch. Orders and stock are currently recorded on paper; there is no computer at the counter. The staff (Owner, Manager, Cashier, Barista) each have a phone, and there is WiFi at the counter. The project is a self-project for capstone preparation, with no fixed deadline.

A decision is needed now because the branch model, user model, and device model determine the whole data model and UI direction.

## 2. Decision drivers

- Match the real workflow: staff-only, one branch, phone devices.
- Keep cost and operational complexity low.
- Keep the scope small enough to finish and learn from.
- Avoid building customer accounts, delivery, or multi-branch features that the business does not need.
- Protect privacy: no customer accounts, only a first name per order.

## 3. Options considered

### Option A — Single-branch, staff-only, mobile-first web app (selected)
- Benefits: smallest useful scope; no branch/customer modules; cheap; matches the real workflow; easy to explain.
- Drawbacks: depends on WiFi; no offline mode; phone-only UI limits report density.
- Risks: if the business opens a second branch or wants online ordering later, the model must change.

### Option B — Multi-branch plus customer ordering
- Benefits: future-proof if the business expands.
- Drawbacks: branch tables, per-branch stock/users/reports, customer accounts, public menu, online checkout; roughly doubles the project.
- Risks: builds features the business did not ask for; higher risk of not finishing.

### Option C — Desktop-only POS
- Benefits: larger screen for reports.
- Drawbacks: the shop has no computer; contradicts the device constraint.
- Risks: the system would not be usable at the counter.

## 4. Decision

Adopt **Option A**: a single-branch, staff-only, mobile-first web application. No customer-facing site, no customer accounts, no delivery or rider features.

## 5. Consequences

- Positive consequences: simpler schema and UI; lower cost; faster delivery; matches the real workflow.
- Negative consequences / trade-offs: WiFi dependency; no offline mode; limited screen space; future expansion requires a new decision.
- Follow-up work: Gate 2 data model; Gate 3 stack selection; confirm the WiFi-down fallback.

## 6. Security, privacy, and data impact

- Staff accounts with least privilege; server-side authorization.
- No customer accounts. Only a first name is stored per order.
- No confidential ingredient data in the repository or documentation.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-22
