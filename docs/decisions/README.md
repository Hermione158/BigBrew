# Architecture Decision Records (ADRs)

Use this folder to record important technical or product decisions that affect future work.

## When to create an ADR

Create an ADR when a decision has meaningful long-term impact, for example:

- application architecture or major module boundaries;
- database engine, data model approach, or important data ownership rules;
- authentication and authorization approach;
- payment gateway or payment flow;
- mobile/web communication or real-time tracking approach;
- deployment or hosting architecture;
- a significant privacy, security, or compliance design choice.

Do not create an ADR for every small implementation detail.

## Rules

1. Copy `000-template.md` and give the new file the next number, such as `001-use-postgresql.md`.
2. Keep the title and status clear: Proposed, Accepted, Rejected, or Superseded.
3. Record alternatives and trade-offs, not just the selected option.
4. An ADR is Accepted only after the project owner approves the decision.
5. Do not rewrite history when a decision changes. Mark the old ADR Superseded and link to the replacement.
6. After approval, update `docs/PLAN.md` if the decision changes the approved plan.
