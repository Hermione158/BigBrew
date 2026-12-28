# Payments, Discounts, and Refunds Specification

- **Status:** Draft — content owner-confirmed 2026-12-22; Gate 2 updates owner-confirmed 2026-12-23; Gate 4 decisions owner-approved 2026-12-24; optional Senior/PWD ID capture approved 2026-12-25; Senior/PWD ID number format and validation confirmed 2026-12-27; same-day refund/remake window confirmed 2026-12-28; document review pending
- **Version:** 0.6
- **Last updated:** 2026-12-28
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-005, BB-FR-006, BB-FR-014, BB-FR-015; BB-NFR-002, BB-NFR-009
- **Related ADRs:** ADR-002, ADR-004, ADR-009

## 1. Purpose

Record cash and GCash payments honestly, apply the Senior/PWD discount correctly, handle centavos the way the shop does, and handle refunds and remakes without corrupting sales or stock data.

## 2. Scope

### In scope
- Payment methods: Cash and GCash (static QR).
- Cashier marks an order paid after visually checking the GCash screenshot.
- Senior/PWD 20% discount on the whole order, including paid add-ons.
- Integer-centavo money handling; truncate the final total after discount.
- Per-item refund and remake handling.

### Out of scope
- Payment gateway, webhook, or server-side verification.
- Card payments.
- Automatic refunds through GCash.
- ID image/photo capture (only optional Senior/PWD ID type and number are recorded).

## 3. Actors and permissions

| Actor/role | Allowed actions | Restrictions |
|---|---|---|
| Owner | All payment, discount, refund, and remake actions | None |
| Manager | Mark paid; apply discount; approve refunds; record remake | Cannot mark Preparing/Ready; cannot remove the owner |
| Cashier | Mark paid; apply Senior/PWD after ID check; record remake | Cannot approve a refund; cannot mark Preparing/Ready |
| Barista | View and mark remake tasks Done | Cannot see payments or discounts |

## 4. Preconditions and trigger

- Preconditions: the order is confirmed (Placed); the cashier is signed in.
- Refund/remake precondition: refunds and remakes can only be recorded on the same Asia/Manila calendar day as the payment (`payments.marked_at`).
- Trigger: the customer pays, or an item needs a remake/refund.

## 5. Main workflow — payment

1. Cashier confirms the order.
2. Customer pays cash or scans the GCash QR.
3. Cashier checks the GCash screenshot (or receives cash).
4. Cashier selects the payment method and marks the order **Paid**.
5. The system records the method, amount, marking user, and timestamp.
6. The order appears in the barista queue.

## 6. Alternate and failure workflows

- **Invalid or reused screenshot:** the cashier is the only check in v1; the system cannot verify. Document this limitation.
- **Wrong amount:** the cashier corrects the order before marking paid.
- **Discount without a valid ID:** the cashier must not apply the discount.
- **Invalid Senior/PWD ID number:** if the cashier enters an ID number that does not exactly match `RR-PPMM-BBB-NNNNNNN` (19 characters: 2-4-3-7 digits separated by hyphens), show a clear validation error and do not apply the discount; keep the entered value so it can be fixed or cleared, and never silently strip, reformat, or drop it. A blank ID number is still allowed and the discount still applies.
- **Refund requested:** Manager/Owner approval required; cash only; same payment day only.
- **Refund after Claimed:** allowed within the same payment day with Manager/Owner approval; record the refund against the affected drink.
- **Remake requested:** record the remake; no money moves; same payment day only. It appears on the barista queue as Pending until marked Done.
- **Refund/remake requested after the payment day:** the order screen hides the Refund / remake actions and shows `Refunds and remakes are only allowed on the day the order was paid (Asia/Manila).`; direct server calls are rejected with the same message and write nothing. Retrying an already-recorded request with the same idempotency key still returns the recorded result.
- **Connection lost:** do not mark paid until the request succeeds; show a clear error.

## 7. Business rules

### 7.1 Payment

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-PAY-001 | Payment methods are Cash and GCash (static QR) | Owner | Approved |
| BR-PAY-002 | The cashier visually checks the GCash screenshot; the system does not verify | Owner | Approved |
| BR-PAY-003 | Payment happens before the barista prepares the drink | Owner | Approved |
| BR-PAY-004 | The payment status is "manually marked as paid by the cashier" | Design | Never display "verified" |
| BR-PAY-005 | GCash refunds are paid back in cash | Owner | Approved |

### 7.2 Discount

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-DISC-001 | Senior/PWD discount is 20% of the whole order, including paid add-ons | Owner | Approved |
| BR-DISC-002 | The cashier applies the discount after checking the physical ID | Owner | Approved |
| BR-DISC-003 | Senior/PWD ID type (`senior`/`pwd`) and ID number are optional on the discount; when provided they are stored only on `discounts` and never in audit logs, reports, CSV, or logs | Owner | Approved 2026-12-25 |
| BR-DISC-004 | When an ID number is entered it must exactly match `RR-PPMM-BBB-NNNNNNN` (2 digits, `-`, 4 digits, `-`, 3 digits, `-`, 7 digits = 16 digits + 3 hyphens = 19 characters); same format for Senior and PWD; blank remains allowed. Invalid values show a clear error, block applying the discount, are not silently dropped or auto-stripped, and are rejected by server validation and a DB check constraint | Owner | Approved 2026-12-27; ADR-009 |

### 7.3 Money handling

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-MONEY-001 | Compute in integer centavos; never use floating point | Design | Approved |
| BR-MONEY-002 | Apply the discount first, then truncate the final total to whole pesos | Owner | Approved |
| BR-MONEY-003 | Truncation applies to all payment methods, on the grand total | Owner | Approved |
| BR-MONEY-004 | Store `exact_total`, `payable`, and `rounding_adjustment` | Design | Approved |

Example:

```
Subtotal            ₱71.00
Senior/PWD 20%     −₱14.20
Exact total         ₱56.80
Truncation         −₱0.80
Payable             ₱56.00
```

### 7.4 Refund and remake

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-REF-001 | Refunds are per drink (unit), even when a line has quantity > 1, not automatically the whole order | Owner | Approved 2026-12-23 |
| BR-REF-002 | Remake/replace is the default remedy; no money moves; the remake task appears in the barista queue and is Pending until marked Done by the Barista or Owner | Owner | Approved 2026-12-23 |
| BR-REF-003 | Cash refund is exceptional and requires Manager/Owner approval | Owner | Approved |
| BR-REF-004 | A partial refund uses the affected drink's discounted price, truncated | Design | Approved |
| BR-REF-005 | Total refunds must not exceed the original payable | Design | Approved |
| BR-REF-006 | A full refund returns the original payable, not the sum of per-item truncations | Design | Approved |
| BR-REF-007 | Refunds are paid in cash, even for GCash payments | Owner | Approved |
| BR-REF-008 | Refunds may be recorded after the order is Claimed, with Manager/Owner approval, within the same payment day (BR-REF-013) | Owner | Approved 2026-12-23; clarified 2026-12-28 |
| BR-REF-009 | Refunded quantity per drink cannot exceed the ordered quantity | Design | Approved 2026-12-23 |
| BR-REF-010 | The refund that completes a full refund equals `payable − total already refunded`; any remainder above the truncated per-drink lines goes on the last refund line. The remainder can exceed ₱1 for multi-drink orders | Owner | Approved 2026-12-24 |
| BR-REF-011 | Remake quantity per task is `1..ordered quantity`; no cumulative remake cap across tasks | Owner | Approved 2026-12-24 |
| BR-REF-012 | Remakes can be recorded by Cashier, Manager, or Owner; marked Done by Barista or Owner | Owner | Confirmed 2026-12-24 |
| BR-REF-013 | Refunds and remakes can only be recorded on the same Asia/Manila calendar day as the payment (`payments.marked_at`); applies to both remedies and all roles, with no override. Marking an already-recorded remake Done is not blocked by the window. Idempotent retries of already-recorded requests return the recorded result even after the day ends | Owner | Confirmed 2026-12-28; ADR-004 amendment |

## 8. Data requirements

- **Payment:** order, method (cash/GCash), amount, marked_by, marked_at, status.
- **Discount:** order, type (Senior/PWD), rate (20%), amount, applied_by, applied_at; optional id_type (`senior`/`pwd`) and id_number (when the ID is shown). If non-blank, id_number must be exactly 19 characters in the `RR-PPMM-BBB-NNNNNNN` format (2-4-3-7 digits separated by hyphens) for both Senior and PWD; stored as `text`.
- **Refund + RefundLine:** order, order item(s), quantity refunded, amount, reason, approved_by, created_at, method (cash).
- **Remake:** order item, quantity, reason, status (Pending/Done), recorded_by, completed_by/at; stock effect is recorded manually as a stock movement, not auto-deducted.
- **Money/refund state:** Unpaid, Paid, Partially Refunded, Refunded — derived from Payment and Refund records; does not overwrite fulfillment status.
- **Validation:** refunded quantity ≤ ordered quantity; total refunds ≤ payable; refunds and remakes only on the payment day in Asia/Manila (server-checked against `payments.marked_at`); discount only with a valid check; payment amount matches payable; optional ID number blank or exact 19-character `RR-PPMM-BBB-NNNNNNN` format (invalid rejected clearly, no silent drop).
- **Sensitive data:** no card data; optional Senior/PWD ID type/number stored only on `discounts`, never in audit logs, reports, CSV, or logs; no ID image.

## 9. Security and privacy

- Only the cashier, manager, or owner can mark a payment.
- Only the manager or owner can approve a refund.
- Audit every discount, refund, and payment marking; the optional Senior/PWD ID type/number is never copied into audit data.
- Never claim server-side payment verification.
- Do not store payment secrets or card data.
- Optional Senior/PWD ID type/number stays on the `discounts` row only — excluded from reports, CSV, logs, and error messages; no ID image is captured.

## 10. UI states and accessibility

- Show fulfillment and money/refund state separately (for example, "Preparing · Partially Refunded").
- Clear payment state: Unpaid, Paid (manual), Partially Refunded, Refunded.
- Show which drinks are refunded; fully refunded orders leave the barista queue and cannot be marked Claimed.
- Show the exact total, discount, truncation, and payable on one screen.
- Discount confirmation offers optional ID type (Senior/PWD) and ID number fields; both can be left blank and never block applying the discount. When an ID number is entered, show the expected format (`RR-PPMM-BBB-NNNNNNN`, 19 characters) and an inline error if invalid; block applying until it is fixed or cleared, keep the entered value, and never strip/reformat it silently. The mobile input hint/keyboard should still allow typing the three hyphens. Error messages must not echo the entered ID number.
- Large buttons for Cash and GCash.
- Confirmation step before marking paid or approving a refund.
- After the payment day (Asia/Manila), the order screen replaces the Refund / remake controls with `Refunds and remakes are only allowed on the day the order was paid (Asia/Manila).`

## 11. Integrations and dependencies

- Order and pricing: `menu-and-ordering.md`.
- Stock effect of remakes: `inventory.md`.
- Sales and refund totals: `reports.md`.
- No external payment provider in v1.

## 12. Acceptance criteria

| ID | Given | When | Then | Status |
|---|---|---|---|---|
| AC-PAY-001 | A confirmed order | The cashier marks Cash paid | Method, amount, user, and timestamp are recorded | Draft |
| AC-PAY-002 | A GCash payment | The cashier marks paid | The status says "manually marked as paid", not "verified" | Draft |
| AC-PAY-003 | A ₱71 order with Senior/PWD | The discount is applied | Exact ₱56.80, payable ₱56.00, adjustment ₱0.80 | Draft |
| AC-PAY-004 | A cashier account | It tries to approve a refund | The server denies the request | Draft |
| AC-PAY-005 | A wrong flavor in one item | The cashier records a remake | No money moves and the remake is logged | Draft |
| AC-PAY-006 | A partial refund of one item | The refund is approved | The amount is the item's discounted price, truncated | Draft |
| AC-PAY-007 | Refunds totaling more than payable | The refund is submitted | The server rejects it | Draft |
| AC-PAY-008 | A full refund | It is approved | The original payable is returned | Draft |
| AC-PAY-009 | A GCash-paid order | A refund is approved | The refund is cash | Draft |
| AC-PAY-010 | A discount is applied | The action completes | The discount and the applying user are audited | Draft |
| AC-PAY-011 | A Claimed order | A Manager approves a refund for one drink | The refund is recorded and the order remains Claimed | Draft |
| AC-PAY-012 | A cashier records a remake | The barista queue is viewed | A Pending remake task is shown; Barista/Owner can mark it Done | Draft |
| AC-PAY-013 | 3 drinks × ₱31.00 with Senior/PWD (payable ₱74.00) | All three drinks are refunded | Two partial refunds are ₱24.00 each; the final refund is ₱26.00; total refunds = ₱74.00 | Draft |
| AC-PAY-014 | A remake for an item with ordered quantity 2 | A second remake task of quantity 2 is recorded | Allowed (per-task cap only, no cumulative cap) | Draft |
| AC-PAY-015 | A Senior/PWD discount | It is applied without ID type or number | The discount succeeds; ID fields stay empty | Draft |
| AC-PAY-016 | A Senior/PWD discount with ID type and a valid-format ID number | It is applied | The ID type/number is saved only on the discount; it does not appear in audit, reports, CSV, or logs | Draft |
| AC-PAY-017 | A Senior or PWD ID number in the exact `RR-PPMM-BBB-NNNNNNN` format | The discount is applied | Both Senior and PWD accept the same 19-character format; digits/hyphens are stored unchanged on `discounts` | Draft |
| AC-PAY-018 | A blank ID number | The discount is applied | The discount succeeds; `id_number` stays null | Draft |
| AC-PAY-019 | An invalid ID number (`asdasd`, `123-456`, digits-only without hyphens, wrong group lengths, spaces/symbols, or wrong length) | The cashier tries to apply the discount | A clear error is shown without echoing the ID number; the discount is not applied; no discount row/totals/audit changes are written; the field keeps the value so it can be fixed or cleared; direct DB insertion is rejected by the check constraint | Draft |
| AC-PAY-020 | A paid order whose payment day in Asia/Manila has ended | Refund or remake is attempted | The order screen shows the closed-window message and no Refund / remake buttons; the server rejects direct calls with the same message; no refund/remake row or audit is written | Draft |
| AC-PAY-021 | A paid order on the same Asia/Manila day (including after Claimed) | Manager approves a refund or Cashier records a remake | The action succeeds as before; retrying the same already-recorded request after the day ends returns the recorded result; marking a Pending remake Done is still allowed | Draft |

## 13. Test scenarios

- Happy path: cash payment; GCash payment; Senior/PWD order.
- Boundary: exact total already whole; exact total with .99; full refund; partial refund of one drink; refund one drink from a line with quantity > 1.
- Invalid inputs: refund above payable; refunded quantity above ordered quantity; discount without ID; duplicate payment marking; invalid Senior/PWD ID numbers (letters, wrong hyphen grouping, digits-only without hyphens, missing/extra characters, internal spaces) rejected with a clear error and no silent drop; valid format accepted for both Senior and PWD; blank ID allowed.
- Permission: cashier cannot refund; barista cannot see payments; manager cannot mark Preparing/Ready.
- Failure: connection lost while marking paid; duplicate submit.
- Refund after Claimed with Manager/Owner approval (same payment day).
- Payment-day boundary (Asia/Manila): refunds and remakes succeed on the payment day and are rejected with no writes on the next day; idempotent retries stay safe.
- Remake queue: cashier records remake; barista marks Done.

## 14. Open questions and assumptions

| Item | Type | Owner | Resolution/status |
|---|---|---|---|
| Net Sales definition | Question | Owner | Resolved 2026-12-24 — Gross Sales − Discounts − Truncation − Refunds |
| Senior/PWD ID record-keeping | Question | Owner | Closed 2026-12-25 — optional ID type (`senior`/`pwd`) + number stored only on `discounts`; discount applies with or without them; never in audit logs, reports, CSV, or logs; no ID image |
| Senior/PWD ID number format and validation | Question | Owner | Closed 2026-12-27 — same format for Senior and PWD: exactly 19 characters `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits separated by hyphens); blank allowed; invalid rejected clearly with no auto-strip/silent drop; server validation + DB check constraint (ADR-009) |
| Partial-refund rounding edge case | Question | Owner | Closed 2026-12-24 — truncated discounted price per drink; refund completing a full refund tops up to payable with remainder on the last refund line (BR-REF-010) |
| Refund/remake time window | Question | Owner | Closed 2026-12-28 — same Asia/Manila calendar day as the payment (`payments.marked_at`) only, for both refunds and remakes, all roles, no override (BR-REF-013) |
| Record-remake permission | Assumption | Owner | Confirmed 2026-12-24 — Cashier/Manager/Owner record; Barista/Owner mark Done |
| Optional GCash reference capture | Question | Owner | Future improvement |
| Discount stacking | Assumption | Owner | Only Senior/PWD; no other promos |

## 15. Review and approval

- Reviewed by: Pending
- Approval date: Pending
- Notes: Content was confirmed by the owner in conversation on 2026-12-22; written document review is pending.
