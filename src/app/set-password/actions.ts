'use server';

import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { writeAudit } from '@/db/audit';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { getActor } from '@/lib/auth/current-user';
import { createClient } from '@/lib/supabase/server';
import { firstIssue, setPasswordSchema } from '@/lib/validation';

export type SetPasswordState = { error?: string };

export async function setPassword(_prev: SetPasswordState, formData: FormData): Promise<SetPasswordState> {
  const actor = await getActor();
  if (!actor) return { error: 'Your session has ended. Sign in again.' };

  const parsed = setPasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: 'Could not update the password. Choose a different password and try again.' };

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ mustChangePassword: false, updatedAt: new Date() })
      .where(eq(users.id, actor.id));
    await writeAudit(tx, {
      actorId: actor.id,
      action: 'user.password_changed',
      entityType: 'users',
      entityId: actor.id,
      beforeData: { must_change_password: true },
      afterData: { must_change_password: false },
    });
  });

  redirect('/home');
}
