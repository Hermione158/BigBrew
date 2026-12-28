# ADR-004: Integer-centavo money, truncation, and per-item refund/remake rules

- **Status:** Accepted
- **Date:** 2026-12-22
- **Decision owner:** Project owner
- **Related requirements/specifications:** BB-DEC-011, BB-DEC-012, BB-DEC-015; BB-FR-004, BB-FR-014, BB-FR-015; BB-NFR-009; `docs/specifications/payments-discounts-refunds.md`
- **Supersedes / superseded by:** N/A (amended by Gate 2 decisions on 2026-12-23: per-drink refunds, refunds after Claimed, remake task on the barista queue; amended by Gate 4 review 2026-12-24: refund allocation rounding rule; amended 2026-12-25: optional Senior/PWD ID type and number capture on `discounts`; amended 2026-12-27: exact Senior/PWD ID number format and validation, see ADR-009; amended 2026-12-28: same-day refund/remake window; see `docs/PLAN.md` and `docs/specifications/payments-discounts-refunds.md`)

## 1. Context

Menu prices and add-ons are whole pesos. The 20% Senior/PWD discount creates fractions (for example, ₱71.00 × 0.8 = ₱56.80). The owner observed that the shop **drops the centavos** (₱95.60 → ₱95) instead of rounding.

Refunds are handled **per item**: a wrong flavor in one drink does not refund the whole order. The default remedy is a **remake/replace** with no money movement. A **cash refund** is exceptional (for example, a bad seal caused a spill) and needs manager approval.

A decision is needed now because money rules affect pricing, receipts, refunds, reports, and tests.

## 2. Decision drivers

- Match the real practice.
- Avoid floating-point errors.
- Keep reports reconcilable.
- Prevent over-refunding and abuse.
- Keep the rules simple enough to explain and test.

## 3. Options considered

### Option A — Integer centavos; discount first, then truncate the final total (selected)
- Benefits: exact; matches the observed practice; no floating-point errors; reconcilable with an adjustment field.
- Drawbacks: the shop loses up to ₱0.99 per discounted order; partial refunds need an edge-case rule.
- Risks: if the owner changes the rule later, receipts and reports must change too.

### Option B — Floating point with round-half-up
- Benefits: familiar.
- Drawbacks: floating-point errors; does not match the observed practice.
- Risks: centavo drift in totals and reports.

### Option C — Round to nearest peso
- Benefits: simple.
- Drawbacks: does not match the practice (₱95.60 would become ₱96).
- Risks: customer and staff confusion.

## 4. Decision

Adopt **Option A**:

- Compute in integer centavos; never use floating point for money.
- Apply the Senior/PWD 20% discount to the whole order, including paid add-ons.
- **Truncate the final total** to whole pesos (floor) after the discount.
- Truncation applies to all payment methods, on the grand total.
- Store `exact_total`, `payable`, and `rounding_adjustment`.

Refund/remake rules:

- Refunds are **per item**.
- **Remake/replace** is the default remedy; no money moves; record the remake and its stock effect.
- **Cash refund** is exceptional and requires **manager approval**.
- A partial refund uses the affected item's discounted price, truncated.
- Total refunds must not exceed the original payable.
- A full refund returns the original payable, not the sum of per-item truncated amounts.
- Refunds are paid in cash, even for GCash payments.

### 2026-12-24 amendment — refund allocation rounding rule (owner-approved)

- Partial refund (not all ordered units refunded after this refund): line amount = discounted unit price of the drink, truncated, × quantity.
- The refund that completes a full refund (all ordered units refunded) makes the order's total refunds equal `orders.payable_centavos`: its amount = `payable − total already refunded`. Each line uses the truncated per-drink amount; any remainder goes on the last `refund_lines.amount_centavos` row in the same transaction.
- Example: 3 drinks × ₱31.00 with Senior/PWD → subtotal ₱93.00, discount ₱18.60, exact ₱74.40, payable ₱74.00. Per-drink truncated refund is ₱24.00. Refunding two drinks gives ₱48.00; the final drink's refund is ₱26.00 so the total is ₱74.00.
- The remainder can exceed ₱1 for multi-drink orders (roughly up to one peso per drink before the last). Total refunds never exceed payable.

### 2026-12-25 amendment — optional Senior/PWD ID capture (owner-approved)

- The Senior/PWD 20% discount is unchanged and applies **with or without** recorded ID details.
- Optional `discounts.id_type` (`senior`/`pwd`) and `discounts.id_number` record the ID when shown: trimmed, non-empty when present, max length (e.g. 64); no ID image is captured.
- ID type and number are stored only on `discounts`; they are excluded from `audit_logs`, reports, CSV exports, application logs, and error messages, and are not shown to Barista.

### 2026-12-27 amendment — Senior/PWD ID number format (owner-approved)

- Supersedes the 2026-12-25 generic "trimmed, non-empty when present, max length (e.g. 64)" rule for `discounts.id_number`.
- The ID number remains optional: blank/whitespace-only becomes `NULL` and the discount still applies.
- When present, after trimming outer whitespace the ID number must be exactly 19 characters in the format `RR-PPMM-BBB-NNNNNNN` — 2 digits, `-`, 4 digits, `-`, 3 digits, `-`, 7 digits (`^[0-9]{2}-[0-9]{4}-[0-9]{3}-[0-9]{7}$`), 16 digits + 3 hyphens. Both Senior Citizen and PWD IDs use the same format.
- Invalid values are rejected with a clear error; the value is not auto-stripped, auto-formatted, or silently dropped. Validate on the server, enforce with a PostgreSQL check constraint, and test direct database rejection.
- The ID number stays excluded from audit logs, reports, CSV exports, application logs, and error messages, and is not shown to Barista. See ADR-009.

### 2026-12-28 amendment — same-day refund/remake window (owner-approved)

- A refund or remake can only be **recorded on the same Asia/Manila calendar day as the payment** (`payments.marked_at`, fixed UTC+8, no DST). This applies to both remedies and all roles, including Owner; there is no override.
- The window is enforced on the server (`approveRefund`, `recordRemake`) and reflected in the order screen, which hides the Refund / remake controls after the payment day and shows: `Refunds and remakes are only allowed on the day the order was paid (Asia/Manila).`
- Rejections write no refund, refund line, remake, or audit row. Existing rules still apply within the day (per-drink caps, cash only, Manager/Owner approval for refunds, refunds after Claimed allowed).
- Idempotent retries of already-recorded requests return the recorded result even after the day ends; a Pending remake recorded on the payment day can still be marked Done by the Barista/Owner after midnight.
- No database migration and no new dependency; this narrows the existing BR-REF-008 "refunds after Claimed" rule with the same-day limit (BR-REF-013).

## 5. Consequences

- Positive consequences: exact money handling; matches the practice; reports reconcile; refunds are controlled.
- Negative consequences / trade-offs: up to ₱0.99 less per discounted order; the last refund line in a multi-drink full refund can absorb more than ₱1 of remainder; needs an adjustment record.
- Follow-up work: receipt lines for discount and truncation; audit for discounts/refunds; remake stock movement; tests for boundary cases.

## 6. Security, privacy, and data impact

- Audit who applied a discount and who approved a refund.
- Manager-only refund permission.
- No payment secrets or card data.
- Optional Senior/PWD ID type/number: stored only on `discounts`; never in audit logs, reports, CSV exports, or logs; no ID image. (Added 2026-12-25.) ID number validated to the 19-character `RR-PPMM-BBB-NNNNNNN` format when present, with a DB check constraint; no auto-strip or silent drop. (Amended 2026-12-27, ADR-009.)
- Refund records must include amount, reason, approver, and timestamp.
- Refunds and remakes are only recorded on the same Asia/Manila day as the payment; the server checks `payments.marked_at`, writes nothing when rejected, and the order screen shows the closed-window message. (Added 2026-12-28.)

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-22
