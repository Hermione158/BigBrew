# Security Review — Auth, Permissions, Data, and Payments

- **Status:** Reviewed — Gate 4 owner review complete 2026-12-24; optional Senior/PWD ID capture approved 2026-12-25; Senior/PWD ID number format and customer first-name validation confirmed and implemented 2026-12-27; controls implemented through Slice 4 plus ADR-009 validation hardening are tracked in `docs/PROGRESS.md`
- **Version:** 0.4
- **Last updated:** 2026-12-27
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-005, 006, 012, 014, 015, 019; BB-NFR-001, 002, 003, 008, 010
- **Related ADRs:** ADR-002, ADR-006, ADR-007, ADR-009

## 1. Scope and honest status

This is a threat model and control plan for the v1 staff-only web app: Next.js on Vercel, Supabase Auth, Supabase Free PostgreSQL accessed through Drizzle, and manual Cash/GCash payment recording. It was written before implementation; implemented controls and test evidence are recorded in `docs/PROGRESS.md`, while items marked planned/pending remain to be implemented and verified.

Out of scope in v1: payment gateway/webhooks, customer accounts, online ordering, card data, file uploads, customer delivery data.

## 2. Assets and data classification

| Asset | Classification | Notes |
|---|---|---|
| Staff accounts, roles, sessions, Supabase admin/secret key, database URL | Critical secret | Theft can expose or alter all business data |
| Owner account | Critical access | Can manage users, menu/prices, reports, and all actions |
| Payments, discounts, refunds, audit log | Confidential business / integrity-critical | Must be accurate and attributable |
| Sales reports and CSV exports | Confidential business | Never commit exported files to Git |
| Ingredient names, stock quantities, thresholds | Confidential business | Never store real data in repo, docs, prompts, or tests |
| Customer first names | Personal data (minimal) | Only first name; no phone, address, or full identity details |
| Senior/PWD ID type and number (optional) | Personal data | Stored only on `discounts` when provided; never in `audit_logs`, reports, CSV exports, or logs; visible only to roles allowed to view discounts (not Barista) |
| Backups | Confidential business + personal | Store access-controlled outside the repository |

No card numbers, CVVs, wallet credentials, passwords in plain text, or payment secrets are collected in v1. Senior/PWD ID type and number are optional: stored only on `discounts` when provided, never in audit logs, reports, exports, or logs, and no ID image is captured.

## 3. Actors, entry points, and trust boundaries

- **Actors:** Owner (off-site), Manager, Cashier, Barista; each uses a phone browser. Anonymous visitor has no access.
- **Trust boundary 1 — browser to server:** all browser input is untrusted. Hidden buttons, client-side role state, and client-side price calculations are not security controls.
- **Trust boundary 2 — server to Supabase Auth:** server verifies the signed-in auth user (`getUser()` or equivalent server verification, not cookie-only reading). The app role comes from the `users` table, keyed by the verified auth user id.
- **Trust boundary 3 — server to PostgreSQL:** only Next.js server code connects via Drizzle using a server-only connection string. Browser never talks to PostgreSQL or the Supabase Data API for business data.
- **Trust boundary 4 — secrets:** Supabase service-role/secret key, DB URL, and any future secrets exist only in server environment variables. Publishable/anon key is not a database credential.
- **Outside the system:** the customer's GCash screenshot is checked by a human cashier. The system does not verify payment with GCash and must never claim to.

## 4. Authentication, session, and account controls

| Control | Plan | Notes |
|---|---|---|
| Identity provider | Supabase Auth email/password; `@supabase/ssr` cookie pattern for Next.js | No custom password hashing or session code |
| No public signup | Disable public registration; only Owner creates accounts via server-only admin API | Each staff member has their own account; no shared logins |
| Account creation/reset | Owner creates the account with a temporary password via the server-only admin API and sets `users.must_change_password = true`; the staff member must set a new password on first sign-in before using the app | Same flow for password resets; no reliance on email delivery in v1 |
| Session verification | Verify auth user on the server for every protected request; then load active `users` row | Inactive or missing profile is denied even with a valid auth session |
| Session cookies | Use Supabase SSR recommended cookie handling (HttpOnly, Secure, SameSite as supported), refresh in middleware | Verify exact cookie flags during implementation |
| Session lifetime | **8-hour idle timeout**; staff sign out at the end of their shift; Sign out is always reachable | Verify Supabase settings support this; enforce at app level if needed |
| Session termination | Sign out; Owner deactivation sets `is_active = false` and revokes/ban the Supabase Auth user so existing sessions stop working | Test that a deactivated user is denied on the next request |
| Login failures | Generic error message; no account enumeration; rate limiting from Supabase Auth and/or app-level limits | Verify Supabase Auth limits against current docs |
| Passwords | Supabase Auth hashing; never logged or stored in app tables. **Minimum 8 characters; no forced periodic rotation** | Owner-approved 2026-12-24; no complexity rules in v1 |
| Owner protection | Owner role is highest; cannot remove the last active Owner; only Owner manages users | **MFA for Owner deferred** (follow-up); strong password + no public signup in v1 |
| Authority | All role/permission checks use the `users.role` from PostgreSQL on the server | Never trust a role sent by the client or JWT metadata alone |

## 5. Authorization matrix and enforcement

Enforce the role matrix from `docs/specifications/roles-permissions.md` with one shared server helper (deny by default). Every page, server action, and route handler checks authentication **and** the specific permission before reading or writing. Record-level actions also check state (for example, cannot refund unpaid order; cannot mark a fully refunded order Claimed).

| Action | Owner | Manager | Cashier | Barista |
|---|---|---|---|---|
| View reports / export CSV | Yes | Yes | No | No |
| Manage menu, prices, availability | Yes | Yes | No | No |
| Take order / edit cart | Yes | Yes | Yes | No |
| Mark payment (manual) | Yes | Yes | Yes | No |
| Apply Senior/PWD discount | Yes | Yes | Yes (after ID check) | No |
| Approve refund | Yes | Yes | No | No |
| Record remake | Yes | Yes | Yes | No |
| Mark remake Done | Yes | No | No | Yes |
| Mark Preparing / Ready | Yes | No | No | Yes |
| Mark Claimed | Yes | Yes | Yes | No |
| Stock in / adjust / count / thresholds | Yes | Yes | No | No |
| Manage users / roles | Yes | No | No | No |

Specific adjustments:

- **Barista data minimization:** barista queue queries return only what the barista needs (first name, drink details, options, notes, remake tasks, status). They exclude prices, discounts, payment methods, reports, and audit data. Hiding fields only in the UI is not enough; server queries must omit them.
- **Privilege escalation:** role changes and activation are Owner-only and audited; prevent self-escalation and removing the last active Owner.
- **Function-level authorization:** every Next.js server action and route handler re-checks permission; middleware redirects are convenience only and not the only check.

## 6. Input, application, and API controls

- Validate all input on the server at the trust boundary: required fields, enum values, quantity bounds, string lengths, UUID formats, date ranges, and allowed state transitions. Use a schema validation approach chosen at implementation.
- **Order input validation (owner-confirmed 2026-12-27, ADR-009):** customer first name must be trimmed non-empty, max 100 characters, at least 2 letters, no digits, and only Unicode letters (including `ñ`), spaces, periods, hyphens, and apostrophes; optional Senior/PWD ID number must be blank or exactly 19 characters matching `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits separated by hyphens) for both Senior and PWD. Invalid input is rejected with a clear error, is never silently dropped or auto-stripped/reformatted, and is backed by PostgreSQL check constraints. ID validation errors and logs must not echo the entered ID number.
- Use Drizzle's parameterized query builders; do not interpolate user input into raw SQL. Any raw SQL must use bound parameters.
- Output: React escaping by default; never use raw HTML injection with user-controlled notes, first names, or ingredient names. Validate and cap lengths of names, notes, and reasons.
- CSRF: rely on framework server-action/route protections and SameSite cookies only after verifying current Next.js and Supabase SSR behavior; add explicit origin checks where needed.
- Errors: return safe user messages; do not expose stack traces, SQL errors, secrets, or environment values. Log server-side without tokens, passwords, cookies, or full personal records.
- Security headers: enable standard headers (HTTPS/HSTS via Vercel, frame-ancestors, nosniff, referrer policy, a CSP compatible with Next.js) at implementation; verify against current docs.
- Abuse/rate limits: login covered by Supabase Auth; consider lightweight limits on sensitive server actions if abuse is realistic; do not add paid services.

## 7. Threat scenarios and controls (STRIDE-style)

| # | Scenario / abuse case | Impact | Planned control | Residual risk / status |
|---|---|---|---|---|
| 1 | Barista or Cashier calls a report, refund-approval, or stock action directly | High | Central server permission helper; every action checked; allow/deny tests | Planned; verify with integration tests |
| 2 | Anonymous user opens app pages or calls server actions | High | Auth check in middleware + every action; no public data endpoints | Planned |
| 3 | Former staff keeps using an old session after deactivation | High | Active `users` check every request; deactivate + revoke Auth sessions | Planned |
| 4 | Owner account takeover | High | No public signup; unique accounts; min 8-character password; audit trail; dashboard MFA | MFA for app deferred (follow-up); no MFA in v1 |
| 5 | Fake/reused GCash screenshot or unpaid order marked paid | High | Human cashier check; unique account + audit of `marked_by`; reports for Owner; UI says "manually marked" | Accepted v1 limitation; no server verification |
| 6 | Cash refund abuse or discount without ID check | High | Manager/Owner-only refund approval; discount/cashier audit; per-item refund caps | Accepted human-process risk; monitor via audit |
| 7 | Double tap / retry creates duplicate order, refund, remake, or stock movement | High | Idempotency keys; unique order payment/discount; transactions + row locks | Planned |
| 8 | Concurrent refunds exceed ordered quantity or payable | High | Lock order/item rows in transaction; re-check cumulative quantities and total; DB checks | Planned |
| 9 | Duplicate payment marking / status skipping | High | `UNIQUE(order_id)`, conditional status update `WHERE placed`, transaction | Planned |
| 10 | Deactivated/cross-role record access or IDOR on order/refund ids | Medium | Server permission + state checks on every record action; barista query projection | Planned |
| 11 | SQL injection through notes, names, filters | High | Drizzle parameterized queries; no string-built SQL | Planned |
| 12 | Stored XSS via customer first name, note, ingredient name, reason | High | React escaping; no raw HTML; length limits; CSP | Planned |
| 13 | CSRF triggers payment/refund/stock action | High | Verified Next.js/Supabase cookie and action protections; SameSite; origin checks | Verify at implementation |
| 14 | Supabase Data API exposes `public` tables through anon/authenticated roles | Critical | RLS enabled with no permissive policies; revoke privileges from `anon`/`authenticated`; server-only DB connection; migration tests check grants | Planned; must verify right after first migration |
| 15 | Service-role key or database URL leaks | Critical | Server-only env vars (never `NEXT_PUBLIC_`); no secrets in Git/docs/logs; restrict who sees Vercel/Supabase dashboards | Planned |
| 16 | Backup stolen, lost, leaked, or never restorable | High | Encrypted SQL file in Owner's cloud drive with 2FA and restricted access; no public links; test restore before go-live; manual weekly/backup-before-migration | Storage decided; restore test required before go-live |
| 17 | Real ingredient/customer data leaks into repo, docs, prompts, or test fixtures | Medium | Fake demo data; `.gitignore` env files; review before commit; no cost column | Planned |
| 18 | Free-tier availability: Supabase pause, Vercel limits, no SLA | Medium | Manual unpause procedure; clear connection error; backups; no false uptime promises | Accepted v1 limitation |
| 19 | Senior/PWD ID number leaks through audit, reports, CSV, or logs | Medium | Optional `discounts.id_type`/`id_number` only; excluded from audit payloads, report queries, CSV exports, logs, and error messages; role-limited display (not Barista); exact-format validation + DB check constraint; no silent strip/drop | Implemented 2026-12-27 (Slice 4 storage/exclusion + ADR-009 validation/DB constraint) |
| 20 | Invalid first name or Senior/PWD ID number is accepted, stored, or silently dropped | Medium | Server validation + PostgreSQL check constraints; clear inline errors that do not echo ID numbers; invalid value blocks action and stays in the field for correction/clearing; blank ID still allows the discount | Implemented and tested 2026-12-27 (ADR-009) |

## 8. Payments, refunds, and inventory integrity

- **Manual payment only:** cashier marks paid after visual GCash check; no webhook or gateway. UI/report wording: "manually marked as paid"; never "verified".
- **Audit trail:** discount, payment marking, refund approval, remake record/complete, stock movements, menu/price changes, and role changes are written with actor, timestamp, and affected record in the same transaction.
- **Money integrity:** centavo integers; database checks on totals; payment amount equals payable; refunds constrained by quantity and payable; server-side calculations only.
- **Stock integrity:** no automatic deduction; manual movements only; movement and stock update in one transaction with row lock; **negative stock is blocked** (`current_quantity >= 0`, `quantity_after >= 0`).
- **No sensitive payment data:** no card data, GCash credentials, or payment API secrets in v1.
- **Connection loss:** no offline mode; show a clear connection error. The shop's operational fallback is manual paper order-taking; records may be entered into the system when the connection returns.

## 9. Secrets and environment handling

- Server-only: PostgreSQL connection URL, Supabase service-role/secret key. Never prefix these with `NEXT_PUBLIC_`.
- Public/browser-safe: Supabase URL and publishable/anon key for Auth only.
- Local development uses `.env.local` ignored by Git; Vercel environment variables set per Preview/Production; Preview never points to production database.
- Use a `.env.example` with names only, no values. Never paste real values in docs, chat, prompts, screenshots, or commits.
- Rotate keys immediately if a secret is ever exposed; check Git history before first push.

## 10. Backups, recovery, and operations

- Supabase Free has no automatic backups. Manual SQL export weekly, before migrations, and before major deployments.
- Store backups outside the repository: **encrypted SQL file in the Owner's cloud drive with 2FA and access restricted to the Owner**; do not share public links.
- Test restore into the development project before go-live and after backup-procedure changes; record date/result in `docs/PROGRESS.md`.
- Migrations: review generated SQL, apply to development first, back up production, then apply production explicitly. Do not auto-migrate on every Vercel build.
- Vercel/Supabase dashboards: enable MFA for the Owner's accounts; limit collaborators; never store dashboard credentials in the repo.

## 11. Security decisions and remaining items (owner or implementation)

| Item | Status / decision |
|---|---|
| Password policy | **Closed** — minimum 8 characters; no forced periodic rotation; no complexity rules |
| Session timeout / lifetime | **Closed** — 8-hour idle timeout; sign out at end of shift |
| Account creation/reset flow | **Closed** — Owner sets a temporary password; forced password change on first sign-in (`must_change_password`); no email dependence |
| MFA for Owner | **Deferred** — follow-up; not in v1 |
| Rate limiting for sensitive actions | Verify Supabase Auth limits at implementation; add app limits only if needed |
| CSP and security headers | Implement and verify with Next.js docs at build time |
| Backup storage location and access | **Closed** — encrypted SQL file in the Owner's cloud drive with 2FA and restricted access; document procedure without credentials |
| Senior/PWD ID record-keeping | **Closed 2026-12-25** — optional `id_type` (`senior`/`pwd`) + `id_number` on `discounts` only; discount applies with or without them; never in audit logs, reports, CSV, or logs; no ID image |
| Order input validation (ID number and first name) | **Closed 2026-12-27 (ADR-009)** — ID number blank or exact 19-character `RR-PPMM-BBB-NNNNNNN` format for both Senior and PWD; first name at least 2 letters, no digits, allowed Unicode letters/spaces/period/hyphen/apostrophe, max 100; invalid rejected clearly with server + DB check, no silent drop/auto-strip; implemented and tested 2026-12-27 |
| Security test execution | Slice 1–4 + ADR-009 validation hardening tests tracked in `docs/PROGRESS.md`; see `test-strategy.md` |

## 12. Learning note

**Authentication** answers "sino ka?" (login). **Authorization** answers "pwede ba ikaw gawin ito sa record na ito?" (role and state check). A valid login is not permission: every request must check both, like a guard checking your ID at the door and again before letting you enter the stockroom.
