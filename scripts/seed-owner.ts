import { loadEnvFile } from 'node:process';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { writeAudit } from '../src/db/audit';
import { getDb } from '../src/db/client';
import { users } from '../src/db/schema';
import { createAdminClient } from '../src/lib/supabase/admin';
import { passwordSchema } from '../src/lib/validation';

try {
  loadEnvFile('.env.local');
} catch {
  // Fall back to shell environment variables.
}

const envSchema = z.object({
  OWNER_NAME: z.string().trim().min(1).max(100),
  OWNER_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  OWNER_TEMP_PASSWORD: passwordSchema,
});

async function main() {
  const env = envSchema.safeParse({
    OWNER_NAME: process.env.OWNER_NAME,
    OWNER_EMAIL: process.env.OWNER_EMAIL,
    OWNER_TEMP_PASSWORD: process.env.OWNER_TEMP_PASSWORD,
  });

  if (!env.success) {
    console.error(
      'Missing or invalid OWNER_NAME, OWNER_EMAIL, or OWNER_TEMP_PASSWORD (min 8 characters). ' +
        'Set them in your shell or .env.local; never commit them.',
    );
    process.exit(1);
  }

  const db = getDb();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'owner'), eq(users.isActive, true)))
    .limit(1);

  if (existing.length > 0) {
    console.error('An active Owner already exists. Seed refused.');
    process.exit(1);
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: env.data.OWNER_EMAIL,
    password: env.data.OWNER_TEMP_PASSWORD,
    email_confirm: true,
  });

  if (error || !data.user) {
    console.error(`Could not create the Owner Auth user: ${error?.code ?? 'unknown error'}`);
    process.exit(1);
  }

  const ownerId = data.user.id;
  try {
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: ownerId,
        name: env.data.OWNER_NAME,
        email: env.data.OWNER_EMAIL,
        role: 'owner',
        isActive: true,
        mustChangePassword: true,
      });
      await writeAudit(tx, {
        actorId: ownerId,
        action: 'user.created',
        entityType: 'users',
        entityId: ownerId,
        beforeData: null,
        afterData: {
          name: env.data.OWNER_NAME,
          email: env.data.OWNER_EMAIL,
          role: 'owner',
          is_active: true,
          must_change_password: true,
        },
      });
    });
  } catch {
    await admin.auth.admin.deleteUser(ownerId).catch(() => undefined);
    console.error('Could not save the Owner profile. No changes were saved.');
    process.exit(1);
  }

  // Non-secret summary only; never print the temporary password.
  console.log(`Owner created: id=${ownerId} email=${env.data.OWNER_EMAIL} role=owner must_change_password=true`);
  process.exit(0);
}

main().catch((error) => {
  console.error('Seed failed:', error instanceof Error ? error.message : 'unknown error');
  process.exit(1);
});
