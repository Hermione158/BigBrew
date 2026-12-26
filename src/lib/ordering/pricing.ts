export type PricingLineInput = {
  basePriceCentavos: number;
  extraAddonPricesCentavos: readonly number[];
  quantity: number;
};

export type PricingLine = {
  basePriceCentavos: number;
  unitPriceCentavos: number;
  lineTotalCentavos: number;
  quantity: number;
};

export type OrderTotals = {
  lines: PricingLine[];
  subtotalCentavos: number;
  discountCentavos: number;
  exactTotalCentavos: number;
  payableCentavos: number;
  roundingAdjustmentCentavos: number;
};

function assertNonNegativeInt(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
}

// Integer-centavo math only. Discount applies first, then the final total is truncated to whole pesos.
// Slice 4 passes the 20% Senior/PWD discount here; Slice 3 always uses discount 0.
export function calculateOrderTotals(
  lineInputs: readonly PricingLineInput[],
  discountCentavos = 0,
): OrderTotals {
  assertNonNegativeInt(discountCentavos, 'discountCentavos');

  const lines = lineInputs.map((input, index) => {
    assertNonNegativeInt(input.basePriceCentavos, `line ${index + 1} base price`);
    assertNonNegativeInt(input.quantity, `line ${index + 1} quantity`);
    if (input.quantity < 1) throw new Error(`line ${index + 1} quantity must be at least 1.`);
    let extraTotal = 0;
    for (const price of input.extraAddonPricesCentavos) {
      assertNonNegativeInt(price, `line ${index + 1} add-on price`);
      extraTotal += price;
    }
    const unitPriceCentavos = input.basePriceCentavos + extraTotal;
    return {
      basePriceCentavos: input.basePriceCentavos,
      unitPriceCentavos,
      quantity: input.quantity,
      lineTotalCentavos: unitPriceCentavos * input.quantity,
    };
  });

  const subtotalCentavos = lines.reduce((sum, line) => sum + line.lineTotalCentavos, 0);
  if (discountCentavos > subtotalCentavos) {
    throw new Error('discountCentavos cannot exceed subtotalCentavos.');
  }
  const exactTotalCentavos = subtotalCentavos - discountCentavos;
  const payableCentavos = Math.floor(exactTotalCentavos / 100) * 100;
  const roundingAdjustmentCentavos = exactTotalCentavos - payableCentavos;

  return {
    lines,
    subtotalCentavos,
    discountCentavos,
    exactTotalCentavos,
    payableCentavos,
    roundingAdjustmentCentavos,
  };
}
