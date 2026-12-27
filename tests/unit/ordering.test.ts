import { describe, expect, it } from 'vitest';
import { calculateOrderTotals, calculateSeniorPwdDiscount } from '@/lib/ordering/pricing';
import {
  canTransitionOrderStatus,
  ORDER_STATUS_ACTION_FROM,
  ORDER_STATUS_ACTIONS,
  ORDER_STATUS_LABELS,
  type OrderStatus,
} from '@/lib/ordering/shared';
import { can, ROLES } from '@/lib/permissions';
import {
  advanceOrderStatusSchema,
  applyDiscountSchema,
  createOrderSchema,
  markOrderPaidSchema,
} from '@/lib/validation';

const ID_A = '00000000-0000-4000-8000-000000000001';
const ID_B = '00000000-0000-4000-8000-000000000002';
const KEY = '00000000-0000-4000-8000-0000000000aa';

describe('order pricing in integer centavos', () => {
  it('adds paid extras to the category+size base and multiplies by quantity', () => {
    // Milk Tea Grande ₱39 + extra Pearl ₱10 = ₱49 per drink; included Pearls are free.
    const totals = calculateOrderTotals([
      { basePriceCentavos: 3900, extraAddonPricesCentavos: [1000], quantity: 1 },
      { basePriceCentavos: 3900, extraAddonPricesCentavos: [1000], quantity: 2 },
    ]);
    expect(totals.lines.map((line) => line.unitPriceCentavos)).toEqual([4900, 4900]);
    expect(totals.lines.map((line) => line.lineTotalCentavos)).toEqual([4900, 9800]);
    expect(totals.subtotalCentavos).toBe(14700);
    expect(totals.discountCentavos).toBe(0);
    expect(totals.exactTotalCentavos).toBe(14700);
    expect(totals.payableCentavos).toBe(14700);
    expect(totals.roundingAdjustmentCentavos).toBe(0);
  });

  it('keeps included-only drinks free and supports multiple paid extras', () => {
    const totals = calculateOrderTotals([
      { basePriceCentavos: 4900, extraAddonPricesCentavos: [0, 1500, 1200, 1500], quantity: 1 },
    ]);
    expect(totals.lines[0].unitPriceCentavos).toBe(4900 + 4200);
    expect(totals.subtotalCentavos).toBe(9100);
  });

  it('truncates the final exact total to whole pesos with zero discount', () => {
    // ₱29.50 × 3 = ₱88.50 → payable ₱88.00, adjustment ₱0.50.
    const totals = calculateOrderTotals(
      [{ basePriceCentavos: 2950, extraAddonPricesCentavos: [], quantity: 3 }],
      0,
    );
    expect(totals.exactTotalCentavos).toBe(8850);
    expect(totals.payableCentavos).toBe(8800);
    expect(totals.roundingAdjustmentCentavos).toBe(50);

    // Already-whole totals keep a zero adjustment.
    const whole = calculateOrderTotals([{ basePriceCentavos: 3900, extraAddonPricesCentavos: [1000], quantity: 2 }]);
    expect(whole.payableCentavos).toBe(9800);
    expect(whole.roundingAdjustmentCentavos).toBe(0);

    // .99 boundary floors to the peso below.
    const boundary = calculateOrderTotals([{ basePriceCentavos: 2999, extraAddonPricesCentavos: [], quantity: 1 }]);
    expect(boundary.payableCentavos).toBe(2900);
    expect(boundary.roundingAdjustmentCentavos).toBe(99);
  });

  it('applies a discount before truncation (for Slice 4 reuse)', () => {
    // ₱71.00 with 20% discount: 7100 − 1420 = 5680 → payable 5600, adjustment 80.
    const totals = calculateOrderTotals([{ basePriceCentavos: 7100, extraAddonPricesCentavos: [], quantity: 1 }], 1420);
    expect(totals.exactTotalCentavos).toBe(5680);
    expect(totals.payableCentavos).toBe(5600);
    expect(totals.roundingAdjustmentCentavos).toBe(80);
  });

  it('rejects invalid money inputs instead of computing a wrong total', () => {
    expect(() => calculateOrderTotals([{ basePriceCentavos: -1, extraAddonPricesCentavos: [], quantity: 1 }])).toThrow();
    expect(() => calculateOrderTotals([{ basePriceCentavos: 100, extraAddonPricesCentavos: [-5], quantity: 1 }])).toThrow();
    expect(() => calculateOrderTotals([{ basePriceCentavos: 100, extraAddonPricesCentavos: [], quantity: 0 }])).toThrow();
    expect(() => calculateOrderTotals([{ basePriceCentavos: 100, extraAddonPricesCentavos: [], quantity: 1 }], 101)).toThrow();
  });
});

describe('Senior/PWD discount math in integer centavos', () => {
  it('computes 20% of the subtotal and drops any fractional centavo', () => {
    expect(calculateSeniorPwdDiscount(7100)).toBe(1420);
    expect(calculateSeniorPwdDiscount(0)).toBe(0);
    expect(calculateSeniorPwdDiscount(2999)).toBe(599);
  });

  it('IP4-01: applies the discount first, then truncates to whole pesos (₱71.00 → ₱56.80 → ₱56.00)', () => {
    const totals = calculateOrderTotals(
      [{ basePriceCentavos: 7100, extraAddonPricesCentavos: [], quantity: 1 }],
      calculateSeniorPwdDiscount(7100),
    );
    expect(totals.subtotalCentavos).toBe(7100);
    expect(totals.discountCentavos).toBe(1420);
    expect(totals.exactTotalCentavos).toBe(5680);
    expect(totals.payableCentavos).toBe(5600);
    expect(totals.roundingAdjustmentCentavos).toBe(80);
  });

  it('handles already-whole discounted totals and .99 boundaries', () => {
    const whole = calculateOrderTotals(
      [{ basePriceCentavos: 5000, extraAddonPricesCentavos: [], quantity: 1 }],
      calculateSeniorPwdDiscount(5000),
    );
    expect(whole.exactTotalCentavos).toBe(4000);
    expect(whole.payableCentavos).toBe(4000);
    expect(whole.roundingAdjustmentCentavos).toBe(0);

    // ₱74.99 − floor(20%) ₱14.99 = ₱60.00 exactly.
    const boundary = calculateOrderTotals(
      [{ basePriceCentavos: 7499, extraAddonPricesCentavos: [], quantity: 1 }],
      calculateSeniorPwdDiscount(7499),
    );
    expect(boundary.discountCentavos).toBe(1499);
    expect(boundary.exactTotalCentavos).toBe(6000);
    expect(boundary.payableCentavos).toBe(6000);
    expect(boundary.roundingAdjustmentCentavos).toBe(0);

    // ₱71.99 − floor(20%) ₱14.39 = ₱57.60 → payable ₱57.00, adjustment ₱0.60.
    const cents = calculateOrderTotals(
      [{ basePriceCentavos: 7199, extraAddonPricesCentavos: [], quantity: 1 }],
      calculateSeniorPwdDiscount(7199),
    );
    expect(cents.exactTotalCentavos).toBe(5760);
    expect(cents.payableCentavos).toBe(5700);
    expect(cents.roundingAdjustmentCentavos).toBe(60);
  });
});

describe('discount and manual payment input validation', () => {
  const orderId = ID_A;

  it('accepts optional Senior/PWD ID fields and stores blanks as null', () => {
    const omitted = applyDiscountSchema.safeParse({ orderId });
    expect(omitted.success).toBe(true);
    if (omitted.success) {
      expect(omitted.data.idType).toBeNull();
      expect(omitted.data.idNumber).toBeNull();
    }

    const blank = applyDiscountSchema.safeParse({ orderId, idType: '', idNumber: '   ' });
    expect(blank.success).toBe(true);
    if (blank.success) {
      expect(blank.data.idType).toBeNull();
      expect(blank.data.idNumber).toBeNull();
    }

    const filled = applyDiscountSchema.safeParse({
      orderId,
      idType: 'senior',
      idNumber: '  12-3456-789-0123456  ',
    });
    expect(filled.success).toBe(true);
    if (filled.success) {
      expect(filled.data.idType).toBe('senior');
      expect(filled.data.idNumber).toBe('12-3456-789-0123456');
    }

    const pwd = applyDiscountSchema.safeParse({
      orderId,
      idType: 'pwd',
      idNumber: '12-3456-789-0123456',
    });
    expect(pwd.success).toBe(true);
    if (pwd.success) expect(pwd.data.idType).toBe('pwd');
  });

  it('rejects invalid ID number formats clearly without echoing the value', () => {
    for (const idNumber of [
      'asdasd',
      'A',
      '123-456',
      '1234567890123456',
      '12-3456-789-012345',
      '12-3456-789-01234567',
      '12-3456-789-0123456 x',
      '1-3456-789-0123456',
      '12-345-789-0123456',
      '12-3456-78-0123456',
      '12-3456-789-012345',
      '12 3456 789 0123456',
      '12/3456/789/0123456',
      '12-3456-789-012345a',
    ]) {
      const parsed = applyDiscountSchema.safeParse({ orderId, idNumber });
      expect(parsed.success, idNumber).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).not.toContain(idNumber.trim());
      }
    }
    // Whitespace-only is still blank (allowed), not rejected.
    expect(applyDiscountSchema.safeParse({ orderId, idNumber: '   ' }).success).toBe(true);
  });

  it('rejects invalid ID fields, bad ids, and client-supplied amounts', () => {
    for (const input of [
      { orderId, idType: 'vip' },
      { orderId, idNumber: 'x'.repeat(19) },
      { orderId: 'not-a-uuid' },
      { orderId, amountCentavos: 100 },
      { orderId, discountCentavos: 100 },
    ]) {
      expect(applyDiscountSchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
    }
  });

  it('accepts only Cash/GCash and rejects client-supplied payment amounts', () => {
    expect(markOrderPaidSchema.safeParse({ orderId, method: 'cash' }).success).toBe(true);
    expect(markOrderPaidSchema.safeParse({ orderId, method: 'gcash' }).success).toBe(true);
    for (const input of [
      { orderId, method: 'card' },
      { orderId, method: 'cash', amountCentavos: 100 },
      { orderId: 'not-a-uuid', method: 'cash' },
    ]) {
      expect(markOrderPaidSchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
    }
  });
});

describe('order creation input validation', () => {
  const validItem = {
    productId: ID_A,
    size: 'grande',
    sugarPercent: 50,
    fruitTeaBase: null,
    extraAddonIds: [ID_B],
    note: 'extra ice',
    quantity: 2,
  };
  const validOrder = {
    idempotencyKey: KEY,
    customerFirstName: 'Maria',
    items: [validItem],
  };

  it('accepts a valid order and normalizes blank optional fields', () => {
    const parsed = createOrderSchema.safeParse(validOrder);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.items[0].note).toBe('extra ice');
      expect(parsed.data.items[0].quantity).toBe(2);
    }

    const blank = createOrderSchema.safeParse({
      ...validOrder,
      customerFirstName: '  Maria  ',
      items: [{ ...validItem, fruitTeaBase: undefined, note: '   ', extraAddonIds: [] }],
    });
    expect(blank.success).toBe(true);
    if (blank.success) {
      expect(blank.data.customerFirstName).toBe('Maria');
      expect(blank.data.items[0].fruitTeaBase).toBeNull();
      expect(blank.data.items[0].note).toBeNull();
    }
  });

  it('accepts valid first names with Unicode and punctuation', () => {
    for (const customerFirstName of ['Jo', 'MJ', 'Maria', 'Jo-Ann', 'Ma. Cristina', "D'Angelo", 'Peña']) {
      expect(
        createOrderSchema.safeParse({ ...validOrder, customerFirstName }).success,
        customerFirstName,
      ).toBe(true);
    }
  });

  it('rejects invalid first names (single letter, digits, symbols, over 100 chars)', () => {
    for (const customerFirstName of [
      '',
      '   ',
      'A',
      '1',
      '123',
      'Juan123',
      '@@',
      'A'.repeat(101),
      'Jo@Ann',
      'Jo_Ann',
      'Jo\nAnn',
    ]) {
      expect(
        createOrderSchema.safeParse({ ...validOrder, customerFirstName }).success,
        customerFirstName,
      ).toBe(false);
    }
  });

  it('rejects missing first name, items, or invalid ids', () => {
    for (const customerFirstName of ['', '   ']) {
      expect(createOrderSchema.safeParse({ ...validOrder, customerFirstName }).success, customerFirstName).toBe(false);
    }
    expect(createOrderSchema.safeParse({ ...validOrder, items: [] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ ...validOrder, idempotencyKey: 'not-a-uuid' }).success).toBe(false);
    expect(createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, productId: 'bad' }] }).success).toBe(false);
  });

  it('rejects missing or invalid size, sugar, quantity, and long notes', () => {
    expect(createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, size: 'large' }] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, size: undefined }] }).success).toBe(false);
    for (const sugarPercent of [0, 30, 75.5, '50']) {
      expect(
        createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, sugarPercent }] }).success,
        String(sugarPercent),
      ).toBe(false);
    }
    for (const quantity of [0, -1, 1.5, 100, '2']) {
      expect(
        createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, quantity }] }).success,
        String(quantity),
      ).toBe(false);
    }
    expect(createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, quantity: 99 }] }).success).toBe(true);
    expect(
      createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, note: 'a'.repeat(200) }] }).success,
    ).toBe(true);
    expect(
      createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, note: 'a'.repeat(201) }] }).success,
    ).toBe(false);
  });

  it('rejects duplicate extra add-ons on the same drink and invalid Fruit Tea base values', () => {
    expect(
      createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, extraAddonIds: [ID_B, ID_B] }] }).success,
    ).toBe(false);
    expect(
      createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, fruitTeaBase: 'milk' }] }).success,
    ).toBe(false);
    for (const fruitTeaBase of ['tea_based', 'water_based']) {
      expect(
        createOrderSchema.safeParse({ ...validOrder, items: [{ ...validItem, fruitTeaBase }] }).success,
        fruitTeaBase,
      ).toBe(true);
    }
  });
});

describe('queue fulfillment transitions and roles', () => {
  it('allows only the strict fulfillment status transitions', () => {
    const valid = new Set([
      'placed>paid',
      'placed>cancelled',
      'paid>preparing',
      'preparing>ready',
      'ready>claimed',
    ]);
    const statuses = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
    for (const from of statuses) {
      for (const to of statuses) {
        expect(canTransitionOrderStatus(from, to), `${from}>${to}`).toBe(valid.has(`${from}>${to}`));
      }
    }
  });

  it('maps each queue action to its required previous status and permission matrix', () => {
    for (const action of ORDER_STATUS_ACTIONS) {
      expect(canTransitionOrderStatus(ORDER_STATUS_ACTION_FROM[action], action), action).toBe(true);
      expect(canTransitionOrderStatus('placed', action), `${action} from placed`).toBe(false);
    }
    expect(ORDER_STATUS_ACTION_FROM).toEqual({
      preparing: 'paid',
      ready: 'preparing',
      claimed: 'ready',
    });

    const prepareRoles = ROLES.filter((role) => can(role, 'mark_preparing_ready'));
    expect(prepareRoles.sort()).toEqual(['barista', 'owner']);
    const claimRoles = ROLES.filter((role) => can(role, 'mark_claimed'));
    expect(claimRoles.sort()).toEqual(['cashier', 'manager', 'owner']);
    expect(ROLES.filter((role) => can(role, 'view_queue')).sort()).toEqual([
      'barista',
      'cashier',
      'manager',
      'owner',
    ]);
  });

  it('validates queue status action input strictly', () => {
    for (const status of ORDER_STATUS_ACTIONS) {
      expect(advanceOrderStatusSchema.safeParse({ orderId: ID_A, status }).success, status).toBe(true);
    }
    for (const input of [
      { orderId: ID_A, status: 'placed' },
      { orderId: ID_A, status: 'paid' },
      { orderId: ID_A, status: 'cancelled' },
      { orderId: ID_A, status: 'done' },
      { orderId: ID_A, status: 'preparing', extra: true },
      { orderId: 'not-a-uuid', status: 'preparing' },
      { status: 'preparing' },
    ]) {
      expect(advanceOrderStatusSchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
    }
  });
});
