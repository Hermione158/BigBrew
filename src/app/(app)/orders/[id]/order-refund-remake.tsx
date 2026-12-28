'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { formatPesos } from '@/lib/menu/shared';
import { allocateRefund } from '@/lib/ordering/refunds';
import { MAX_REASON_LENGTH, REMEDY_WINDOW_ERROR } from '@/lib/ordering/shared';
import { approveRefund, recordRemake } from '../refund-actions';

export type RefundableDrink = {
  id: string;
  productName: string;
  quantity: number;
  refundedQuantity: number;
  unitPriceCentavos: number;
};

type Remedy = 'remake' | 'refund';

const inputClass = 'w-full min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base';

export function OrderRefundRemake({
  orderId,
  actorName,
  payableCentavos,
  refundedCentavos,
  discountRateBps,
  drinks,
  canApproveRefund,
  remedyOpen,
}: {
  orderId: string;
  actorName: string;
  payableCentavos: number;
  refundedCentavos: number;
  discountRateBps: number;
  drinks: RefundableDrink[];
  canApproveRefund: boolean;
  remedyOpen: boolean;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [remedy, setRemedy] = useState<Remedy>('remake');
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const drink = drinks.find((row) => row.id === selectedId) ?? null;
  const remaining = drink ? drink.quantity - drink.refundedQuantity : 0;
  const canRefundThisDrink = canApproveRefund && remaining > 0;
  const maxQuantity = remedy === 'refund' ? remaining : (drink?.quantity ?? 1);

  const allocation =
    drink && remedy === 'refund'
      ? allocateRefund({
          items: drinks.map((row) => ({
            orderItemId: row.id,
            unitPriceCentavos: row.unitPriceCentavos,
            quantity: row.quantity,
            alreadyRefundedQuantity: row.refundedQuantity,
          })),
          payableCentavos,
          alreadyRefundedCentavos: refundedCentavos,
          discountRateBps,
          request: { orderItemId: drink.id, quantity },
        })
      : null;

  function openSheet(itemId: string) {
    setSelectedId(itemId);
    setRemedy('remake');
    setQuantity(1);
    setReason('');
    setStep('edit');
    setError(null);
    setIdempotencyKey(crypto.randomUUID());
  }

  function closeSheet() {
    setSelectedId(null);
    setStep('edit');
    setError(null);
    setIdempotencyKey('');
  }

  function chooseRemedy(next: Remedy) {
    setRemedy(next);
    const limit = next === 'refund' ? remaining : (drink?.quantity ?? 1);
    setQuantity((current) => Math.min(Math.max(1, current), Math.max(1, limit)));
    setError(null);
  }

  function changeQuantity(next: number) {
    setQuantity(Math.min(Math.max(1, next), Math.max(1, maxQuantity)));
  }

  function continueToConfirm() {
    if (!drink) return;
    if (reason.trim() === '') {
      setError('Enter a reason.');
      return;
    }
    if (remedy === 'refund' && (!allocation || !allocation.ok)) {
      setError(allocation && !allocation.ok ? allocation.error : 'Refund amount cannot be calculated.');
      return;
    }
    setError(null);
    setStep('confirm');
  }

  function confirm() {
    if (!drink) return;
    setError(null);
    startTransition(async () => {
      try {
        const result =
          remedy === 'remake'
            ? await recordRemake({
                idempotencyKey,
                orderItemId: drink.id,
                quantity,
                reason: reason.trim(),
              })
            : await approveRefund({
                idempotencyKey,
                orderId,
                orderItemId: drink.id,
                quantity,
                reason: reason.trim(),
              });
        if (result.error) {
          setError(result.error);
          router.refresh();
          return;
        }
        closeSheet();
        router.refresh();
      } catch {
        setError(
          remedy === 'remake'
            ? 'No connection. The remake was not recorded. Try again.'
            : 'No connection. The refund was not recorded. Try again.',
        );
      }
    });
  }

  return (
    <section aria-labelledby="refund-remake-heading" className="space-y-3">
      <h2 id="refund-remake-heading" className="text-base font-bold">
        Refund / remake
      </h2>
      {!remedyOpen ? (
        <p className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          {REMEDY_WINDOW_ERROR}
        </p>
      ) : !drink ? (
        <ul className="space-y-2">
          {drinks.map((row) => {
            const rowRemaining = row.quantity - row.refundedQuantity;
            return (
              <li key={row.id} className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="font-medium">{row.productName}</p>
                <p className="mt-1 text-sm text-stone-600">
                  Ordered {row.quantity} · already refunded {row.refundedQuantity} · remaining{' '}
                  {rowRemaining}
                </p>
                <button
                  type="button"
                  onClick={() => openSheet(row.id)}
                  className="mt-3 min-h-12 w-full rounded-lg border border-amber-700 bg-white px-4 text-sm font-medium text-amber-800"
                >
                  Refund / remake
                </button>
              </li>
            );
          })}
        </ul>
      ) : step === 'edit' ? (
        <section
          aria-labelledby="remedy-heading"
          className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h3 id="remedy-heading" className="text-base font-bold">
            Refund / remake — {drink.productName}
          </h3>
          <p className="text-sm text-stone-600">
            Ordered {drink.quantity} · already refunded {drink.refundedQuantity}
          </p>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Units</legend>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Decrease units"
                disabled={quantity <= 1}
                onClick={() => changeQuantity(quantity - 1)}
                className="min-h-12 min-w-12 rounded-lg border border-stone-300 text-lg font-bold disabled:opacity-40"
              >
                −
              </button>
              <span aria-live="polite" className="min-w-8 text-center text-base font-semibold">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Increase units"
                disabled={quantity >= maxQuantity}
                onClick={() => changeQuantity(quantity + 1)}
                className="min-h-12 min-w-12 rounded-lg border border-stone-300 text-lg font-bold disabled:opacity-40"
              >
                +
              </button>
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Remedy</legend>
            <label className="flex gap-2 rounded-lg border border-stone-200 p-3">
              <input
                type="radio"
                name="remedy"
                checked={remedy === 'remake'}
                onChange={() => chooseRemedy('remake')}
              />
              <span>
                <span className="block text-sm font-medium">Remake (Recommended)</span>
                <span className="block text-sm text-stone-600">
                  No money moves. Goes to the barista queue as Pending.
                </span>
              </span>
            </label>
            {canRefundThisDrink ? (
              <label className="flex gap-2 rounded-lg border border-stone-200 p-3">
                <input
                  type="radio"
                  name="remedy"
                  checked={remedy === 'refund'}
                  onChange={() => chooseRemedy('refund')}
                />
                <span>
                  <span className="block text-sm font-medium">Cash refund (Exceptional)</span>
                  <span className="block text-sm text-stone-600">
                    Requires Manager/Owner. Method: Cash only — even for GCash payments.
                  </span>
                </span>
              </label>
            ) : null}
          </fieldset>

          <div>
            <label htmlFor="refund-remake-reason" className="mb-1 block text-sm font-medium">
              Reason
            </label>
            <textarea
              id="refund-remake-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={MAX_REASON_LENGTH}
              rows={2}
              className={inputClass}
            />
          </div>

          {allocation ? (
            <div className="rounded-lg bg-stone-50 p-3 text-sm">
              {allocation.ok ? (
                <>
                  <p className="font-medium">
                    Refund amount (preview): {formatPesos(allocation.amountCentavos)}
                  </p>
                  {allocation.completesFullRefund ? (
                    <p className="text-stone-600">
                      Completes a full refund of the original payable ({formatPesos(payableCentavos)}).
                    </p>
                  ) : (
                    <p className="text-stone-600">
                      Remaining refundable after this:{' '}
                      {formatPesos(payableCentavos - refundedCentavos - allocation.amountCentavos)}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-red-800">{allocation.error}</p>
              )}
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={continueToConfirm}
              className="min-h-12 flex-1 rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-60"
            >
              Continue
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={closeSheet}
              className="min-h-12 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-labelledby="remedy-confirm-heading"
          className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h3 id="remedy-confirm-heading" className="text-base font-bold">
            Confirm {remedy === 'remake' ? 'remake' : 'cash refund'}
          </h3>
          <p className="text-sm font-medium">
            {quantity}× {drink.productName}
          </p>
          {remedy === 'refund' && allocation?.ok ? (
            <p className="text-sm font-medium">
              Cash refund: {formatPesos(allocation.amountCentavos)} — pay the customer in cash
            </p>
          ) : null}
          <p className="text-sm">Reason: {reason.trim()}</p>
          <p className="text-sm text-stone-600">
            {remedy === 'remake'
              ? `Recorded by ${actorName}. Goes to the barista queue as Pending. No money moves.`
              : `Approved by ${actorName} (Manager/Owner). Method: Cash only.`}
          </p>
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
              {pending
                ? 'Saving...'
                : remedy === 'remake'
                  ? 'Confirm remake'
                  : 'Confirm refund'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setStep('edit');
                setError(null);
              }}
              className="min-h-12 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
            >
              Back
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
