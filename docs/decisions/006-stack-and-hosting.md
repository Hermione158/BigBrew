# ADR-006: Next.js modular monolith on Supabase Free and Vercel Hobby

- **Status:** Accepted
- **Date:** 2026-12-23
- **Decision owner:** Project owner
- **Related requirements/specifications:** BB-DEC-018; BB-NFR-004, BB-NFR-006; `docs/PLAN.md`; `docs/specifications/roles-permissions.md`
- **Supersedes / superseded by:** N/A

## 1. Context

BigBrew needs a single-branch, staff-only, mobile-first web app for POS, payments, queue handling, inventory, and reports. The owner is learning software development and wants to learn **JavaScript/TypeScript**. There is **no budget for hosting yet**: the project must start on free tiers and use a free domain. Gate 3 requires an explicit stack, hosting, database, and backup decision before any application code or schema is written.

The project folder is currently not its own Git repository; the current Git root is `C:\Users\micha`. A proper project repository is needed before deploying through GitHub and Vercel.

## 2. Decision drivers

- Learning value for the owner: JavaScript/TypeScript and a modern full-stack web framework.
- Free-tier hosting and database only; no paid services at this stage.
- Mobile-first UI with simple deployment from a repository.
- Server-side business rules for money, discounts, refunds, inventory, and authorization.
- Low operational complexity for a small single-branch shop.
- Honest awareness of free-tier limits, no guaranteed SLA, and no automatic backups.

## 3. Options considered

### Option A — Next.js + TypeScript + Supabase Free + Vercel Hobby (selected)

- Benefits: one codebase for mobile UI and server-side logic; TypeScript supports the owner's learning goal; Vercel provides simple Git-based deploy and HTTPS; Supabase provides managed PostgreSQL and optional auth; free `*.vercel.app` subdomain.
- Drawbacks: Next.js has concepts to learn (server/client components, server actions or route handlers); free tiers have limits; Supabase Free has no automatic backups.
- Risks: Supabase Free projects pause after one week of inactivity and need manual unpausing; Vercel Hobby can pause or restrict usage if free limits are exceeded; manual backup discipline is required.

**Database alternatives considered for Option A (official pricing checked 2026-12-23):**

| Alternative | Free-tier facts | Why not selected |
|---|---|---|
| Neon Free | 1 GB storage; 100 CU-hours per project per month; scales to zero after 5 minutes; does not pause for inactivity | The monthly compute-hour cap can suspend the production project until the next billing period, which is risky for a shop POS used daily |
| Supabase Free (selected) | 500 MB database; 2 active projects; 5 GB egress; paused after 1 week of inactivity; no automatic backups | Selected because it has no monthly compute-hour cap and fits daily shop use; the inactivity pause is manageable with a manual unpause |
| Render Free Postgres | Free database expires 30 days after creation; no backups | Not suitable for real shop data |

### Option B — Laravel + PHP + cheap shared hosting

- Benefits: built-in authentication, validation, migrations, transactions, and server-rendered Blade pages; mature conventions for CRUD and business apps.
- Drawbacks: does not match the owner's JavaScript/TypeScript learning goal; no reliable free production hosting; shared-hosting constraints must be checked per provider.
- Risks: monthly cost starts immediately for usable production hosting.

### Option C — Django + Python + Render/Railway

- Benefits: batteries-included admin, authentication, ORM, and migrations; strong for data-heavy capstone projects if Python is the learning goal.
- Drawbacks: does not match the JavaScript/TypeScript learning goal.
- Risks: Render Free web services spin down after 15 minutes of inactivity (about one minute to wake up), and free PostgreSQL expires after 30 days; paid hosting is needed for production.

### Architecture alternative rejected: microservices

Splitting auth, ordering, payments, inventory, and reports into separate services would add deployment, networking, and consistency complexity without a demonstrated need for one small shop. A single modular monolith is simpler to build, test, secure, and explain.

## 4. Decision

Adopt **Option A** as a **modular monolith**:

- **Framework:** Next.js with TypeScript.
- **UI styling:** Tailwind CSS for a mobile-first interface.
- **Architecture:** one application organized into clear modules — auth/users, menu/catalog, ordering/pricing, payments/discounts/refunds, fulfillment/barista queue, inventory, reports, and audit.
- **Database:** Supabase Free PostgreSQL. Use free-tier limits only; production and development projects stay separate where practical.
- **Hosting:** Vercel Hobby with a free `*.vercel.app` domain and HTTPS. A custom domain is deferred until there is budget.
- **Business rules:** kept in server-side application code and database constraints/transactions; the UI does not own pricing, discount, refund, inventory, or role decisions.
- **Auth approach:** staff-only accounts with server-side role checks. The exact auth implementation (Supabase Auth or an app-managed session approach) and database access library are decided in Gate 4 before implementation. Supabase Auth is available on the free plan, but no auth choice is finalized by this ADR.
- **Backups:** because Supabase Free has no automatic backups, the project uses manual SQL exports/backups:
  - weekly during active use;
  - before every migration or major deployment;
  - stored outside the repository (for example, the owner's Google Drive or local PC), never committed to Git.
- **Git setup:** `BigBrew_Project` must become its own Git repository before implementation/deployment. Personal folders under `C:\Users\micha` must not be committed.
- **Scope of free tier:** no paid upgrades at this stage. If limits become a problem or the shop needs stronger recovery guarantees, revisit hosting and upgrade options in a new ADR.

## 5. Consequences

- Positive consequences: free start; one language and codebase; simple deployment; mobile-first UI; good learning value; server-side business logic fits the project's money and permission rules.
- Negative consequences / trade-offs: free tiers have no SLA; Supabase may pause after a week without activity; Vercel Hobby usage is capped; no automatic backups; Next.js concepts take time to learn.
- Follow-up work:
  - Decide the auth and database-access approach in Gate 4.
  - Set up separate Supabase production and development projects.
  - Document and test the manual backup and restore procedure before go-live.
  - Initialize the project repository before implementation and deployment.
  - Revisit paid hosting/backup options if the free tier becomes insufficient.

## 6. Security, privacy, and data impact

- Secrets (Supabase keys, database passwords, auth secrets) must stay in environment variables and must not be committed to the repository or pasted into documentation.
- Server-side authorization is required for every action; role checks must not rely on hidden UI controls.
- Manual backups contain business sales data and customer first names; store them securely outside the repository and restrict access.
- No confidential ingredient data, costs, real customer records, or payment secrets in the repository or documentation.
- Free-tier hosting has no guaranteed uptime or automatic backup; the owner must know this limitation and follow the manual backup procedure.
- Supabase Free pauses after one week without activity; an inactive production project must be manually unpaused from the dashboard. Data is retained, but the app is unavailable until unpaused.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-23
