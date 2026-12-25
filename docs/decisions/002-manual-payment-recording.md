# ADR-002: Manual cash and GCash payment recording without a gateway in v1

- **Status:** Accepted
- **Date:** 2026-12-22
- **Decision owner:** Project owner
- **Related requirements/specifications:** BB-DEC-003, BB-DEC-004; BB-FR-005, BB-FR-006; BB-NFR-002; `docs/specifications/payments-discounts-refunds.md`
- **Supersedes / superseded by:** N/A

## 1. Context

BigBrew accepts cash and GCash through a **static QR code**. The customer scans the QR, pays, and shows the GCash receipt screenshot. The cashier visually checks the screenshot and accepts the order. There is no computer, no reference-number check, and no confirmation that the money actually reached the account.

A payment decision is needed now because it determines the payment data model, the order status flow, and the security claims the system can honestly make.

## 2. Decision drivers

- Match the real workflow; do not require a merchant account the business does not have.
- Keep cost and integration complexity low.
- Be honest about what the system can and cannot verify.
- Avoid storing card data or payment secrets.
- Leave room for a real gateway later.

## 3. Options considered

### Option A — Manual recording (selected)
- Benefits: matches current practice; no merchant account; no webhook; cheap; fast to build.
- Drawbacks: no server-side verification; fake or reused screenshots are possible; reconciliation is manual.
- Risks: a cashier could accept an invalid screenshot; no automatic refund path.

### Option B — Payment gateway with webhook (PayMongo, Xendit, Maya, etc.)
- Benefits: server-side verification; automatic status; refunds through the provider.
- Drawbacks: merchant account and fees; webhook handling; idempotency; sandbox/production setup; more complexity.
- Risks: merchant eligibility, fees, and operational support are unverified.

### Option C — Dynamic per-order QR
- Benefits: the QR encodes the exact amount; harder to reuse.
- Drawbacks: still needs a gateway; more integration work.
- Risks: highest complexity of the three.

## 4. Decision

Adopt **Option A**: record Cash and GCash manually. The cashier marks the order paid after visually checking the screenshot. The system must label this status as **"manually marked as paid by the cashier"**, never "verified".

No payment gateway, webhook, or card data in v1. A gateway remains a future option.

## 5. Consequences

- Positive consequences: matches the real workflow; no merchant account; no webhook complexity; low cost.
- Negative consequences / trade-offs: no server-side proof of payment; screenshot fraud/reuse is possible; refunds are cash and manual.
- Follow-up work: audit who marked a payment; consider optional GCash reference capture later; revisit a gateway if the business needs automatic verification.

## 6. Security, privacy, and data impact

- Never claim server-side payment verification.
- Record the payment method, amount, marking user, and timestamp.
- Do not store card numbers, CVVs, payment secrets, or provider keys.
- Refunds are cash only, even when the original payment was GCash.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-22
