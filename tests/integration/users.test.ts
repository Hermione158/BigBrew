import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { and, eq, inArray, ne, or } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStaff, resetStaffPassword, setStaffActive, updateStaff } from '@/app/(app)/users/actions';
import { createDb } from '@/db/client';
import { auditLogs, users } from '@/db/schema';
import { getActor } from '@/lib/auth/current-user';
import { createAdminClient } from '@/lib/supabase/admin';

const mockAuth = vi.hoisted(() => ({ user: null as { id: string } | null }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () =>
        mockAuth.user
          ? { data: { user: mockAuth.user }, error: null }
          : { data: { user: null }, error: new Error('AuthSessionMissingError') },
    },
  }),
}));

const hasEnv = Boolean(
  process.env.DATABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    process.env.SUPABASE_SECRET_KEY,
);

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

function supabaseSignIn(email: string, password: string) {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return client.auth.signInWithPassword({ email, password });
}

describe.skipIf(!hasEnv)('staff account actions on the development Supabase project', () => {
  let client: ReturnType<typeof createDb>['client'];
  let db: ReturnType<typeof createDb>['db'];
  let admin: ReturnType<typeof createAdminClient>;
  const authIds: string[] = [];
  const runId = randomUUID().slice(0, 8);
  let ownerId = '';
  let ownerEmail = '';
  let ownerPassword = '';
  let staffEmail = '';
  let staffId = '';
  let staffTemp = '';
  let staffPassword = '';

  async function createAuthUser(email: string, password: string) {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(error).toBeNull();
    authIds.push(data.user!.id);
    return data.user!.id;
  }

  async function auditRow(entityId: string, action: string) {
    const [row] = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, entityId), eq(auditLogs.action, action)))
      .limit(1);
    return row;
  }

  beforeAll(async () => {
    ({ client, db } = createDb(process.env.DATABASE_URL!));
    admin = createAdminClient();
    ownerEmail = `owner-${runId}@example.invalid`;
    ownerPassword = `Owner-${runId}-pass`;
    ownerId = await createAuthUser(ownerEmail, ownerPassword);
    await db.insert(users).values({
      id: ownerId,
      name: 'Integration Owner',
      email: ownerEmail,
      role: 'owner',
      isActive: true,
      mustChangePassword: false,
    });
    mockAuth.user = { id: ownerId };
  });

  afterAll(async () => {
    if (!db) return;
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.email, ownerEmail), inArray(users.email, [staffEmail, `orphan-${runId}@example.invalid`])));
    const ids = [...new Set([ownerId, ...rows.map((r) => r.id), ...authIds])].filter(Boolean);
    if (ids.length > 0) {
      await db
        .delete(auditLogs)
        .where(or(inArray(auditLogs.actorId, ids), inArray(auditLogs.entityId, ids)));
      await db.delete(users).where(inArray(users.id, ids));
    }
    for (const id of ids) {
      await admin.auth.admin.deleteUser(id).catch(() => undefined);
    }
    await client.end({ timeout: 2 });
  });

  it('creates a staff account through the Owner-only action and audits without secrets', async () => {
    staffEmail = `cashier-${runId}@example.invalid`;
    staffTemp = `Temp-${runId}-cash`;

    const state = await createStaff(
      {},
      form({ name: 'Test Cashier', email: staffEmail, role: 'cashier', temporaryPassword: staffTemp }),
    );
    expect(state.error).toBeUndefined();
    expect(state.success).toContain('Staff account created');

    const [row] = await db.select().from(users).where(eq(users.email, staffEmail));
    expect(row).toBeDefined();
    staffId = row.id;
    authIds.push(staffId);
    expect(row.name).toBe('Test Cashier');
    expect(row.role).toBe('cashier');
    expect(row.isActive).toBe(true);
    expect(row.mustChangePassword).toBe(true);

    const audit = await auditRow(staffId, 'user.created');
    expect(audit?.actorId).toBe(ownerId);
    expect(audit?.beforeData).toBeNull();
    expect(audit?.afterData).toMatchObject({ email: staffEmail, role: 'cashier', must_change_password: true });
    expect(JSON.stringify(audit?.afterData)).not.toContain(staffTemp);

    const signIn = await supabaseSignIn(staffEmail, staffTemp);
    expect(signIn.error).toBeNull();
    expect(signIn.data.session).not.toBeNull();
  });

  it('rejects a duplicate email without creating another row', async () => {
    const state = await createStaff(
      {},
      form({ name: 'Duplicate', email: staffEmail, role: 'barista', temporaryPassword: 'Duplicate-12345' }),
    );
    expect(state.error).toBe('An account with that email already exists.');
    const rows = await db.select().from(users).where(eq(users.email, staffEmail));
    expect(rows).toHaveLength(1);
  });

  it('blocks a non-Owner on direct action calls and checks must_change_password first', async () => {
    mockAuth.user = { id: staffId };
    await expect(
      createStaff({}, form({ name: 'Blocked', email: `x-${runId}@example.invalid`, role: 'cashier', temporaryPassword: 'Blocked-12345' })),
    ).rejects.toMatchObject({ digest: expect.stringContaining('/set-password') });

    await db.update(users).set({ mustChangePassword: false }).where(eq(users.id, staffId));
    await expect(
      updateStaff({}, form({ userId: staffId, name: 'Blocked', role: 'owner' })),
    ).rejects.toMatchObject({ digest: expect.stringContaining('/home?denied=1') });

    const [row] = await db.select().from(users).where(eq(users.id, staffId));
    expect(row.role).toBe('cashier');

    mockAuth.user = { id: ownerId };
  });

  it('updates name and role and writes before/after audit data', async () => {
    const state = await updateStaff({}, form({ userId: staffId, name: 'Updated Barista', role: 'barista' }));
    expect(state.success).toBe('Staff account updated.');
    const [row] = await db.select().from(users).where(eq(users.id, staffId));
    expect(row.name).toBe('Updated Barista');
    expect(row.role).toBe('barista');

    const audit = await auditRow(staffId, 'user.role_changed');
    expect(audit?.actorId).toBe(ownerId);
    expect(audit?.beforeData).toEqual({ name: 'Test Cashier', role: 'cashier' });
    expect(audit?.afterData).toEqual({ name: 'Updated Barista', role: 'barista' });
  });

  it('resets the temporary password, requires a change, and audits without secrets', async () => {
    staffPassword = `Reset-${runId}-pass`;
    const state = await resetStaffPassword({}, form({ userId: staffId, temporaryPassword: staffPassword }));
    expect(state.success).toContain('Temporary password set');

    const [row] = await db.select().from(users).where(eq(users.id, staffId));
    expect(row.mustChangePassword).toBe(true);

    const audit = await auditRow(staffId, 'user.password_reset');
    expect(audit?.actorId).toBe(ownerId);
    expect(audit?.beforeData).toEqual({ must_change_password: false });
    expect(audit?.afterData).toEqual({ must_change_password: true });
    expect(JSON.stringify([audit?.beforeData, audit?.afterData])).not.toContain(staffPassword);

    expect((await supabaseSignIn(staffEmail, staffTemp)).error).not.toBeNull();
    expect((await supabaseSignIn(staffEmail, staffPassword)).error).toBeNull();
  });

  it('deactivates and reactivates an account, auditing both and denying an inactive profile', async () => {
    let state = await setStaffActive({}, form({ userId: staffId, active: 'false' }));
    expect(state.success).toBe('Account deactivated.');
    let [row] = await db.select().from(users).where(eq(users.id, staffId));
    expect(row.isActive).toBe(false);
    expect((await auditRow(staffId, 'user.deactivated'))?.afterData).toEqual({ is_active: false });
    expect((await supabaseSignIn(staffEmail, staffPassword)).error).not.toBeNull();

    mockAuth.user = { id: staffId };
    expect(await getActor()).toBeNull();

    mockAuth.user = { id: ownerId };
    state = await setStaffActive({}, form({ userId: staffId, active: 'true' }));
    expect(state.success).toBe('Account reactivated.');
    [row] = await db.select().from(users).where(eq(users.id, staffId));
    expect(row.isActive).toBe(true);
    expect((await auditRow(staffId, 'user.reactivated'))?.afterData).toEqual({ is_active: true });
    expect((await supabaseSignIn(staffEmail, staffPassword)).error).toBeNull();

    mockAuth.user = { id: staffId };
    expect((await getActor())?.id).toBe(staffId);

    // A valid Auth user with no users row has no access.
    const orphanId = await createAuthUser(`orphan-${runId}@example.invalid`, 'Orphan-12345');
    mockAuth.user = { id: orphanId };
    expect(await getActor()).toBeNull();

    mockAuth.user = null;
    expect(await getActor()).toBeNull();
    mockAuth.user = { id: ownerId };
  });

  it('protects the last active Owner from demotion and deactivation', async (ctx) => {
    const otherOwners = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'owner'), eq(users.isActive, true), ne(users.id, ownerId)));
    if (otherOwners.length > 0) {
      ctx.skip('Other active Owners exist in the dev database, so this account is not the last active Owner.');
      return;
    }

    const demote = await updateStaff({}, form({ userId: ownerId, name: 'Integration Owner', role: 'manager' }));
    expect(demote.error).toBe('The last active Owner cannot be demoted.');

    const deactivate = await setStaffActive({}, form({ userId: ownerId, active: 'false' }));
    expect(deactivate.error).toBe('The last active Owner cannot be deactivated.');

    const [row] = await db.select().from(users).where(eq(users.id, ownerId));
    expect(row.role).toBe('owner');
    expect(row.isActive).toBe(true);
    expect(await auditRow(ownerId, 'user.deactivated')).toBeUndefined();
    // The Auth ban is undone when the database guard refuses the change.
    expect((await supabaseSignIn(ownerEmail, ownerPassword)).error).toBeNull();
  });
});
