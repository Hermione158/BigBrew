import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { can, type Permission, type Role } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';

export type Actor = {
  id: string;
  name: string;
  email: string;
  role: Role;
  mustChangePassword: boolean;
};

// Verifies the Auth user with Supabase, then requires an active users row.
// A valid Auth session without an active profile has no access.
export async function getActor(): Promise<Actor | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;

  const [row] = await getDb().select().from(users).where(eq(users.id, user.id)).limit(1);
  if (!row || !row.isActive) return null;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    mustChangePassword: row.mustChangePassword,
  };
}

export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect('/sign-in');
  if (actor.mustChangePassword) redirect('/set-password');
  return actor;
}

export async function requirePermission(permission: Permission): Promise<Actor> {
  const actor = await requireActor();
  if (!can(actor.role, permission)) redirect('/home?denied=1');
  return actor;
}
