import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from './schema';
import { addOns, categories, includedAddOns, priceRules, products } from './schema';
import type { DrinkSize, ProductSubGroup } from '@/lib/menu/shared';

type SeedCategory = {
  name: string;
  displayOrder: number;
  priceCentavos: Record<DrinkSize, number>;
  includedAddOn: string;
  products: Array<{ name: string; subGroup?: ProductSubGroup }>;
};

type SeedAddOn = {
  name: string;
  priceCentavos: number;
  isExtra: boolean;
};

// Owner-confirmed baseline from docs/specifications/menu-and-ordering.md §7 (Red Velvet and Crush Oreo confirmed 2026-12-26).
// Whipped Cream is included-only for Praf; the other 8 add-ons are paid extras (ADR-008).
export const MENU_SEED: { categories: SeedCategory[]; addOns: SeedAddOn[] } = {
  categories: [
    {
      name: 'Milk Tea',
      displayOrder: 1,
      priceCentavos: { medio: 2900, grande: 3900 },
      includedAddOn: 'Pearl',
      products: [
        { name: 'Cookies & Cream' },
        { name: 'Choco Kisses' },
        { name: 'Chocolate' },
        { name: 'Caramel Macchiato' },
        { name: 'Red Velvet' },
        { name: 'Okinawa' },
        { name: 'Winter Melon' },
        { name: 'Taro' },
        { name: 'Matcha' },
        { name: 'Salted Caramel' },
        { name: 'Dark Choco' },
        { name: 'Strawberry' },
      ],
    },
    {
      name: 'Praf',
      displayOrder: 2,
      priceCentavos: { medio: 4900, grande: 5900 },
      includedAddOn: 'Whipped Cream',
      products: [
        { name: 'Caramel Macchiato', subGroup: 'coffee_based' },
        { name: 'Coffee Jelly', subGroup: 'coffee_based' },
        { name: 'Mocha', subGroup: 'coffee_based' },
        { name: 'Vanilla Coffee', subGroup: 'coffee_based' },
        { name: 'Spanish Latte', subGroup: 'coffee_based' },
        { name: 'Cookies & Cream', subGroup: 'cream_based' },
        { name: 'Cheesecake', subGroup: 'cream_based' },
        { name: 'Chocolate', subGroup: 'cream_based' },
        { name: 'Choco Hazelnut', subGroup: 'cream_based' },
        { name: 'Matcha', subGroup: 'cream_based' },
        { name: 'Strawberry', subGroup: 'cream_based' },
        { name: 'Creamy Avocado', subGroup: 'cream_based' },
      ],
    },
    {
      name: 'Fruit Tea',
      displayOrder: 3,
      priceCentavos: { medio: 2900, grande: 3900 },
      includedAddOn: 'Crystal',
      products: [
        { name: 'Lychee' },
        { name: 'Lemon' },
        { name: 'Blueberry' },
        { name: 'Green Apple' },
        { name: 'Strawberry' },
        { name: 'Kiwi' },
        { name: 'Mango' },
        { name: 'Honey Peach' },
      ],
    },
    {
      name: 'Ice Coffee',
      displayOrder: 4,
      priceCentavos: { medio: 2900, grande: 3900 },
      includedAddOn: 'Cream Puff',
      products: [
        { name: 'Kape Brusko' },
        { name: 'Kape Moca' },
        { name: 'Kape Vanilla' },
        { name: 'Kape Caramel' },
        { name: 'Kape Fudge' },
        { name: 'Kape Matcha' },
        { name: 'Kape Spanish Latte' },
      ],
    },
    {
      name: 'HotBrew',
      displayOrder: 5,
      priceCentavos: { medio: 2900, grande: 3900 },
      includedAddOn: 'Cream Puff',
      products: [
        { name: 'Hot Brusko' },
        { name: 'Hot Moca' },
        { name: 'Hot Matcha' },
        { name: 'Hot Caramel' },
        { name: 'Hot Kokoa' },
        { name: 'Hot Spanish' },
        { name: 'Hot Vietnamese' },
      ],
    },
  ],
  addOns: [
    { name: 'Pearl', priceCentavos: 1000, isExtra: true },
    { name: 'Crystal', priceCentavos: 1000, isExtra: true },
    { name: 'Cream Cheese', priceCentavos: 1500, isExtra: true },
    { name: 'Crush Oreo', priceCentavos: 1500, isExtra: true },
    { name: 'Coffee Jelly', priceCentavos: 1500, isExtra: true },
    { name: 'Brown Sugar Jelly', priceCentavos: 1500, isExtra: true },
    { name: 'Cheesecake', priceCentavos: 1200, isExtra: true },
    { name: 'Cream Puff', priceCentavos: 1200, isExtra: true },
    { name: 'Whipped Cream', priceCentavos: 0, isExtra: false },
  ],
};

export type MenuSeedCounts = {
  categories: number;
  products: number;
  priceRules: number;
  addOns: number;
  includedAddOns: number;
};

// Fills only missing baseline rows. Existing rows are never overwritten, so later Owner/Manager edits survive reruns.
export async function seedMenu(
  db: PostgresJsDatabase<typeof schema>,
): Promise<MenuSeedCounts> {
  return db.transaction(async (tx) => {
    const inserted: MenuSeedCounts = {
      categories: 0,
      products: 0,
      priceRules: 0,
      addOns: 0,
      includedAddOns: 0,
    };

    const categoryIds = new Map<string, string>();
    for (const category of MENU_SEED.categories) {
      const [created] = await tx
        .insert(categories)
        .values({ name: category.name, displayOrder: category.displayOrder })
        .onConflictDoNothing()
        .returning({ id: categories.id });
      let id = created?.id;
      if (id) {
        inserted.categories++;
      } else {
        const [existing] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.name, category.name))
          .limit(1);
        id = existing.id;
      }
      categoryIds.set(category.name, id);

      for (const product of category.products) {
        const rows = await tx
          .insert(products)
          .values({
            categoryId: id,
            name: product.name,
            subGroup: product.subGroup ?? null,
          })
          .onConflictDoNothing()
          .returning({ id: products.id });
        inserted.products += rows.length;
      }

      for (const size of ['medio', 'grande'] as const) {
        const rows = await tx
          .insert(priceRules)
          .values({ categoryId: id, size, priceCentavos: category.priceCentavos[size] })
          .onConflictDoNothing()
          .returning({ id: priceRules.id });
        inserted.priceRules += rows.length;
      }
    }

    const addOnIds = new Map<string, string>();
    for (const addOn of MENU_SEED.addOns) {
      const [created] = await tx
        .insert(addOns)
        .values({
          name: addOn.name,
          priceCentavos: addOn.priceCentavos,
          isExtra: addOn.isExtra,
        })
        .onConflictDoNothing()
        .returning({ id: addOns.id });
      let id = created?.id;
      if (id) {
        inserted.addOns++;
      } else {
        const [existing] = await tx
          .select({ id: addOns.id })
          .from(addOns)
          .where(eq(addOns.name, addOn.name))
          .limit(1);
        id = existing.id;
      }
      addOnIds.set(addOn.name, id);
    }

    for (const category of MENU_SEED.categories) {
      const categoryId = categoryIds.get(category.name)!;
      const addonId = addOnIds.get(category.includedAddOn)!;
      const rows = await tx
        .insert(includedAddOns)
        .values({ categoryId, addonId })
        .onConflictDoNothing()
        .returning({ categoryId: includedAddOns.categoryId });
      inserted.includedAddOns += rows.length;
    }

    return inserted;
  });
}
