# Roles and Permissions Specification

- **Status:** Draft — content owner-confirmed 2026-12-22; Gate 2 updates owner-confirmed 2026-12-23; Gate 4 decisions owner-approved 2026-12-24; optional Senior/PWD ID capture approved 2026-12-25; orders history permission confirmed 2026-12-28; document review pending
- **Version:** 0.6
- **Last updated:** 2026-12-28
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-010, BB-FR-012, BB-FR-019; BB-NFR-001, BB-NFR-010
- **Related ADRs:** ADR-001, ADR-007

## 1. Purpose

Define who can do what, enforce it on the server, and keep an audit trail of sensitive actions.

## 2. Scope

### In scope
- Four roles: Owner, Manager, Cashier, Barista.
- Login, sessions, and server-side authorization.
- Audit logging for discounts, refunds, stock adjustments, payment marking, and menu/price changes.

### Out of scope
- Customer accounts.
- Single sign-on or social login.
- Multi-branch role scoping.

## 3. Actors and permissions

| Action | Owner | Manager | Cashier | Barista |
|---|---|---|---|---|
| View reports | ✅ | ✅ | ❌ | ❌ |
| Manage menu/prices | ✅ | ✅ | ❌ | ❌ |
| Take order | ✅ | ✅ | ✅ | ❌ |
| Mark payment | ✅ | ✅ | ✅ | ❌ |
| Apply Senior/PWD discount | ✅ | ✅ | ✅ (after ID check) | ❌ |
| Approve refund | ✅ | ✅ | ❌ | ❌ |
| Record remake | ✅ | ✅ | ✅ | ❌ |
| Mark remake Done | ✅ | ❌ | ❌ | ✅ |
| Stock in / adjust / count | ✅ | ✅ | ❌ | ❌ |
| View order queue | ✅ | ✅ | ✅ | ✅ |
| View paid orders history (`/orders`, BB-FR-010) | ✅ | ✅ | ✅ | ❌ |
| Mark Preparing/Ready | ✅ | ❌ | ❌ | ✅ |
| Mark Claimed | ✅ | ✅ | ✅ | ❌ |
| Manage users | ✅ | ❌ | ❌ | ❌ |

## 4. Preconditions and trigger

- Preconditions: a staff account exists and is active.
- Trigger: the user signs in or performs an action.

## 5. Main workflow

1. User signs in with their account.
2. The server creates a session.
3. On every action, the server checks the role and permission.
4. Sensitive actions write an audit record.
5. User signs out; the session ends.

## 6. Alternate and failure workflows

- **Wrong credentials:** generic error; no account enumeration.
- **Denied action:** the server returns an authorization error; the UI shows a clear message.
- **Expired session:** redirect to sign-in; do not lose unsaved input silently.
- **Disabled account:** cannot sign in.
- **Duplicate submission:** the server treats it as one action.

## 7. Business rules

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-AUTH-001 | Four roles: Owner, Manager, Cashier, Barista | Owner | Approved |
| BR-AUTH-002 | Authorization is enforced on the server | Design | Approved |
| BR-AUTH-003 | Least privilege: each role gets only what it needs | Design | Approved |
| BR-AUTH-004 | Passwords are hashed; never stored in plain text | Design | Approved |
| BR-AUTH-005 | Only the Owner can manage users | Owner | Approved |
| BR-AUTH-006 | Only the Manager/Owner can approve refunds | Owner | Approved |
| BR-AUTH-007 | The cashier applies the Senior/PWD discount after an ID check | Owner | Approved |
| BR-AUTH-008 | Sensitive actions are audited | Design | Approved |
| BR-AUTH-009 | Only the Barista and Owner can mark Preparing/Ready | Owner | Approved 2026-12-23 |
| BR-AUTH-010 | Remake tasks are recorded by Cashier/Manager/Owner and marked Done by the Barista or Owner | Owner | Record confirmed 2026-12-24; Done approved 2026-12-23 |
| BR-AUTH-011 | Owner and Manager can manage the menu, prices, and availability | Owner | Confirmed 2026-12-24 |
| BR-AUTH-012 | Claimed is marked by Owner, Manager, or Cashier | Owner | Confirmed 2026-12-24 |
| BR-AUTH-013 | Passwords are at least 8 characters; no forced periodic rotation | Owner | Approved 2026-12-24 |
| BR-AUTH-014 | Sessions expire after 8 hours idle; staff sign out at the end of their shift | Owner | Approved 2026-12-24 |
| BR-AUTH-015 | Owner creates accounts with a temporary password; the staff member must set a new password on first sign-in | Owner | Approved 2026-12-24 |
| BR-AUTH-016 | Paid orders history (`/orders`) is visible to Owner, Manager, and Cashier only; Barista is denied | Owner | Confirmed 2026-12-28 |

## 8. Data requirements

- **User:** name, email, role, active, `must_change_password`, created_at/updated_at. The password hash lives only in Supabase Auth, not in the app `users` table.
- **Session:** managed by Supabase Auth via SSR cookies; no app session table.
- **AuditLog:** actor, action, entity, entity_id, before/after (where relevant), timestamp.
- **Validation:** unique email; required role; active flag; `must_change_password` cleared only after the staff member sets their own password.
- **Sensitive data:** password hashes (Supabase Auth only); no plain-text passwords; optional Senior/PWD ID type and number stored only on `discounts` (never in audit logs, reports, CSV, or logs; not visible to Barista); no ID image.

## 9. Security and privacy

- Passwords are hashed by Supabase Auth; the app never stores or logs them. Minimum 8 characters; no forced periodic rotation.
- Use secure session cookies; 8-hour idle timeout; sign out at end of shift.
- Enforce authorization on every request, not only in the UI.
- Do not expose stack traces or secrets to the client.
- Audit sensitive actions.
- No shared accounts; each staff member has their own login.

## 10. UI states and accessibility

- Sign-in error, loading, disabled account, session expired.
- Clear "not allowed" messages.
- Large tap targets on the phone.
- Sign-out accessible from every screen.

## 11. Integrations and dependencies

- All modules depend on this authorization layer.
- Audit records feed the reports/audit views.
- Staff authentication uses Supabase Auth; database access uses Drizzle ORM with server-side role checks and Data API lockdown (ADR-007). Password policy (min 8 chars, no forced rotation), session timeout (8-hour idle), and account creation/reset (Owner temporary password + forced first-login change) are decided; see `security.md`.

## 12. Acceptance criteria

| ID | Given | When | Then | Status |
|---|---|---|---|---|
| AC-AUTH-001 | A valid staff account | The user signs in | A session is created | Draft |
| AC-AUTH-002 | A barista account | It requests sales reports | The server denies the request | Draft |
| AC-AUTH-003 | A cashier account | It tries to approve a refund | The server denies the request | Draft |
| AC-AUTH-004 | A cashier account | It applies a Senior/PWD discount | The action is allowed and audited | Draft |
| AC-AUTH-005 | A manager account | It approves a refund | The action is allowed and audited | Draft |
| AC-AUTH-006 | A non-owner account | It tries to manage users | The server denies the request | Draft |
| AC-AUTH-007 | An expired session | An action is attempted | The user is asked to sign in again | Draft |
| AC-AUTH-008 | A sensitive action | It completes | An audit record is written | Draft |
| AC-AUTH-009 | A manager account | It tries to mark an order Preparing or Ready | The server denies the request | Draft |
| AC-AUTH-010 | An owner or barista account | It marks Preparing or Ready | The action is allowed | Draft |
| AC-AUTH-011 | A new staff account with a temporary password | The staff member signs in for the first time | A password change (minimum 8 characters) is required before any app screen or action | Draft |
| AC-AUTH-012 | A manager account | It edits a menu price | The action is allowed and audited | Draft |
| AC-AUTH-013 | A cashier, manager, or owner account | It marks a Ready order Claimed | The action is allowed | Draft |
| AC-AUTH-014 | An idle session over 8 hours | An action is attempted | The user is asked to sign in again | Draft |

## 13. Test scenarios

- Happy path: each role signs in and performs its allowed actions.
- Boundary: disabled account; expired session; last owner account.
- Invalid inputs: wrong password; unknown username; missing role.
- Permission: every denied action in the matrix.
- Failure: duplicate submission; connection lost during sign-in.

## 14. Open questions and assumptions

| Item | Type | Owner | Resolution/status |
|---|---|---|---|
| Manager can edit menu/prices | Question | Owner | Closed 2026-12-24 — Yes, Owner and Manager |
| Record-remake permission | Assumption | Owner | Closed 2026-12-24 — Cashier/Manager/Owner record; Barista/Owner mark Done |
| Who marks Claimed | Assumption | Owner | Closed 2026-12-24 — Owner/Manager/Cashier |
| Password policy | Question | Owner | Closed 2026-12-24 — minimum 8 characters; no forced periodic rotation |
| Session timeout | Question | Owner | Closed 2026-12-24 — 8-hour idle timeout; sign out at end of shift |
| Account creation flow | Question | Owner | Closed 2026-12-24 — Owner sets temporary password; forced password change on first sign-in |
| MFA for Owner | Question | Owner | Deferred to follow-up; not in v1 |
| Role-based landing | Question | Design | Role-appropriate home per `ux-flows.md` |

## 15. Review and approval

- Reviewed by: Pending
- Approval date: Pending
- Notes: Content was confirmed by the owner in conversation on 2026-12-22; written document review is pending.
