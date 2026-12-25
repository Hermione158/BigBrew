import Link from 'next/link';
import { requireActor } from '@/lib/auth/current-user';

const ROLE_HOME = {
  owner: {
    heading: 'Owner home',
    body: 'Orders, Queue, Stock, Reports, Menu, and Users will live here. For now, manage staff accounts in Users.',
  },
  manager: {
    heading: 'Manager home',
    body: 'Orders, Queue, Stock, Reports, and Menu will live here.',
  },
  cashier: {
    heading: 'Cashier home',
    body: 'New Order and Queue will live here.',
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

  return (
    <section>
      <h1 className="text-xl font-bold">{copy.heading}</h1>
      <p className="mt-2 text-sm text-stone-600">{copy.body}</p>
      {denied ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          You do not have permission to do that.
        </p>
      ) : null}
      {actor.role === 'owner' ? (
        <Link
          href="/users"
          className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-amber-700 px-4 font-medium text-white"
        >
          Manage users
        </Link>
      ) : null}
    </section>
  );
}
