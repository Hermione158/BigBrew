import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { writeAudit } from '@/db/audit';
import { createDb } from '@/db/client';
import { auditLogs, users } from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { createAdminClient } from '@/lib/supabase/admin';

const hasEnv = Boolean(
  process.env.DATABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    process.env.SUPABASE_SECRET_KEY,
);

describe.skipIf(!hasEnv)('development Supabase security and data access', () => {
  const runId = randomUUID().slice(0, 8);
  const { client, db } = createDb(process.env.DATABASE_URL!);
  const admin = createAdminClient();
  const createdAuthIds: string[] = [];

  afterAll(async () => {
    // Clean up only records created by this run.
    if (createdAuthIds.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.actorId, createdAuthIds));
      await db.delete(users).where(inArray(users.id, createdAuthIds));
      for (const id of createdAuthIds) await admin.auth.admin.deleteUser(id);
    }
    await client.end();
  });

  async function createTestAuthUser(prefix: string) {
    const email = `${prefix}-${runId}@example.invalid`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: `Temp-${runId}-pass`,
      email_confirm: true,
    });
    expect(error).toBeNull();
    expect(data.user).not.toBeNull();
    createdAuthIds.push(data.user!.id);
    return data.user!.id;
  }

  it('enables RLS and revokes anon/authenticated table privileges', async () => {
    const appTables = [
      'users',
      'audit_logs',
      'categories',
      'products',
      'price_rules',
      'add_ons',
      'included_add_ons',
      'orders',
      'order_items',
      'item_add_ons',
      'payments',
      'discounts',
      'refunds',
      'refund_lines',
      'remakes',
    ];
    const rls = await db.execute(sql`
      select relname, relrowsecurity from pg_class
      where relname in ('users', 'audit_logs', 'categories', 'products', 'price_rules', 'add_ons', 'included_add_ons', 'orders', 'order_items', 'item_add_ons', 'payments', 'discounts', 'refunds', 'refund_lines', 'remakes')
        and relnamespace = 'public'::regnamespace
    `);
    const rows = rls as unknown as Array<{ relname: string; relrowsecurity: boolean }>;
    expect(rows).toHaveLength(appTables.length);
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);

    const grants = await db.execute(sql`
      select count(*)::int as count from information_schema.role_table_grants
      where table_schema = 'public'
        and table_name in ('users', 'audit_logs', 'categories', 'products', 'price_rules', 'add_ons', 'included_add_ons', 'orders', 'order_items', 'item_add_ons', 'payments', 'discounts', 'refunds', 'refund_lines', 'remakes')
        and grantee in ('anon', 'authenticated')
    `);
    const grantRows = grants as unknown as Array<{ count: number }>;
    expect(grantRows[0]?.count).toBe(0);
  });

  it('blocks the Supabase Data API with the publishable key', async () => {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '');
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
    const appTables = [
      'users',
      'audit_logs',
      'categories',
      'products',
      'price_rules',
      'add_ons',
      'included_add_ons',
      'orders',
      'order_items',
      'item_add_ons',
      'payments',
      'discounts',
      'refunds',
      'refund_lines',
      'remakes',
    ];
    for (const table of appTables) {
      const res = await fetch(`${base}/rest/v1/${table}?select=id`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      expect(res.ok).toBe(false);
      const body = await res.text();
      expect(body).not.toMatch(new RegExp(`"${table}"`));
    }
  });

  it('writes user and audit rows in one transaction and rolls back completely', async () => {
    const id = await createTestAuthUser('tx');
    const email = `tx-${runId}@example.invalid`;

    await expect(
      db.transaction(async (tx) => {
        await tx.insert(users).values({
          id,
          name: 'Rollback User',
          email,
          role: 'cashier',
          mustChangePassword: true,
        });
        await writeAudit(tx, {
          actorId: id,
          action: 'test.created',
          entityType: 'users',
          entityId: id,
          afterData: { role: 'cashier' },
        });
        throw new Error('forced failure');
      }),
    ).rejects.toThrow('forced failure');

    expect(await db.select().from(users).where(eq(users.id, id))).toHaveLength(0);
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).toHaveLength(0);

    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id,
        name: 'Committed User',
        email,
        role: 'cashier',
        mustChangePassword: true,
      });
      await writeAudit(tx, {
        actorId: id,
        action: 'test.created',
        entityType: 'users',
        entityId: id,
        afterData: { role: 'cashier' },
      });
    });
    expect(await db.select().from(users).where(eq(users.id, id))).toHaveLength(1);
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).toHaveLength(1);
  });

  it('enforces the unique email constraint and RESTRICT on audit actor delete', async () => {
    const id1 = await createTestAuthUser('uniq1');
    const id2 = await createTestAuthUser('uniq2');
    const email = `uniq-${runId}@example.invalid`;

    await db.insert(users).values({ id: id1, name: 'First', email, role: 'cashier' });
    await expect(
      db.insert(users).values({ id: id2, name: 'Second', email, role: 'barista' }),
    ).rejects.toThrow();

    await writeAudit(db, {
      actorId: id1,
      action: 'test.actor',
      entityType: 'users',
      entityId: id1,
    });
    await expect(db.delete(users).where(eq(users.id, id1))).rejects.toThrow();
  });
});
