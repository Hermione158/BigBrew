import { describe, expect, it } from 'vitest';
import { calculateOrderTotals } from '@/lib/ordering/pricing';
import { createOrderSchema } from '@/lib/validation';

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
