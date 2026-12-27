'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

export function RefreshQueueButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
      className="min-h-11 shrink-0 rounded-lg border border-stone-300 px-3 text-sm font-medium disabled:opacity-60"
    >
      {pending ? 'Refreshing...' : 'Refresh'}
    </button>
  );
}
