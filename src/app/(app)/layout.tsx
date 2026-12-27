import Link from 'next/link';
import { requireActor } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';
import { signOut } from '../actions/auth';

const ROLE_LABEL = {
  owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
  barista: 'Barista',
} as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const isOwner = can(actor.role, 'manage_users');
  const canManageMenu = can(actor.role, 'manage_menu');
  const canTakeOrder = can(actor.role, 'take_order');
  const canViewQueue = can(actor.role, 'view_queue');

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-bold">BigBrew POS</p>
          <p className="truncate text-xs text-stone-600">
            {actor.name} · {ROLE_LABEL[actor.role]}
          </p>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="min-h-11 rounded-lg border border-stone-300 px-3 text-sm font-medium"
          >
            Sign out
          </button>
        </form>
      </header>

      <main className="flex-1 px-4 py-5">{children}</main>

      <nav
        aria-label="Main navigation"
        className="sticky bottom-0 flex border-t border-stone-200 bg-white"
      >
        <Link href="/home" className="flex min-h-12 flex-1 items-center justify-center text-sm font-medium">
          Home
        </Link>
        {canTakeOrder ? (
          <Link
            href="/orders/new"
            className="flex min-h-12 flex-1 items-center justify-center text-sm font-medium"
          >
            New order
          </Link>
        ) : null}
        {canViewQueue ? (
          <Link href="/queue" className="flex min-h-12 flex-1 items-center justify-center text-sm font-medium">
            Queue
          </Link>
        ) : null}
        {canManageMenu ? (
          <Link href="/menu" className="flex min-h-12 flex-1 items-center justify-center text-sm font-medium">
            Menu
          </Link>
        ) : null}
        {isOwner ? (
          <Link href="/users" className="flex min-h-12 flex-1 items-center justify-center text-sm font-medium">
            Users
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
