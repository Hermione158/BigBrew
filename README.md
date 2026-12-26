# BigBrew POS and Inventory

Web-based POS and inventory app for BigBrew (staff-only, one branch). Built with Next.js (App Router), TypeScript, Tailwind CSS, Drizzle ORM, and Supabase (Auth + PostgreSQL).

Project docs live in [`docs/`](docs/): start with [`docs/PLAN.md`](docs/PLAN.md), the implementation slices in [`docs/implementation-plan.md`](docs/implementation-plan.md), and the latest handoff in [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Local setup

Requirements: Node.js 24+ (developed on Node 26), npm, and a Supabase development project.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values from the Supabase project settings (never commit `.env.local`):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (server-only)
   - `DATABASE_URL` (Supabase transaction pooler URL, port 6543, with `?sslmode=require`)
3. Apply migrations: `npm run db:migrate`
4. Create the first Owner (works only when no active Owner exists). Set the three values in your shell; use a temporary password of at least 8 characters and share it with the Owner in person. They must change it on first sign-in.

   PowerShell:

   ```powershell
   $env:OWNER_NAME = "Owner Name"
   $env:OWNER_EMAIL = "owner@example.com"
   $env:OWNER_TEMP_PASSWORD = "choose-a-temp-password"
   npm run seed:owner
   ```

4. Seed the confirmed menu: `npm run seed:menu` (safe to rerun; existing rows are not overwritten).
5. Start the app: `npm run dev` and open http://localhost:3000

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the local development server |
| `npm run build` / `npm start` | Production build / start the production server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | Unit + integration tests (Vitest); integration tests use the dev Supabase project and clean up after themselves |
| `npm run test:e2e` | Browser tests (Playwright); needs a running app and a freshly seeded Owner |
| `npm run db:generate` | Generate a Drizzle migration from schema changes |
| `npm run db:migrate` | Apply pending migrations |
| `npm run seed:owner` | One-time first Owner seed |
| `npm run seed:menu` | Seed the confirmed menu catalog (fills only missing rows; safe to rerun) |

For `npm run test:e2e`, set `OWNER_EMAIL` and `OWNER_TEMP_PASSWORD` in the shell to the freshly seeded Owner's sign-in details. The suite restores that Owner's temporary password and removes the staff account it creates, so it can be run again. Use the dev project only; never real staff or customer data.

## Notes

- The app reads and writes PostgreSQL only from the server through Drizzle (`DATABASE_URL`). Supabase Data API access to app tables is blocked with RLS enabled and `anon`/`authenticated` privileges revoked.
- Never put `SUPABASE_SECRET_KEY` or `DATABASE_URL` in any `NEXT_PUBLIC_*` variable or client component.
- No public signup UI. Staff accounts are created by the Owner.
