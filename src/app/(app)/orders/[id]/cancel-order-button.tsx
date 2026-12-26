'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { cancelOrder } from '../actions';

export function CancelOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function cancel() {
    setError(null);
    const formData = new FormData();
    formData.set('orderId', orderId);
    startTransition(async () => {
      try {
        const result = await cancelOrder({}, formData);
        if (result.error) {
          setError(result.error);
          return;
        }
        router.refresh();
      } catch {
        setError('No connection. The order was not cancelled. Try again.');
      }
    });
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={cancel}
        className="min-h-11 rounded-lg border border-red-300 px-4 text-sm font-medium text-red-800 disabled:opacity-60"
      >
        {pending ? 'Cancelling...' : 'Cancel order'}
      </button>
      {error ? (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}
