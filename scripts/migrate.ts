import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from '../src/db/client';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is missing. Run with: tsx --env-file=.env.local scripts/migrate.ts');
    process.exit(1);
  }
  const { client, db } = createDb(url);
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    console.log('Migrations applied.');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error instanceof Error ? error.message : 'unknown error');
  process.exit(1);
});
