# BigBrew POS and Inventory — Project Instructions

This repository is for the BigBrew project. The owner is learning software development and wants to understand the engineering, not just receive generated code.

## Session start and context loading

1. Read `docs/PLAN.md` and `docs/PROGRESS.md` at the start of every new session.
2. Inspect the actual repository and Git status before editing; preserve existing and uncommitted work.
3. Read only the specification(s), ADR(s), and source files needed for the current task. Do not load every document by default.
4. Use the latest `PROGRESS.md` handoff as context, then verify the actual code and test state.

## Scope and decision rules

- `docs/PLAN.md` is the project baseline and separates known information, proposed features, and open questions.
- The discussed core is a web-based POS, inventory management, and digital/online payment integration.
- Do not add a customer mobile app, rider app, delivery management, courier integration, or live tracking; these are outside the current discussed scope.
- Customer-facing website ordering, branch count, user roles, payment flow/provider, menu customizations, and inventory detail are not finalized. Do not guess.
- Do not silently change the approved requirements, choose a final stack, or add dependencies without explaining the reason and getting approval for consequential changes.

## Development and student learning

- Follow the SDLC gates and work on one approved, testable task at a time.
- Use simple Filipino/English (Taglish) in conversation and explanations. Prefer everyday Filipino words; avoid deep or formal Filipino. Keep technical terms in English when that is clearer.
- Explain important concepts with real-life examples. Explain why code and technologies are used.
- Explain significant code changes and encourage the owner to inspect, run, modify, and test them.
- Prefer a simple maintainable design. Follow the installed Ponytail principles without removing necessary validation, security, error handling, accessibility, or tests.
- Use specialist skills only when the current task actually needs them:
  - `application-security` — authentication, authorization, sensitive data, threat modeling, security review.
  - `software-architecture` — architecture, module boundaries, APIs, system diagrams, ADRs.
  - `testing-quality` — test strategy, acceptance criteria, regression/integration tests, quality gates.
  - `database-safety` — schema, queries, migrations, transactions, backups, production data.
  - `ui-ux-quality` — mobile-first screens, forms, accessibility, responsive behavior, interaction states.
  Do not load all of them by default; token cost matters. Load only the minimum relevant skill(s) for the current task.

## POS, inventory, and payment safeguards

- Confirm real shop workflows and business rules before implementing pricing, variants, discounts, voids, refunds, stock deduction, or purchasing logic.
- Enforce business rules and authorization on the server, not only in the UI.
- Verify payment status server-side using the provider's approved method/webhook. Do not trust a browser redirect or client-side success message as proof of payment.
- Make payment-event handling safe against duplicate notifications and retries.
- Never store raw card numbers, CVVs, passwords, API keys, payment secrets, or real customer/business records in source control or documentation.

## Documentation and handoff

- Update `docs/PROGRESS.md` after every meaningful session with completed work, changed files, tests actually run and results, blockers, and a clear next-session handoff.
- Update `docs/PLAN.md` only when the owner approves a meaningful scope, requirement, architecture, or roadmap change.
- Record significant approved technical choices in `docs/decisions/` using an ADR.
- Keep detailed module behavior in `docs/specifications/`; load only the specification relevant to the current task.
- Never claim tests, stakeholder approvals, payment integrations, or deployments exist unless verified.

## Change safety

- Inspect the project's actual commands/configuration before running them. Do not invent commands.
- Do not commit, push, publish, deploy, reset data, change payment settings, or run destructive database operations without explicit approval.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
