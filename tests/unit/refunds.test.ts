import { describe, expect, it } from 'vitest';
import {
  allocateRefund,
  deriveMoneyState,
  discountedUnitRefundCentavos,
  type RefundableItem,
} from '@/lib/ordering/refunds';
import { can, ROLES } from '@/lib/permissions';
import {
  approveRefundSchema,
  completeRemakeSchema,
  recordRemakeSchema,
} from '@/lib/validation';

const ITEM_A = '00000000-0000-4000-8000-000000000001';
const ITEM_B = '00000000-0000-4000-8000-000000000002';
const ITEM_C = '00000000-0000-4000-8000-000000000003';
const KEY = '00000000-0000-4000-8000-0000000000aa';
const ORDER = '00000000-0000-4000-8000-0000000000bb';

function item(overrides: Partial<RefundableItem> = {}): RefundableItem {
  return {
    orderItemId: ITEM_A,
    unitPriceCentavos: 3100,
    quantity: 3,
    alreadyRefundedQuantity: 0,
    ...overrides,
  };
}

describe('refund allocation math in integer centavos', () => {
  it('truncates the discounted per-drink price to whole pesos', () => {
    // ₱31.00 with Senior/PWD 20% → ₱24.80 → ₱24.00 per drink.
    expect(discountedUnitRefundCentavos(3100, 2000)).toBe(2400);
    expect(discountedUnitRefundCentavos(3100, 0)).toBe(3100);
    // ₱29.00 with 20% → ₱23.20 → ₱23.00.
    expect(discountedUnitRefundCentavos(2900, 2000)).toBe(2300);
    expect(() => discountedUnitRefundCentavos(3100, 10001)).toThrow();
    expect(() => discountedUnitRefundCentavos(-1, 0)).toThrow();
  });

  it('IP6-01: refunds one unit from a line of quantity 3 as a partial refund', () => {
    const result = allocateRefund({
      items: [item()],
      payableCentavos: 7400,
      alreadyRefundedCentavos: 0,
      discountRateBps: 2000,
      request: { orderItemId: ITEM_A, quantity: 1 },
    });
    expect(result).toEqual({
      ok: true,
      amountCentavos: 2400,
      completesFullRefund: false,
      lines: [{ orderItemId: ITEM_A, quantity: 1, amountCentavos: 2400 }],
    });
  });

  it('IP6-02: full refund returns the original payable, not the sum of truncated lines', () => {
    // 3 drinks × ₱31.00 with Senior/PWD 20%: subtotal ₱93.00, discount ₱18.60 → payable ₱74.00.
    const base = { items: [item()], payableCentavos: 7400, discountRateBps: 2000 };

    const first = allocateRefund({
      ...base,
      alreadyRefundedCentavos: 0,
      request: { orderItemId: ITEM_A, quantity: 1 },
    });
    expect(first).toMatchObject({ ok: true, amountCentavos: 2400, completesFullRefund: false });

    const second = allocateRefund({
      ...base,
      items: [item({ alreadyRefundedQuantity: 1 })],
      alreadyRefundedCentavos: 2400,
      request: { orderItemId: ITEM_A, quantity: 1 },
    });
    expect(second).toMatchObject({ ok: true, amountCentavos: 2400, completesFullRefund: false });

    const final = allocateRefund({
      ...base,
      items: [item({ alreadyRefundedQuantity: 2 })],
      alreadyRefundedCentavos: 4800,
      request: { orderItemId: ITEM_A, quantity: 1 },
    });
    expect(final).toEqual({
      ok: true,
      amountCentavos: 2600,
      completesFullRefund: true,
      lines: [{ orderItemId: ITEM_A, quantity: 1, amountCentavos: 2600 }],
    });
  });

  it('puts a remainder above ₱1 on the last refund line of the completing refund (multi-drink order)', () => {
    // Three separate ₱31 drinks with 20% off: payable ₱74.00; each line truncates to ₱24.00,
    // so the completing ₱26.00 line absorbs a ₱2.00 remainder.
    const items = [
      item({ orderItemId: ITEM_A, quantity: 1 }),
      item({ orderItemId: ITEM_B, quantity: 1 }),
      item({ orderItemId: ITEM_C, quantity: 1 }),
    ];
    const first = allocateRefund({
      items,
      payableCentavos: 7400,
      alreadyRefundedCentavos: 0,
      discountRateBps: 2000,
      request: { orderItemId: ITEM_A, quantity: 1 },
    });
    expect(first).toMatchObject({ ok: true, amountCentavos: 2400, completesFullRefund: false });

    const second = allocateRefund({
      items: [
        item({ orderItemId: ITEM_A, quantity: 1, alreadyRefundedQuantity: 1 }),
        item({ orderItemId: ITEM_B, quantity: 1 }),
        item({ orderItemId: ITEM_C, quantity: 1 }),
      ],
      payableCentavos: 7400,
      alreadyRefundedCentavos: 2400,
      discountRateBps: 2000,
      request: { orderItemId: ITEM_B, quantity: 1 },
    });
    expect(second).toMatchObject({ ok: true, amountCentavos: 2400, completesFullRefund: false });

    const final = allocateRefund({
      items: [
        item({ orderItemId: ITEM_A, quantity: 1, alreadyRefundedQuantity: 1 }),
        item({ orderItemId: ITEM_B, quantity: 1, alreadyRefundedQuantity: 1 }),
        item({ orderItemId: ITEM_C, quantity: 1 }),
      ],
      payableCentavos: 7400,
      alreadyRefundedCentavos: 4800,
      discountRateBps: 2000,
      request: { orderItemId: ITEM_C, quantity: 1 },
    });
    expect(final).toEqual({
      ok: true,
      amountCentavos: 2600,
      completesFullRefund: true,
      lines: [{ orderItemId: ITEM_C, quantity: 1, amountCentavos: 2600 }],
    });
  });

  it('handles no-discount orders and sub-peso truncation remainders', () => {
    // 2 × ₱29.99 with no discount: payable ₱59.00; per-drink ₱29.90 truncates to ₱29.00.
    const partial = allocateRefund({
      items: [item({ unitPriceCentavos: 2999, quantity: 2 })],
      payableCentavos: 5900,
      alreadyRefundedCentavos: 0,
      discountRateBps: 0,
      request: { orderItemId: ITEM_A, quantity: 1 },
    });
    expect(partial).toMatchObject({ ok: true, amountCentavos: 2900, completesFullRefund: false });

    const final = allocateRefund({
      items: [item({ unitPriceCentavos: 2999, quantity: 2, alreadyRefundedQuantity: 1 })],
      payableCentavos: 5900,
      alreadyRefundedCentavos: 2900,
      discountRateBps: 0,
      request: { orderItemId: ITEM_A, quantity: 1 },
    });
    expect(final).toEqual({
      ok: true,
      amountCentavos: 3000,
      completesFullRefund: true,
      lines: [{ orderItemId: ITEM_A, quantity: 1, amountCentavos: 3000 }],
    });
  });

  it('rejects refunds above the remaining quantity, unknown items, and fully refunded items', () => {
    const base = {
      payableCentavos: 7400,
      alreadyRefundedCentavos: 0,
      discountRateBps: 2000,
    };
    expect(
      allocateRefund({ ...base, items: [item()], request: { orderItemId: ITEM_A, quantity: 4 } }),
    ).toEqual({ ok: false, error: 'Only 3 of this drink can still be refunded.' });
    expect(
      allocateRefund({ ...base, items: [item()], request: { orderItemId: ITEM_B, quantity: 1 } }),
    ).toEqual({ ok: false, error: 'The selected drink is not part of this order.' });
    expect(
      allocateRefund({
        ...base,
        items: [item({ alreadyRefundedQuantity: 3 })],
        alreadyRefundedCentavos: 7200,
        request: { orderItemId: ITEM_A, quantity: 1 },
      }),
    ).toEqual({ ok: false, error: 'This drink is already fully refunded.' });
    for (const quantity of [0, -1, 1.5]) {
      expect(
        allocateRefund({ ...base, items: [item()], request: { orderItemId: ITEM_A, quantity } }).ok,
        String(quantity),
      ).toBe(false);
    }
    expect(
      allocateRefund({
        ...base,
        items: [item({ alreadyRefundedQuantity: 1 })],
        alreadyRefundedCentavos: 7400,
        request: { orderItemId: ITEM_A, quantity: 1 },
      }),
    ).toEqual({ ok: false, error: 'This order is already fully refunded.' });
  });

  it('keeps total refunds equal to payable across a full sequence', () => {
    let alreadyRefunded = 0;
    let refundedQty = 0;
    for (let step = 0; step < 3; step += 1) {
      const result = allocateRefund({
        items: [item({ alreadyRefundedQuantity: refundedQty })],
        payableCentavos: 7400,
        alreadyRefundedCentavos: alreadyRefunded,
        discountRateBps: 2000,
        request: { orderItemId: ITEM_A, quantity: 1 },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      alreadyRefunded += result.amountCentavos;
      refundedQty += 1;
    }
    expect(alreadyRefunded).toBe(7400);
    expect(refundedQty).toBe(3);
  });
});

describe('derived money state', () => {
  it('derives unpaid, paid, partially refunded, and refunded from payment and refund totals', () => {
    expect(deriveMoneyState({ hasPayment: false, refundedCentavos: 0, payableCentavos: 7400 })).toBe(
      'unpaid',
    );
    expect(deriveMoneyState({ hasPayment: true, refundedCentavos: 0, payableCentavos: 7400 })).toBe(
      'paid',
    );
    expect(
      deriveMoneyState({ hasPayment: true, refundedCentavos: 2400, payableCentavos: 7400 }),
    ).toBe('partially_refunded');
    expect(
      deriveMoneyState({ hasPayment: true, refundedCentavos: 7400, payableCentavos: 7400 }),
    ).toBe('refunded');
  });
});

describe('refund and remake permissions and input validation', () => {
  it('limits approve refund, record remake, and complete remake roles', () => {
    expect(ROLES.filter((role) => can(role, 'approve_refund')).sort()).toEqual([
      'manager',
      'owner',
    ]);
    expect(ROLES.filter((role) => can(role, 'record_remake')).sort()).toEqual([
      'cashier',
      'manager',
      'owner',
    ]);
    expect(ROLES.filter((role) => can(role, 'complete_remake')).sort()).toEqual([
      'barista',
      'owner',
    ]);
  });

  it('validates remake and refund inputs strictly and rejects client-supplied amounts', () => {
    expect(
      recordRemakeSchema.safeParse({
        idempotencyKey: KEY,
        orderItemId: ITEM_A,
        quantity: 1,
        reason: '  Wrong flavor  ',
      }),
    ).toMatchObject({ success: true, data: { reason: 'Wrong flavor' } });
    expect(
      approveRefundSchema.safeParse({
        idempotencyKey: KEY,
        orderId: ORDER,
        orderItemId: ITEM_A,
        quantity: 1,
        reason: 'Bad seal',
      }).success,
    ).toBe(true);

    for (const input of [
      { idempotencyKey: KEY, orderItemId: ITEM_A, quantity: 1, reason: '   ' },
      { idempotencyKey: KEY, orderItemId: ITEM_A, quantity: 1, reason: 'x'.repeat(501) },
      { idempotencyKey: KEY, orderItemId: ITEM_A, quantity: 1, reason: 'Wrong', amountCentavos: 100 },
      { idempotencyKey: KEY, orderItemId: ITEM_A, quantity: 0, reason: 'Wrong' },
      { idempotencyKey: KEY, orderItemId: ITEM_A, quantity: 1.5, reason: 'Wrong' },
      { idempotencyKey: 'bad', orderItemId: ITEM_A, quantity: 1, reason: 'Wrong' },
    ]) {
      expect(recordRemakeSchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
    }

    for (const input of [
      { idempotencyKey: KEY, orderId: ORDER, orderItemId: ITEM_A, quantity: 1, reason: 'Bad seal', amountCentavos: 2400 },
      { idempotencyKey: KEY, orderId: ORDER, orderItemId: ITEM_A, quantity: 1, reason: 'Bad seal', method: 'gcash' },
      { idempotencyKey: KEY, orderId: ORDER, orderItemId: ITEM_A, quantity: 1, reason: '' },
      { idempotencyKey: KEY, orderId: 'bad', orderItemId: ITEM_A, quantity: 1, reason: 'Bad seal' },
    ]) {
      expect(approveRefundSchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
    }

    expect(completeRemakeSchema.safeParse({ remakeId: ITEM_A }).success).toBe(true);
    expect(completeRemakeSchema.safeParse({ remakeId: ITEM_A, status: 'pending' }).success).toBe(false);
    expect(completeRemakeSchema.safeParse({ remakeId: 'bad' }).success).toBe(false);
  });
});
