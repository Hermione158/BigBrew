import Link from 'next/link';
import { requireActor } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';

const ROLE_HOME = {
  owner: {
    heading: 'Owner home',
    body: 'Take orders, find past orders, manage the menu, manage staff accounts, and check the drink queue here. Stock and Reports will live here in later slices.',
  },
  manager: {
    heading: 'Manager home',
    body: 'Take orders, find past orders, manage the menu and prices, and check the drink queue here. Stock and Reports will live here in later slices.',
  },
  cashier: {
    heading: 'Cashier home',
    body: 'Create new orders, find past paid orders, and check the drink queue here.',
  },
  barista: {
    heading: 'Barista home',
    body: 'Open the queue to see paid orders and update Preparing and Ready.',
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
  const canViewQueue = can(actor.role, 'view_queue');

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
        {canViewQueue ? (
          <Link
            href="/queue"
            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 font-medium"
          >
            Queue
          </Link>
        ) : null}
        {canTakeOrder ? (
          <Link
            href="/orders"
            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 font-medium"
          >
            Orders
          </Link>
        ) : null}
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
