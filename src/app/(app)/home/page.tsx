import Link from 'next/link';
import { requireActor } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';

const ROLE_HOME = {
  owner: {
    heading: 'Owner home',
    body: 'Take orders, manage the menu, and manage staff accounts here. Queue, Stock, and Reports will live here in later slices.',
  },
  manager: {
    heading: 'Manager home',
    body: 'Take orders and manage the menu and prices here. Queue, Stock, and Reports will live here in later slices.',
  },
  cashier: {
    heading: 'Cashier home',
    body: 'Create new orders here. Payment actions and the drink queue will live here in later slices.',
  },
  barista: {
    heading: 'Barista home',
    body: 'The drink queue will live here.',
  },
} as const;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const actor = await requireActor();
  const { denied } = await searchParams;
  const copy = ROLE_HOME[actor.role];
  const canManageMenu = can(actor.role, 'manage_menu');
  const canTakeOrder = can(actor.role, 'take_order');

  return (
    <section>
      <h1 className="text-xl font-bold">{copy.heading}</h1>
      <p className="mt-2 text-sm text-stone-600">{copy.body}</p>
      {denied ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          You do not have permission to do that.
        </p>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-2">
        {canTakeOrder ? (
          <Link
            href="/orders/new"
            className="inline-flex min-h-11 items-center rounded-lg bg-amber-700 px-4 font-medium text-white"
          >
            New order
          </Link>
        ) : null}
        {canManageMenu ? (
          <Link
            href="/menu"
            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 font-medium"
          >
            Manage menu
          </Link>
        ) : null}
        {actor.role === 'owner' ? (
          <Link
            href="/users"
            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 font-medium"
          >
            Manage users
          </Link>
        ) : null}
      </div>
    </section>
  );
}
