import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { addOns, categories, includedAddOns, priceRules, products } from '@/db/schema';
import {
  DRINK_SIZES,
  type MenuCatalog,
  type MenuCatalogAddOn,
  type MenuCatalogCategory,
  type MenuCatalogPrice,
  type MenuCatalogProduct,
  type OrderingMenu,
  type ProductSubGroup,
} from './shared';

const SUBGROUP_ORDER: Record<ProductSubGroup, number> = {
  coffee_based: 0,
  cream_based: 1,
};

function bySubGroupThenName(a: { name: string; subGroup: string | null }, b: { name: string; subGroup: string | null }) {
  const aOrder = a.subGroup ? SUBGROUP_ORDER[a.subGroup as ProductSubGroup] + 1 : 0;
  const bOrder = b.subGroup ? SUBGROUP_ORDER[b.subGroup as ProductSubGroup] + 1 : 0;
  return aOrder - bOrder || a.name.localeCompare(b.name);
}

function bySize(a: { size: string }, b: { size: string }) {
  return DRINK_SIZES.indexOf(a.size as (typeof DRINK_SIZES)[number]) - DRINK_SIZES.indexOf(b.size as (typeof DRINK_SIZES)[number]);
}

export async function getMenuCatalog(): Promise<MenuCatalog> {
  const db = getDb();
  const categoryRows = await db
    .select({
      id: categories.id,
      name: categories.name,
      displayOrder: categories.displayOrder,
      isActive: categories.isActive,
    })
    .from(categories)
    .orderBy(asc(categories.displayOrder), asc(categories.name));
  const productRows = await db
    .select({
      id: products.id,
      categoryId: products.categoryId,
      name: products.name,
      subGroup: products.subGroup,
      isActive: products.isActive,
    })
    .from(products)
    .orderBy(asc(products.name));
  const priceRows = await db
    .select({
      id: priceRules.id,
      categoryId: priceRules.categoryId,
      size: priceRules.size,
      priceCentavos: priceRules.priceCentavos,
    })
    .from(priceRules);
  const addOnRows = await db
    .select({
      id: addOns.id,
      name: addOns.name,
      priceCentavos: addOns.priceCentavos,
      isExtra: addOns.isExtra,
      isActive: addOns.isActive,
    })
    .from(addOns)
    .orderBy(asc(addOns.name));
  const includedRows = await db
    .select({ categoryId: includedAddOns.categoryId, addonId: includedAddOns.addonId })
    .from(includedAddOns);

  const productsByCategory = new Map<string, MenuCatalogProduct[]>();
  for (const row of productRows) {
    const list = productsByCategory.get(row.categoryId) ?? [];
    list.push({ id: row.id, name: row.name, subGroup: row.subGroup, isActive: row.isActive });
    productsByCategory.set(row.categoryId, list);
  }
  const pricesByCategory = new Map<string, MenuCatalogPrice[]>();
  for (const row of priceRows) {
    const list = pricesByCategory.get(row.categoryId) ?? [];
    list.push({ id: row.id, size: row.size, priceCentavos: row.priceCentavos });
    pricesByCategory.set(row.categoryId, list);
  }
  const includedByCategory = new Map(includedRows.map((row) => [row.categoryId, row.addonId]));

  const resultCategories: MenuCatalogCategory[] = categoryRows.map((category) => ({
    ...category,
    prices: (pricesByCategory.get(category.id) ?? []).sort(bySize),
    products: (productsByCategory.get(category.id) ?? []).sort(bySubGroupThenName),
    includedAddOnId: includedByCategory.get(category.id) ?? null,
  }));
  const resultAddOns: MenuCatalogAddOn[] = addOnRows;

  return { categories: resultCategories, addOns: resultAddOns };
}

// Callers must require the take_order permission before using this read model.
// Returns only active categories, flavors, price rules, included add-ons, and paid extra add-ons.
export async function getOrderingMenu(): Promise<OrderingMenu> {
  const db = getDb();
  const categoryRows = await db
    .select({ id: categories.id, name: categories.name, displayOrder: categories.displayOrder })
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(asc(categories.displayOrder), asc(categories.name));
  const productRows = await db
    .select({
      id: products.id,
      categoryId: products.categoryId,
      name: products.name,
      subGroup: products.subGroup,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .where(and(eq(products.isActive, true), eq(categories.isActive, true)));
  const priceRows = await db
    .select({
      categoryId: priceRules.categoryId,
      size: priceRules.size,
      priceCentavos: priceRules.priceCentavos,
    })
    .from(priceRules)
    .innerJoin(categories, eq(priceRules.categoryId, categories.id))
    .where(eq(categories.isActive, true));
  const includedRows = await db
    .select({ categoryId: includedAddOns.categoryId, id: addOns.id, name: addOns.name })
    .from(includedAddOns)
    .innerJoin(addOns, eq(includedAddOns.addonId, addOns.id))
    .innerJoin(categories, eq(includedAddOns.categoryId, categories.id))
    .where(and(eq(addOns.isActive, true), eq(categories.isActive, true)));
  const extraRows = await db
    .select({ id: addOns.id, name: addOns.name, priceCentavos: addOns.priceCentavos })
    .from(addOns)
    .where(and(eq(addOns.isActive, true), eq(addOns.isExtra, true)))
    .orderBy(asc(addOns.name));

  const productsByCategory = new Map<string, OrderingMenu['categories'][number]['products']>();
  for (const row of productRows) {
    const list = productsByCategory.get(row.categoryId) ?? [];
    list.push({ id: row.id, name: row.name, subGroup: row.subGroup });
    productsByCategory.set(row.categoryId, list);
  }
  const pricesByCategory = new Map<string, OrderingMenu['categories'][number]['prices']>();
  for (const row of priceRows) {
    const list = pricesByCategory.get(row.categoryId) ?? [];
    list.push({ size: row.size, priceCentavos: row.priceCentavos });
    pricesByCategory.set(row.categoryId, list);
  }
  const includedByCategory = new Map(includedRows.map((row) => [row.categoryId, { id: row.id, name: row.name }]));

  return {
    categories: categoryRows.map((category) => ({
      ...category,
      prices: (pricesByCategory.get(category.id) ?? []).sort(bySize),
      products: (productsByCategory.get(category.id) ?? []).sort(bySubGroupThenName),
      includedAddOn: includedByCategory.get(category.id) ?? null,
    })),
    extraAddOns: extraRows,
  };
}
