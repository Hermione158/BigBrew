'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { formatPesos } from '@/lib/menu/shared';
import {
  DISCOUNT_ID_NUMBER_FORMAT_HINT,
  DISCOUNT_ID_NUMBER_LENGTH,
  PAYMENT_METHOD_LABELS,
  type DiscountIdType,
  type PaymentMethod,
} from '@/lib/ordering/shared';
import { discountIdNumberSchema, firstIssue } from '@/lib/validation';
import { applyDiscount, markOrderPaid } from '../actions';

const inputClass = 'w-full min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base';

export function DiscountAction({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [idType, setIdType] = useState<'' | DiscountIdType>('');
  const [idNumber, setIdNumber] = useState('');
  const [idNumberError, setIdNumberError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm() {
    setError(null);
    const parsedIdNumber = discountIdNumberSchema.safeParse(idNumber);
    if (!parsedIdNumber.success) {
      setIdNumberError(firstIssue(parsedIdNumber.error));
      return;
    }
    setIdNumberError(null);
    startTransition(async () => {
      try {
        const result = await applyDiscount({
          orderId,
          idType,
          idNumber: parsedIdNumber.data ?? '',
        });
        if (result.error) {
          setError(result.error);
          router.refresh();
          return;
        }
        setOpen(false);
        router.refresh();
      } catch {
        setError('No connection. The discount was not applied. Try again.');
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-12 w-full rounded-lg border border-amber-700 bg-white px-4 text-sm font-medium text-amber-800"
      >
        Apply Senior/PWD discount
      </button>
    );
  }

  return (
    <section
      aria-labelledby="discount-confirm-heading"
      className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
    >
      <h3 id="discount-confirm-heading" className="text-base font-bold">
        Check the physical Senior/PWD ID first
      </h3>
      <p className="text-sm text-stone-600">
        20% off the whole order. The discount applies even if the ID fields are left blank. No ID image is
        captured.
      </p>
      <div>
        <label htmlFor="discount-id-type" className="mb-1 block text-sm font-medium">
          ID type (optional)
        </label>
        <select
          id="discount-id-type"
          value={idType}
          onChange={(event) => setIdType(event.target.value as '' | DiscountIdType)}
          className={inputClass}
        >
          <option value="">Not recorded</option>
          <option value="senior">Senior</option>
          <option value="pwd">PWD</option>
        </select>
      </div>
      <div>
        <label htmlFor="discount-id-number" className="mb-1 block text-sm font-medium">
          ID number (optional)
        </label>
        <input
          id="discount-id-number"
          type="text"
          value={idNumber}
          onChange={(event) => {
            const value = event.target.value;
            setIdNumber(value);
            if (value.trim() === '') {
              setIdNumberError(null);
              return;
            }
            const parsed = discountIdNumberSchema.safeParse(value);
            setIdNumberError(parsed.success ? null : firstIssue(parsed.error));
          }}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={idNumberError ? true : undefined}
          aria-describedby={idNumberError ? 'discount-id-number-error' : 'discount-id-number-help'}
          className={inputClass}
        />
        {idNumberError ? (
          <p id="discount-id-number-error" role="alert" className="mt-1 text-sm text-red-800">
            {idNumberError}
          </p>
        ) : (
          <p id="discount-id-number-help" className="mt-1 text-xs text-stone-600">
            Format: {DISCOUNT_ID_NUMBER_FORMAT_HINT} ({DISCOUNT_ID_NUMBER_LENGTH} characters,
            including hyphens; for example 12-3456-789-0123456). Stored on the discount only.
            Never shown in reports or exports.
          </p>
        )}
      </div>
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={confirm}
          className="min-h-12 flex-1 rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? 'Applying...' : 'Confirm discount'}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="min-h-12 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
    </section>
  );
}

export function MarkPaidActions({
  orderId,
  payableCentavos,
}: {
  orderId: string;
  payableCentavos: number;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const payable = formatPesos(payableCentavos);

  function choose(next: PaymentMethod) {
    setMethod(next);
    setError(null);
  }

  function confirm() {
    if (!method) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await markOrderPaid({ orderId, method });
        if (result.error) {
          setError(result.error);
          router.refresh();
          return;
        }
        setMethod(null);
        router.refresh();
      } catch {
        setError('No connection. The payment was not recorded. Try again.');
      }
    });
  }

  const label = method ? PAYMENT_METHOD_LABELS[method] : '';

  return (
    <section aria-labelledby="mark-paid-heading" className="space-y-2">
      <h2 id="mark-paid-heading" className="text-base font-bold">
        Mark paid as
      </h2>
      <div className="grid gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => choose('cash')}
          className="min-h-12 rounded-lg bg-amber-700 px-4 text-base font-medium text-white disabled:opacity-60"
        >
          Cash {payable}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => choose('gcash')}
          className="min-h-12 rounded-lg border border-amber-700 bg-white px-4 text-base font-medium text-amber-800 disabled:opacity-60"
        >
          GCash {payable}
        </button>
      </div>
      <p className="text-sm text-stone-600">
        Check the GCash screenshot and amount. The system does not verify GCash.
      </p>

      {method ? (
        <section
          aria-labelledby="payment-confirm-heading"
          className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h3 id="payment-confirm-heading" className="text-base font-bold">
            Confirm {label} payment
          </h3>
          <p className="text-sm font-medium">
            Mark as paid: {label} {payable} — manually checked by you
          </p>
          <p className="text-sm text-stone-600">This records the payment as manually marked as paid.</p>
          {error ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={confirm}
              className="min-h-12 flex-1 rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-60"
            >
              {pending ? 'Recording payment...' : 'Confirm payment'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setMethod(null);
                setError(null);
              }}
              className="min-h-12 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </section>
      ) : null}
    </section>
  );
}
