import { asc } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { requireActor } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';
import { CreateUserForm } from './create-user-form';
import { UserCard } from './user-card';

export default async function UsersPage() {
  const actor = await requireActor();

  if (!can(actor.role, 'manage_users')) {
    return (
      <section>
        <h1 className="text-xl font-bold">Not allowed</h1>
        <p className="mt-2 text-sm text-stone-600">Only the Owner can manage staff accounts.</p>
      </section>
    );
  }

  const staff = await getDb().select().from(users).orderBy(asc(users.createdAt));

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Staff accounts</h1>
        <p className="mt-1 text-sm text-stone-600">
          Only the Owner can create accounts, change roles, reset passwords, or deactivate staff.
        </p>
      </div>
      <CreateUserForm />
      <ul className="space-y-3">
        {staff.map((user) => (
          <UserCard
            key={user.id}
            isSelf={user.id === actor.id}
            user={{
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              isActive: user.isActive,
            }}
          />
        ))}
      </ul>
    </section>
  );
}
