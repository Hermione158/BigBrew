'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { completeRemake } from '@/app/(app)/orders/refund-actions';

export function RemakeDoneButton({ remakeId }: { remakeId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function markDone() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await completeRemake({ remakeId });
        if (result.error) {
          setError(result.error);
          router.refresh();
          return;
        }
        setConfirming(false);
        router.refresh();
      } catch {
        setError('No connection. The remake was not updated. Try again.');
      }
    });
  }

  return (
    <div>
      {confirming ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">Mark this remake as Done?</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={markDone}
              className="min-h-12 flex-1 rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-60"
            >
              {pending ? 'Updating...' : 'Confirm done'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                setError(null);
              }}
              className="min-h-12 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(true)}
          className="min-h-12 w-full rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-60"
        >
          Mark remake done
        </button>
      )}
      {error ? (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}
