# ADR-007: Supabase Auth and Drizzle ORM for staff authentication and database access

- **Status:** Accepted
- **Date:** 2026-12-24
- **Decision owner:** Project owner
- **Related requirements/specifications:** BB-DEC-019; BB-NFR-001, BB-NFR-003, BB-NFR-009; BB-FR-012, BB-FR-019; ADR-006; `docs/specifications/roles-permissions.md`; `docs/specifications/security.md`; `docs/specifications/data-model.md`
- **Supersedes / superseded by:** N/A

## 1. Context

Gate 4 must choose how staff sign in and how the Next.js application reads and writes PostgreSQL before any schema or code is written. ADR-006 fixed the stack as a Next.js + TypeScript modular monolith on Supabase Free PostgreSQL and Vercel Hobby, with server-side role checks and no paid services.

Constraints:

- Staff-only accounts; no public signup or customer accounts.
- Four roles: Owner, Manager, Cashier, Barista.
- Password hashing and session management must not be hand-built without a strong reason.
- Payment marking, refunds, and stock movements need multi-table transactions and database constraints.
- The owner is learning TypeScript, and the system should stay simple for one small shop on free tiers.

## 2. Decision drivers

- Use a maintained authentication provider for password hashing, login, and session cookies.
- Keep authorization (role and permission checks) in server-side application code.
- Use real PostgreSQL transactions for money, refund, payment, and stock rules.
- Keep all database and admin credentials server-side only.
- Prefer TypeScript end to end for learning and maintainability.
- Avoid custom credential storage and avoid a second source of truth for roles.

## 3. Options considered

### Option A — Supabase Auth + Drizzle ORM (selected)

- **Benefits:** Supabase Auth handles sign-in, password hashing, email/password credentials, and cookie-based sessions through the Next.js SSR pattern. Drizzle ORM provides TypeScript schema definitions, SQL-like queries, `drizzle-kit` migrations, and `db.transaction()` for payment/refund/stock operations. Roles live in the application's `User` table and are checked on the server.
- **Drawbacks:** The application server is the main authorization guard; direct PostgreSQL access bypasses Supabase Row Level Security unless a separate database role is configured, so server-side checks must be complete and tested. Supabase transaction pooling requires preparing statements to be disabled in the driver.
- **Risks:** Missing a server-side authorization check on a new route or action. Mitigated by a shared authorization helper, code review, and denied-access tests.

### Option B — Supabase Auth + `supabase-js` + Row Level Security

- **Benefits:** Less custom database plumbing; Row Level Security can enforce policies inside PostgreSQL.
- **Drawbacks:** Multi-table business operations (marking paid, refunding, adjusting stock) need PostgreSQL functions or careful client orchestration; rules would live in both application code and RLS policies.
- **Risks:** Duplicated authorization logic and harder-to-test transaction boundaries.

### Option C — Custom app-managed authentication + Drizzle ORM

- **Benefits:** Maximum learning about sessions and password hashing; full control.
- **Drawbacks:** The project would own password hashing, session issuance, cookie flags, reset flows, and account enumeration defenses.
- **Risks:** High security risk for a POS with real business data; not justified when a maintained provider is available.

## 4. Decision

Adopt **Option A**:

- **Authentication:** Supabase Auth with the `@supabase/ssr` cookie-based pattern for Next.js. Each staff member has their own account; public signup is disabled.
- **Identity verification:** Server code verifies the Supabase Auth user before trusting a request, then loads the matching application `User` row (`role`, `is_active`) from PostgreSQL. Client-supplied roles are never trusted.
- **Authorization:** Server-side permission checks on every protected page, server action, and route handler. A shared authorization helper maps the signed-in user's role to the allowed action. Row Level Security is **not** the primary authorization mechanism in v1; if direct database access is used, server-side checks and tests are mandatory.
- **Supabase Data API lockdown:** the app does not use Supabase's auto-generated Data API for business data. All application tables in `public` must have RLS enabled with no permissive policies and privileges revoked from `anon` and `authenticated`; only the server-side database connection can access them. Verify these grants in migration tests.
- **User management:** Only the Owner can create, edit, deactivate, or change the role of staff accounts. Account creation uses a server-only Supabase admin/secret key.
- **Database access:** Drizzle ORM with the PostgreSQL `postgres` driver (`drizzle-orm/postgres-js`) for application queries, plus `drizzle-kit` for migrations. When using Supabase's transaction pooler, the driver sets `prepare: false` as required by the pooling mode.
- **Transactions:** Multi-step writes that must be atomic — order confirmation, payment marking, discount application, refund recording, remake status changes, and stock movements — run inside `db.transaction()`. Row locks and database constraints enforce the invariants described in `docs/specifications/data-model.md`.
- **Migrations:** Generate reviewed SQL migrations with `drizzle-kit generate`; apply them with an explicit command against the intended database. Do not run migrations automatically on every Vercel build. Back up production before migrations.
- **Secrets:** Supabase URL and publishable/anon key may be used for auth; the service-role/secret key and PostgreSQL connection string are server-only environment variables. Never commit values or expose them with a `NEXT_PUBLIC_` prefix.
- **Supabase projects:** Keep development and production projects separate where practical on the free plan; never point Preview deployments at production.

Implementation must verify the current Supabase SSR and Drizzle setup against their official documentation before coding.

## 5. Consequences

- Positive consequences: maintained login and session security; one language for schema, queries, and business rules; straightforward transactions for money and stock; roles remain a single source of truth in the application database.
- Negative consequences / trade-offs: the project must be disciplined about server-side authorization; direct SQL access means RLS cannot be the safety net by default; Supabase connection pooling has driver settings to follow.
- Follow-up work:
  - Define the data model, security controls, UX flows, and test strategy in Gate 4 documents.
  - Initialize the project repository and set up separate Supabase development and production projects before implementation.
  - Document and test the manual backup/restore procedure before go-live.
  - Revisit RLS or a least-privilege database role in a future ADR if the access model grows.

## 6. Security, privacy, and data impact

- Supabase Auth stores password hashes; the application `User` table stores no passwords.
- The service-role/secret key and database connection string stay in Vercel/server environment variables and must never be sent to the browser, logged, or committed.
- Every mutation is checked on the server against the active `User` role. Deactivated users cannot perform actions even if they still hold a valid auth session.
- Audit records are written in the same transaction as sensitive actions (discounts, refunds, stock adjustments, payment marking, menu/price changes, role changes).
- Manual backups contain sales data and customer first names; store them encrypted or access-controlled outside the repository.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-24
