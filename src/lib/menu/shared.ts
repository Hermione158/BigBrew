export const PRODUCT_SUBGROUPS = ['coffee_based', 'cream_based'] as const;
export type ProductSubGroup = (typeof PRODUCT_SUBGROUPS)[number];

export const DRINK_SIZES = ['medio', 'grande'] as const;
export type DrinkSize = (typeof DRINK_SIZES)[number];

export const SUBGROUP_LABELS: Record<ProductSubGroup, string> = {
  coffee_based: 'Coffee-Based',
  cream_based: 'Cream-Based',
};

export const SIZE_LABELS: Record<DrinkSize, string> = {
  medio: 'Medio',
  grande: 'Grande',
};

// Database integer maximum, so prices fit the integer centavos columns.
export const MAX_PRICE_CENTAVOS = 2_147_483_647;

// Parse peso text such as "39" or "39.50" into integer centavos without floating point.
export function parsePesosToCentavos(input: string): number | null {
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const pesos = Number(match[1]);
  const cents = match[2] ? Number(match[2].padEnd(2, '0')) : 0;
  const centavos = pesos * 100 + cents;
  return Number.isSafeInteger(centavos) && centavos <= MAX_PRICE_CENTAVOS ? centavos : null;
}

export function formatPesos(centavos: number): string {
  const sign = centavos < 0 ? '-' : '';
  const absolute = Math.abs(centavos);
  return `${sign}₱${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function centavosToPesoInput(centavos: number): string {
  const absolute = Math.abs(centavos);
  return `${centavos < 0 ? '-' : ''}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export type MenuCatalogPrice = {
  id: string;
  size: DrinkSize;
  priceCentavos: number;
};

export type MenuCatalogProduct = {
  id: string;
  name: string;
  subGroup: ProductSubGroup | null;
  isActive: boolean;
};

export type MenuCatalogAddOn = {
  id: string;
  name: string;
  priceCentavos: number;
  isExtra: boolean;
  isActive: boolean;
};

export type MenuCatalogCategory = {
  id: string;
  name: string;
  displayOrder: number;
  isActive: boolean;
  prices: MenuCatalogPrice[];
  products: MenuCatalogProduct[];
  includedAddOnId: string | null;
};

export type MenuCatalog = {
  categories: MenuCatalogCategory[];
  addOns: MenuCatalogAddOn[];
};

export type OrderingMenu = {
  categories: Array<{
    id: string;
    name: string;
    displayOrder: number;
    prices: Array<{ size: DrinkSize; priceCentavos: number }>;
    products: Array<{ id: string; name: string; subGroup: ProductSubGroup | null }>;
    includedAddOn: { id: string; name: string } | null;
  }>;
  extraAddOns: Array<{ id: string; name: string; priceCentavos: number }>;
};
