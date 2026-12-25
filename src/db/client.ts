import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

// Server-only: DATABASE_URL is the Supabase transaction pooler (port 6543), so prepared statements are off.
// One connection per serverless instance; the pooler handles scaling.
export function createDb(databaseUrl: string) {
  // postgres.js 4.x pipelines queries by default, but the Supabase transaction pooler hangs on
  // pipelined queries. One in-flight query per connection plus short timeouts keeps requests moving.
  const client = postgres(databaseUrl, {
    max: 1,
    max_pipeline: 1,
    prepare: false,
    ssl: 'require',
    connect_timeout: 10,
    idle_timeout: 20,
  });
  return { client, db: drizzle(client, { schema }) };
}

const globalForDb = globalThis as unknown as { bigbrewDb?: ReturnType<typeof createDb> };

export function getDb() {
  if (!globalForDb.bigbrewDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not configured');
    globalForDb.bigbrewDb = createDb(url);
  }
  return globalForDb.bigbrewDb.db;
}
