import { MAX_CENTAVOS, type MoneyState } from './shared';

export type RefundableItem = {
  orderItemId: string;
  unitPriceCentavos: number;
  quantity: number;
  alreadyRefundedQuantity: number;
};

export type RefundRequestLine = {
  orderItemId: string;
  quantity: number;
};

export type RefundAllocationLine = {
  orderItemId: string;
  quantity: number;
  amountCentavos: number;
};

export type RefundAllocation =
  | { ok: true; amountCentavos: number; lines: RefundAllocationLine[]; completesFullRefund: boolean }
  | { ok: false; error: string };

function assertNonNegativeInt(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
}

// Partial refunds use the affected drink's discounted price, truncated to whole pesos (BR-REF-004).
export function discountedUnitRefundCentavos(unitPriceCentavos: number, discountRateBps: number): number {
  assertNonNegativeInt(unitPriceCentavos, 'unitPriceCentavos');
  assertNonNegativeInt(discountRateBps, 'discountRateBps');
  if (discountRateBps > 10000) throw new Error('discountRateBps cannot exceed 10000.');
  const discounted = Math.floor((unitPriceCentavos * (10000 - discountRateBps)) / 10000);
  return Math.floor(discounted / 100) * 100;
}

// Integer-centavo refund allocation. Refunds are per drink and never exceed the ordered quantity.
// The refund that completes a full refund returns exactly orders.payable_centavos: the remainder
// above the truncated per-drink lines goes on the last refund line of that refund (BR-REF-010).
export function allocateRefund(input: {
  items: readonly RefundableItem[];
  payableCentavos: number;
  alreadyRefundedCentavos: number;
  discountRateBps: number;
  request: RefundRequestLine;
}): RefundAllocation {
  const { items, payableCentavos, alreadyRefundedCentavos, discountRateBps, request } = input;
  assertNonNegativeInt(payableCentavos, 'payableCentavos');
  assertNonNegativeInt(alreadyRefundedCentavos, 'alreadyRefundedCentavos');
  assertNonNegativeInt(discountRateBps, 'discountRateBps');
  if (alreadyRefundedCentavos > payableCentavos) {
    throw new Error('alreadyRefundedCentavos cannot exceed payableCentavos.');
  }

  const item = items.find((row) => row.orderItemId === request.orderItemId);
  if (!item) return { ok: false, error: 'The selected drink is not part of this order.' };
  if (!Number.isInteger(request.quantity) || request.quantity < 1) {
    return { ok: false, error: 'Refund quantity must be a whole number of at least 1.' };
  }
  const remaining = item.quantity - item.alreadyRefundedQuantity;
  if (remaining <= 0) return { ok: false, error: 'This drink is already fully refunded.' };
  if (request.quantity > remaining) {
    return { ok: false, error: `Only ${remaining} of this drink can still be refunded.` };
  }
  const refundableCentavos = payableCentavos - alreadyRefundedCentavos;
  if (refundableCentavos <= 0) return { ok: false, error: 'This order is already fully refunded.' };

  const completesFullRefund = items.every((row) => {
    const refundedAfter =
      row.alreadyRefundedQuantity + (row.orderItemId === item.orderItemId ? request.quantity : 0);
    return refundedAfter === row.quantity;
  });

  const lineAmount =
    discountedUnitRefundCentavos(item.unitPriceCentavos, discountRateBps) * request.quantity;
  const lines: RefundAllocationLine[] = [
    { orderItemId: item.orderItemId, quantity: request.quantity, amountCentavos: lineAmount },
  ];
  let amountCentavos = lineAmount;
  if (completesFullRefund) {
    amountCentavos = refundableCentavos;
    const remainder = amountCentavos - lineAmount;
    if (remainder < 0) return { ok: false, error: 'Refund amount cannot be calculated for this order.' };
    lines[lines.length - 1].amountCentavos += remainder;
  }
  if (amountCentavos <= 0) return { ok: false, error: 'Refund amount must be more than ₱0.' };
  if (amountCentavos > MAX_CENTAVOS) return { ok: false, error: 'Refund amount is too large to record.' };
  return { ok: true, amountCentavos, lines, completesFullRefund };
}

export function deriveMoneyState(input: {
  hasPayment: boolean;
  refundedCentavos: number;
  payableCentavos: number;
}): MoneyState {
  const { hasPayment, refundedCentavos, payableCentavos } = input;
  assertNonNegativeInt(refundedCentavos, 'refundedCentavos');
  assertNonNegativeInt(payableCentavos, 'payableCentavos');
  if (!hasPayment) return 'unpaid';
  if (refundedCentavos <= 0) return 'paid';
  if (refundedCentavos < payableCentavos) return 'partially_refunded';
  return 'refunded';
}
