import { randomUUID } from 'node:crypto';
import { and, eq, inArray, or } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createAddOn,
  createProduct,
  setIncludedAddOn,
  updateAddOn,
  updateCategory,
  updatePrice,
  updateProduct,
} from '@/app/(app)/menu/actions';
import { createDb } from '@/db/client';
import { addOns, auditLogs, categories, includedAddOns, priceRules, products, users } from '@/db/schema';
import { seedMenu } from '@/db/seed-menu';
import { getMenuCatalog, getOrderingMenu } from '@/lib/menu/catalog';

const mockAuth = vi.hoisted(() => ({ user: null as { id: string } | null }));
const auditControl = vi.hoisted(() => ({ failNext: false }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () =>
        mockAuth.user
          ? { data: { user: mockAuth.user }, error: null }
          : { data: { user: null }, error: new Error('AuthSessionMissingError') },
    },
  }),
}));
vi.mock('@/db/audit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/audit')>();
  return {
    ...actual,
    writeAudit: async (...args: Parameters<typeof actual.writeAudit>) => {
      if (auditControl.failNext) {
        auditControl.failNext = false;
        throw new Error('forced audit failure');
      }
      return actual.writeAudit(...args);
    },
  };
});

const hasEnv = Boolean(
  process.env.DATABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    process.env.SUPABASE_SECRET_KEY,
);

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

const BASELINE: Record<
  string,
  { flavors: number; prices: { medio: number; grande: number }; included: string; coffee?: number; cream?: number }
> = {
  'Milk Tea': { flavors: 12, prices: { medio: 2900, grande: 3900 }, included: 'Pearl' },
  Praf: { flavors: 12, prices: { medio: 4900, grande: 5900 }, included: 'Whipped Cream', coffee: 5, cream: 7 },
  'Fruit Tea': { flavors: 8, prices: { medio: 2900, grande: 3900 }, included: 'Crystal' },
  'Ice Coffee': { flavors: 7, prices: { medio: 2900, grande: 3900 }, included: 'Cream Puff' },
  HotBrew: { flavors: 7, prices: { medio: 2900, grande: 3900 }, included: 'Cream Puff' },
};

const PAID_EXTRAS: Record<string, number> = {
  Pearl: 1000,
  Crystal: 1000,
  'Cream Cheese': 1500,
  'Crush Oreo': 1500,
  'Coffee Jelly': 1500,
  'Brown Sugar Jelly': 1500,
  Cheesecake: 1200,
  'Cream Puff': 1200,
};

describe.skipIf(!hasEnv)('menu catalog and management on the development Supabase project', () => {
  let client: ReturnType<typeof createDb>['client'];
  let db: ReturnType<typeof createDb>['db'];
  const runId = randomUUID().slice(0, 8);
  let managerId = '';
  let cashierId = '';
  let baristaId = '';
  let testCategoryId = '';
  let inactiveCategoryId = '';
  let testMedioId = '';
  let testGrandeId = '';
  let testActiveProductId = '';
  let testHiddenProductId = '';
  let testInactiveCategoryProductId = '';
  let addonAId = '';
  let addonBId = '';
  let hiddenAddonId = '';
  let createdProductId = '';
  let createdAddonId = '';
  const actorIds: string[] = [];
  const categoryIds: string[] = [];
  const priceIds: string[] = [];
  const productIds: string[] = [];
  const addonIds: string[] = [];
  const productNames = [
    `Test Active Flavor ${runId}`,
    `Test Hidden Flavor ${runId}`,
    `Test Inactive Cat Flavor ${runId}`,
    `Test Added Flavor ${runId}`,
    `Test Renamed Flavor ${runId}`,
    `Test Praf Missing Subgroup ${runId}`,
  ];

  function asActor(id: string | null) {
    mockAuth.user = id ? { id } : null;
  }

  async function auditRow(action: string, entityId: string) {
    const [row] = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, action), eq(auditLogs.entityId, entityId)))
      .limit(1);
    return row;
  }

  beforeAll(async () => {
    ({ client, db } = createDb(process.env.DATABASE_URL!));
    await seedMenu(db);

    managerId = randomUUID();
    cashierId = randomUUID();
    baristaId = randomUUID();
    actorIds.push(managerId, cashierId, baristaId);
    await db.insert(users).values([
      {
        id: managerId,
        name: 'Menu Manager',
        email: `menu-manager-${runId}@example.invalid`,
        role: 'manager',
        isActive: true,
        mustChangePassword: false,
      },
      {
        id: cashierId,
        name: 'Menu Cashier',
        email: `menu-cashier-${runId}@example.invalid`,
        role: 'cashier',
        isActive: true,
        mustChangePassword: false,
      },
      {
        id: baristaId,
        name: 'Menu Barista',
        email: `menu-barista-${runId}@example.invalid`,
        role: 'barista',
        isActive: true,
        mustChangePassword: false,
      },
    ]);

    const [category] = await db
      .insert(categories)
      .values({ name: `Test Category ${runId}`, displayOrder: 500 })
      .returning({ id: categories.id });
    const [inactiveCategory] = await db
      .insert(categories)
      .values({ name: `Test Inactive Category ${runId}`, displayOrder: 501, isActive: false })
      .returning({ id: categories.id });
    testCategoryId = category.id;
    inactiveCategoryId = inactiveCategory.id;
    categoryIds.push(testCategoryId, inactiveCategoryId);

    const prices = await db
      .insert(priceRules)
      .values([
        { categoryId: testCategoryId, size: 'medio', priceCentavos: 2900 },
        { categoryId: testCategoryId, size: 'grande', priceCentavos: 3900 },
      ])
      .returning({ id: priceRules.id, size: priceRules.size });
    testMedioId = prices.find((p) => p.size === 'medio')!.id;
    testGrandeId = prices.find((p) => p.size === 'grande')!.id;
    priceIds.push(testMedioId, testGrandeId);

    const insertedProducts = await db
      .insert(products)
      .values([
        { categoryId: testCategoryId, name: `Test Active Flavor ${runId}`, isActive: true },
        { categoryId: testCategoryId, name: `Test Hidden Flavor ${runId}`, isActive: false },
        { categoryId: inactiveCategoryId, name: `Test Inactive Cat Flavor ${runId}`, isActive: true },
      ])
      .returning({ id: products.id, name: products.name });
    testActiveProductId = insertedProducts.find((p) => p.name === `Test Active Flavor ${runId}`)!.id;
    testHiddenProductId = insertedProducts.find((p) => p.name === `Test Hidden Flavor ${runId}`)!.id;
    testInactiveCategoryProductId = insertedProducts.find(
      (p) => p.name === `Test Inactive Cat Flavor ${runId}`,
    )!.id;
    productIds.push(testActiveProductId, testHiddenProductId, testInactiveCategoryProductId);

    const insertedAddons = await db
      .insert(addOns)
      .values([
        { name: `Test Addon A ${runId}`, priceCentavos: 500, isExtra: true },
        { name: `Test Addon B ${runId}`, priceCentavos: 700, isExtra: true },
        { name: `Test Addon Hidden ${runId}`, priceCentavos: 900, isExtra: true, isActive: false },
      ])
      .returning({ id: addOns.id, name: addOns.name });
    addonAId = insertedAddons.find((a) => a.name === `Test Addon A ${runId}`)!.id;
    addonBId = insertedAddons.find((a) => a.name === `Test Addon B ${runId}`)!.id;
    hiddenAddonId = insertedAddons.find((a) => a.name === `Test Addon Hidden ${runId}`)!.id;
    addonIds.push(addonAId, addonBId, hiddenAddonId);

    await db.insert(includedAddOns).values({ categoryId: testCategoryId, addonId: addonAId });
  });

  afterAll(async () => {
    if (!db) return;
    const entityIds = [...actorIds, ...categoryIds, ...priceIds, ...productIds, ...addonIds, createdProductId, createdAddonId].filter(
      Boolean,
    );
    await db
      .delete(auditLogs)
      .where(or(inArray(auditLogs.actorId, actorIds), inArray(auditLogs.entityId, entityIds)));
    await db
      .delete(includedAddOns)
      .where(or(inArray(includedAddOns.categoryId, categoryIds), inArray(includedAddOns.addonId, addonIds)));
    await db.delete(priceRules).where(inArray(priceRules.categoryId, categoryIds));
    await db
      .delete(products)
      .where(or(inArray(products.categoryId, categoryIds), inArray(products.name, productNames)));
    await db.delete(addOns).where(inArray(addOns.id, addonIds));
    await db.delete(categories).where(inArray(categories.id, categoryIds));
    await db.delete(users).where(inArray(users.id, actorIds));
    await client.end({ timeout: 2 });
  });

  it('IP2-01: seeds the confirmed 5 categories, 46 flavors, 2 sizes, 8 paid extras + included-only Whipped Cream, and 5 inclusions', async () => {
    const baselineCategories = await db
      .select()
      .from(categories)
      .where(inArray(categories.name, Object.keys(BASELINE)));
    expect(baselineCategories).toHaveLength(5);

    for (const [name, expected] of Object.entries(BASELINE)) {
      const category = baselineCategories.find((c) => c.name === name)!;
      expect(category, name).toBeDefined();
      expect(category.isActive, name).toBe(true);

      const flavors = await db.select().from(products).where(eq(products.categoryId, category.id));
      expect(flavors, name).toHaveLength(expected.flavors);
      if (expected.coffee !== undefined) {
        expect(flavors.filter((p) => p.subGroup === 'coffee_based')).toHaveLength(expected.coffee);
        expect(flavors.filter((p) => p.subGroup === 'cream_based')).toHaveLength(expected.cream!);
      } else {
        expect(flavors.every((p) => p.subGroup === null), name).toBe(true);
      }

      const prices = await db
        .select({ size: priceRules.size, priceCentavos: priceRules.priceCentavos })
        .from(priceRules)
        .where(eq(priceRules.categoryId, category.id));
      expect(Object.fromEntries(prices.map((p) => [p.size, p.priceCentavos])), name).toEqual(expected.prices);

      const [included] = await db
        .select({ name: addOns.name })
        .from(includedAddOns)
        .innerJoin(addOns, eq(includedAddOns.addonId, addOns.id))
        .where(eq(includedAddOns.categoryId, category.id));
      expect(included?.name, name).toBe(expected.included);
    }

    const totalFlavors = await db
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.categoryId, baselineCategories.map((c) => c.id)));
    expect(totalFlavors).toHaveLength(46);

    const milkTea = baselineCategories.find((c) => c.name === 'Milk Tea')!;
    const milkFlavors = await db
      .select({ name: products.name })
      .from(products)
      .where(eq(products.categoryId, milkTea.id));
    const milkNames = milkFlavors.map((p) => p.name);
    expect(milkNames).toContain('Red Velvet');
    expect(milkNames).not.toContain('Rev Velvet');

    const baselineAddons = await db
      .select()
      .from(addOns)
      .where(inArray(addOns.name, [...Object.keys(PAID_EXTRAS), 'Whipped Cream']));
    expect(baselineAddons).toHaveLength(9);
    expect(baselineAddons.every((a) => a.isActive)).toBe(true);

    const paidExtras = baselineAddons.filter((a) => a.isExtra);
    expect(paidExtras).toHaveLength(8);
    for (const [name, price] of Object.entries(PAID_EXTRAS)) {
      const addon = paidExtras.find((a) => a.name === name);
      expect(addon, name).toBeDefined();
      expect(addon!.priceCentavos, name).toBe(price);
    }
    const whippedCream = baselineAddons.find((a) => a.name === 'Whipped Cream')!;
    expect(whippedCream.isExtra).toBe(false);
    expect(whippedCream.priceCentavos).toBe(0);

    const secondSeed = await seedMenu(db);
    expect(secondSeed).toEqual({
      categories: 0,
      products: 0,
      priceRules: 0,
      addOns: 0,
      includedAddOns: 0,
    });
  });

  it('IP2-03: keeps same-named flavors/add-ons distinct and enforces unique constraints and the included-add-on PK', async () => {
    const caramel = await db
      .select({ categoryId: products.categoryId })
      .from(products)
      .where(eq(products.name, 'Caramel Macchiato'));
    expect(new Set(caramel.map((row) => row.categoryId)).size).toBe(2);

    const [cheesecakeFlavor] = await db.select().from(products).where(eq(products.name, 'Cheesecake')).limit(1);
    const [cheesecakeAddon] = await db.select().from(addOns).where(eq(addOns.name, 'Cheesecake')).limit(1);
    expect(cheesecakeFlavor).toBeDefined();
    expect(cheesecakeAddon).toBeDefined();
    expect(cheesecakeFlavor.id).not.toBe(cheesecakeAddon.id);

    await expect(
      db.insert(products).values({ categoryId: testCategoryId, name: `Test Active Flavor ${runId}` }),
    ).rejects.toThrow();
    await expect(
      db.insert(priceRules).values({ categoryId: testCategoryId, size: 'medio', priceCentavos: 100 }),
    ).rejects.toThrow();
    await expect(
      db.insert(addOns).values({ name: `Test Addon A ${runId}`, priceCentavos: 100 }),
    ).rejects.toThrow();
    await expect(
      db.insert(includedAddOns).values({ categoryId: testCategoryId, addonId: addonBId }),
    ).rejects.toThrow();
  });

  it('IP2-04: ordering read returns only active categories, flavors, add-ons, and included add-ons', async () => {
    const menu = await getOrderingMenu();
    expect(menu.categories.map((c) => c.id)).not.toContain(inactiveCategoryId);

    const testCategory = menu.categories.find((c) => c.id === testCategoryId);
    expect(testCategory).toBeDefined();
    expect(testCategory?.products).toEqual([{ id: testActiveProductId, name: `Test Active Flavor ${runId}`, subGroup: null }]);
    expect(testCategory?.prices).toEqual([
      { size: 'medio', priceCentavos: 2900 },
      { size: 'grande', priceCentavos: 3900 },
    ]);
    expect(testCategory?.includedAddOn).toEqual({ id: addonAId, name: `Test Addon A ${runId}` });

    expect(menu.extraAddOns.map((a) => a.id)).toContain(addonAId);
    expect(menu.extraAddOns.map((a) => a.id)).toContain(addonBId);
    expect(menu.extraAddOns.map((a) => a.id)).not.toContain(hiddenAddonId);
    expect(menu.extraAddOns.some((a) => a.name === 'Whipped Cream')).toBe(false);
  });

  it('IP2-02: Manager edits a price and gets a before/after audit; audit failure rolls the price back', async () => {
    asActor(managerId);
    const state = await updatePrice({}, form({ priceRuleId: testMedioId, price: '31.50' }));
    expect(state.error).toBeUndefined();
    expect(state.success).toBe('Price updated.');

    const [price] = await db.select().from(priceRules).where(eq(priceRules.id, testMedioId));
    expect(price.priceCentavos).toBe(3150);
    const audit = await auditRow('menu.price_changed', testMedioId);
    expect(audit?.actorId).toBe(managerId);
    expect(audit?.beforeData).toEqual({ category_id: testCategoryId, size: 'medio', price_centavos: 2900 });
    expect(audit?.afterData).toEqual({ category_id: testCategoryId, size: 'medio', price_centavos: 3150 });

    auditControl.failNext = true;
    const failed = await updatePrice({}, form({ priceRuleId: testMedioId, price: '35.00' }));
    expect(failed.error).toBe('Could not update the price. Try again.');
    const [afterFailure] = await db.select().from(priceRules).where(eq(priceRules.id, testMedioId));
    expect(afterFailure.priceCentavos).toBe(3150);
    const audits = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, testMedioId), eq(auditLogs.action, 'menu.price_changed')));
    expect(audits).toHaveLength(1);
  });

  it('adds/edits flavors, enforces Praf sub-groups and unique names, audits, and hides inactive flavors', async () => {
    asActor(managerId);
    const addedName = `Test Added Flavor ${runId}`;
    let state = await createProduct(
      {},
      form({ categoryId: testCategoryId, name: addedName, isActive: 'on' }),
    );
    expect(state.success).toBe('Flavor added.');
    const [created] = await db
      .select()
      .from(products)
      .where(and(eq(products.categoryId, testCategoryId), eq(products.name, addedName)));
    expect(created).toBeDefined();
    createdProductId = created.id;
    productIds.push(createdProductId);
    expect(created.subGroup).toBeNull();
    expect((await auditRow('menu.product_created', created.id))?.afterData).toEqual({
      category_id: testCategoryId,
      name: addedName,
      sub_group: null,
      is_active: true,
    });

    state = await createProduct({}, form({ categoryId: testCategoryId, name: addedName, isActive: 'on' }));
    expect(state.error).toBe('A flavor with that name already exists in this category.');

    const renamed = `Test Renamed Flavor ${runId}`;
    state = await updateProduct({}, form({ productId: created.id, name: renamed }));
    expect(state.success).toBe('Flavor updated.');
    const [updated] = await db.select().from(products).where(eq(products.id, created.id));
    expect(updated.name).toBe(renamed);
    expect(updated.isActive).toBe(false);
    const updateAudit = await auditRow('menu.product_updated', created.id);
    expect(updateAudit?.beforeData).toMatchObject({ name: addedName, is_active: true });
    expect(updateAudit?.afterData).toMatchObject({ name: renamed, is_active: false });

    const ordering = await getOrderingMenu();
    const testCategory = ordering.categories.find((c) => c.id === testCategoryId)!;
    expect(testCategory.products.map((p) => p.id)).not.toContain(created.id);

    const praf = (await db.select().from(categories).where(eq(categories.name, 'Praf')).limit(1))[0];
    state = await createProduct(
      {},
      form({ categoryId: praf.id, name: `Test Praf Missing Subgroup ${runId}`, isActive: 'on' }),
    );
    expect(state.error).toBe('Select Coffee-Based or Cream-Based for Praf.');
    const notCreated = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.name, `Test Praf Missing Subgroup ${runId}`));
    expect(notCreated).toHaveLength(0);
  });

  it('adds/edits add-ons, audits before/after, and hides inactive or included-only add-ons from paid extras', async () => {
    asActor(managerId);
    const addedName = `Test Paid Extra ${runId}`;
    let state = await createAddOn(
      {},
      form({ name: addedName, price: '12.50', isExtra: 'on', isActive: 'on' }),
    );
    expect(state.success).toBe('Add-on added.');
    const [created] = await db.select().from(addOns).where(eq(addOns.name, addedName));
    expect(created).toBeDefined();
    createdAddonId = created.id;
    addonIds.push(createdAddonId);
    expect(created.priceCentavos).toBe(1250);
    expect(created.isExtra).toBe(true);
    expect((await auditRow('menu.addon_created', created.id))?.afterData).toEqual({
      name: addedName,
      price_centavos: 1250,
      is_extra: true,
      is_active: true,
    });

    state = await createAddOn({}, form({ name: addedName, price: '12.50', isExtra: 'on', isActive: 'on' }));
    expect(state.error).toBe('An add-on with that name already exists.');

    const renamed = `Test Renamed Extra ${runId}`;
    state = await updateAddOn({}, form({ addOnId: created.id, name: renamed, price: '13.00' }));
    expect(state.success).toBe('Add-on updated.');
    const [updated] = await db.select().from(addOns).where(eq(addOns.id, created.id));
    expect(updated.name).toBe(renamed);
    expect(updated.priceCentavos).toBe(1300);
    expect(updated.isExtra).toBe(false);
    expect(updated.isActive).toBe(false);
    const audit = await auditRow('menu.addon_updated', created.id);
    expect(audit?.beforeData).toMatchObject({ name: addedName, price_centavos: 1250, is_extra: true, is_active: true });
    expect(audit?.afterData).toMatchObject({ name: renamed, price_centavos: 1300, is_extra: false, is_active: false });

    const extras = (await getOrderingMenu()).extraAddOns;
    expect(extras.map((a) => a.id)).not.toContain(created.id);
  });

  it('updates category order/active, audits, and hides inactive categories from ordering', async () => {
    asActor(managerId);
    const state = await updateCategory({}, form({ categoryId: testCategoryId, displayOrder: '600' }));
    expect(state.success).toBe('Category updated.');

    const [category] = await db.select().from(categories).where(eq(categories.id, testCategoryId));
    expect(category.displayOrder).toBe(600);
    expect(category.isActive).toBe(false);
    const audit = await auditRow('menu.category_updated', testCategoryId);
    expect(audit?.beforeData).toEqual({
      name: `Test Category ${runId}`,
      display_order: 500,
      is_active: true,
    });
    expect(audit?.afterData).toEqual({
      name: `Test Category ${runId}`,
      display_order: 600,
      is_active: false,
    });

    expect((await getOrderingMenu()).categories.map((c) => c.id)).not.toContain(testCategoryId);
    const catalog = await getMenuCatalog();
    expect(catalog.categories.find((c) => c.id === testCategoryId)?.isActive).toBe(false);
  });

  it('sets one included add-on per category, audits the change, and rejects inactive choices', async () => {
    asActor(managerId);
    let state = await setIncludedAddOn({}, form({ categoryId: testCategoryId, addonId: addonBId }));
    expect(state.success).toBe('Included add-on updated.');

    const rows = await db.select().from(includedAddOns).where(eq(includedAddOns.categoryId, testCategoryId));
    expect(rows).toHaveLength(1);
    expect(rows[0].addonId).toBe(addonBId);
    const audit = await auditRow('menu.included_addon_changed', testCategoryId);
    expect(audit?.beforeData).toEqual({ addon_id: addonAId });
    expect(audit?.afterData).toEqual({ addon_id: addonBId });

    state = await setIncludedAddOn({}, form({ categoryId: testCategoryId, addonId: hiddenAddonId }));
    expect(state.error).toBe('Select an active add-on.');
    const [afterRejected] = await db.select().from(includedAddOns).where(eq(includedAddOns.categoryId, testCategoryId));
    expect(afterRejected.addonId).toBe(addonBId);
  });

  it('IP2-02: denies every mutation for Cashier and Barista on direct server action calls', async () => {
    const actions = [
      updateCategory,
      updatePrice,
      createProduct,
      updateProduct,
      createAddOn,
      updateAddOn,
      setIncludedAddOn,
    ];
    for (const actorId of [cashierId, baristaId]) {
      asActor(actorId);
      for (const action of actions) {
        await expect(action({}, new FormData())).rejects.toMatchObject({
          digest: expect.stringContaining('/home?denied=1'),
        });
      }
    }
    const [price] = await db.select().from(priceRules).where(eq(priceRules.id, testMedioId));
    expect(price.priceCentavos).toBe(3150);
    asActor(null);
  });
});
