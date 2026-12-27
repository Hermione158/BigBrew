'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ORDER_STATUS_ACTION_LABELS, type OrderStatusAction } from '@/lib/ordering/shared';
import { advanceOrderStatus } from './actions';

export function QueueActionButton({
  orderId,
  action,
}: {
  orderId: string;
  action: OrderStatusAction;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await advanceOrderStatus({ orderId, status: action });
        if (result.error) {
          setError(result.error);
          router.refresh();
          return;
        }
        router.refresh();
      } catch {
        setError('No connection. The order was not updated. Try again.');
      }
    });
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={run}
        className="min-h-12 w-full rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? 'Updating...' : ORDER_STATUS_ACTION_LABELS[action]}
      </button>
      {error ? (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}
