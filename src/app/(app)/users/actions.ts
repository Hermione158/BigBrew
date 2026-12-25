'use server';

import { and, asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { writeAudit } from '@/db/audit';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { requirePermission } from '@/lib/auth/current-user';
import { createAdminClient } from '@/lib/supabase/admin';
import { createStaffSchema, firstIssue, resetPasswordSchema, updateStaffSchema } from '@/lib/validation';
import { z } from 'zod';

export type UserActionState = { error?: string; success?: string };
const INACTIVE_BAN = '876000h';

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

// Locks every active Owner row (in a stable order) so two concurrent Owner changes cannot both
// pass the "last active Owner" check and leave the shop with no active Owner.
async function lockActiveOwners(tx: Tx) {
  const owners = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'owner'), eq(users.isActive, true)))
    .orderBy(asc(users.id))
    .for('update');
  return owners.length;
}

export async function createStaff(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const actor = await requirePermission('manage_users');
  const parsed = createStaffSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    role: formData.get('role'),
    temporaryPassword: formData.get('temporaryPassword'),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.temporaryPassword,
    email_confirm: true,
  });
  if (error || !data.user) {
    if (error?.code === 'email_exists' || /already/i.test(error?.message ?? '')) {
      return { error: 'An account with that email already exists.' };
    }
    return { error: 'Could not create the account. Try again.' };
  }

  const newUserId = data.user.id;
  try {
    await getDb().transaction(async (tx) => {
      await tx.insert(users).values({
        id: newUserId,
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
        isActive: true,
        mustChangePassword: true,
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'user.created',
        entityType: 'users',
        entityId: newUserId,
        beforeData: null,
        afterData: {
          name: parsed.data.name,
          email: parsed.data.email,
          role: parsed.data.role,
          is_active: true,
          must_change_password: true,
        },
      });
    });
  } catch {
    // Do not leave an Auth account without a profile row.
    await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
    return { error: 'Could not create the account. Try again.' };
  }

  revalidatePath('/users');
  return {
    success: 'Staff account created. Give the temporary password to the staff member in person; they must change it on first sign-in.',
  };
}

export async function updateStaff(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const actor = await requirePermission('manage_users');
  const parsed = updateStaffSchema.safeParse({
    userId: formData.get('userId'),
    name: formData.get('name'),
    role: formData.get('role'),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const result = await getDb().transaction(async (tx) => {
    const activeOwners = await lockActiveOwners(tx);
    const [target] = await tx.select().from(users).where(eq(users.id, parsed.data.userId)).for('update').limit(1);
    if (!target) return { error: 'Staff account not found.' };

    const demotingOwner = target.role === 'owner' && target.isActive && parsed.data.role !== 'owner';
    if (demotingOwner && activeOwners <= 1) {
      return { error: 'The last active Owner cannot be demoted.' };
    }

    await tx
      .update(users)
      .set({ name: parsed.data.name, role: parsed.data.role, updatedAt: new Date() })
      .where(eq(users.id, target.id));
    await writeAudit(tx, {
      actorId: actor.id,
      action: target.role === parsed.data.role ? 'user.updated' : 'user.role_changed',
      entityType: 'users',
      entityId: target.id,
      beforeData: { name: target.name, role: target.role },
      afterData: { name: parsed.data.name, role: parsed.data.role },
    });
    return { success: 'Staff account updated.' };
  });

  if (result.success) revalidatePath('/users');
  return result;
}

export async function resetStaffPassword(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const actor = await requirePermission('manage_users');
  const parsed = resetPasswordSchema.safeParse({
    userId: formData.get('userId'),
    temporaryPassword: formData.get('temporaryPassword'),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const db = getDb();
  const [target] = await db.select().from(users).where(eq(users.id, parsed.data.userId)).limit(1);
  if (!target) return { error: 'Staff account not found.' };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(target.id, { password: parsed.data.temporaryPassword });
  if (error) return { error: 'Could not reset the password. Try again.' };

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ mustChangePassword: true, updatedAt: new Date() })
      .where(eq(users.id, target.id));
    await writeAudit(tx, {
      actorId: actor.id,
      action: 'user.password_reset',
      entityType: 'users',
      entityId: target.id,
      beforeData: { must_change_password: target.mustChangePassword },
      afterData: { must_change_password: true },
    });
  });

  revalidatePath('/users');
  return {
    success: 'Temporary password set. Give it to the staff member in person; they must change it on next sign-in.',
  };
}

const activeSchema = z.object({
  userId: z.uuid(),
  active: z.enum(['true', 'false']),
});

export async function setStaffActive(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const actor = await requirePermission('manage_users');
  const parsed = activeSchema.safeParse({
    userId: formData.get('userId'),
    active: formData.get('active'),
  });
  if (!parsed.success) return { error: 'Invalid request.' };

  const nextActive = parsed.data.active === 'true';
  const admin = createAdminClient();
  const authUpdate = await admin.auth.admin.updateUserById(parsed.data.userId, {
    ban_duration: nextActive ? 'none' : INACTIVE_BAN,
  });
  if (authUpdate.error) return { error: 'Could not update the account session. Try again.' };

  let result: UserActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const activeOwners = await lockActiveOwners(tx);
      const [target] = await tx.select().from(users).where(eq(users.id, parsed.data.userId)).for('update').limit(1);
      if (!target) return { error: 'Staff account not found.' };
      if (target.isActive === nextActive) {
        return { success: nextActive ? 'Account is already active.' : 'Account is already deactivated.' };
      }
      if (!nextActive && target.role === 'owner' && activeOwners <= 1) {
        return { error: 'The last active Owner cannot be deactivated.' };
      }

      await tx.update(users).set({ isActive: nextActive, updatedAt: new Date() }).where(eq(users.id, target.id));
      await writeAudit(tx, {
        actorId: actor.id,
        action: nextActive ? 'user.reactivated' : 'user.deactivated',
        entityType: 'users',
        entityId: target.id,
        beforeData: { is_active: target.isActive },
        afterData: { is_active: nextActive },
      });
      return { success: nextActive ? 'Account reactivated.' : 'Account deactivated.' };
    });
  } catch {
    result = { error: 'Could not update the account. Try again.' };
  }

  if (result.error) {
    // Undo the Auth ban/unban so Auth matches the application record.
    await admin.auth.admin.updateUserById(parsed.data.userId, {
      ban_duration: nextActive ? INACTIVE_BAN : 'none',
    });
    return result;
  }

  revalidatePath('/users');
  return result;
}
