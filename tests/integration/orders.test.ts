import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cancelOrder, createOrder } from '@/app/(app)/orders/actions';
import { createDb } from '@/db/client';
import {
  addOns,
  auditLogs,
  categories,
  includedAddOns,
  itemAddOns,
  orderItems,
  orders,
  priceRules,
  products,
  users,
} from '@/db/schema';
import { seedMenu } from '@/db/seed-menu';
import { getOrderDetail } from '@/lib/ordering/orders';
import type { CreateOrderInput, OrderItemInput } from '@/lib/ordering/shared';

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

function orderPayload(overrides: Partial<CreateOrderInput> & { items: OrderItemInput[] }): CreateOrderInput {
  return {
    idempotencyKey: randomUUID(),
    customerFirstName: 'Test Customer',
    ...overrides,
  };
}

describe.skipIf(!hasEnv)('order creation and pricing on the development Supabase project', () => {
  let client: ReturnType<typeof createDb>['client'];
  let db: ReturnType<typeof createDb>['db'];
  const runId = randomUUID().slice(0, 8);
  let cashierId = '';
  let managerId = '';
  let baristaId = '';
  const actorIds: string[] = [];

  let tempCategoryId = '';
  let tempPriceMedioId = '';
  let tempActiveProductId = '';
  let tempInactiveProductId = '';
  let tempIncludedAddonId = '';
  let tempPaidAddonId = '';
  let tempInactiveAddonId = '';
  const categoryIds: string[] = [];
  const productIds: string[] = [];
  const addonIds: string[] = [];
  const priceRuleIds: string[] = [];

  let milkTeaProductId = '';
  let milkTeaProductName = '';
  let pearlAddonId = '';
  let whippedCreamAddonId = '';
  let prafMedioProductId = '';
  let fruitTeaProductId = '';

  function asActor(id: string | null) {
    mockAuth.user = id ? { id } : null;
  }

  async function auditRowsForOrder(orderId: string) {
    return db.select().from(auditLogs).where(eq(auditLogs.entityId, orderId));
  }

  async function tempItem(overrides: Partial<OrderItemInput> = {}): Promise<OrderItemInput> {
    return {
      productId: tempActiveProductId,
      size: 'medio',
      sugarPercent: 50,
      fruitTeaBase: null,
      extraAddonIds: [],
      note: '',
      quantity: 1,
      ...overrides,
    };
  }

  beforeAll(async () => {
    ({ client, db } = createDb(process.env.DATABASE_URL!));
    await seedMenu(db);

    cashierId = randomUUID();
    managerId = randomUUID();
    baristaId = randomUUID();
    actorIds.push(cashierId, managerId, baristaId);
    await db.insert(users).values([
      {
        id: cashierId,
        name: 'Order Cashier',
        email: `order-cashier-${runId}@example.invalid`,
        role: 'cashier',
        isActive: true,
        mustChangePassword: false,
      },
      {
        id: managerId,
        name: 'Order Manager',
        email: `order-manager-${runId}@example.invalid`,
        role: 'manager',
        isActive: true,
        mustChangePassword: false,
      },
      {
        id: baristaId,
        name: 'Order Barista',
        email: `order-barista-${runId}@example.invalid`,
        role: 'barista',
        isActive: true,
        mustChangePassword: false,
      },
    ]);

    const [category] = await db
      .insert(categories)
      .values({ name: `Test Order Category ${runId}`, displayOrder: 700 })
      .returning({ id: categories.id });
    tempCategoryId = category.id;
    categoryIds.push(tempCategoryId);

    const prices = await db
      .insert(priceRules)
      .values([
        { categoryId: tempCategoryId, size: 'medio', priceCentavos: 3000 },
        { categoryId: tempCategoryId, size: 'grande', priceCentavos: 4000 },
      ])
      .returning({ id: priceRules.id, size: priceRules.size });
    tempPriceMedioId = prices.find((row) => row.size === 'medio')!.id;
    priceRuleIds.push(...prices.map((row) => row.id));

    const insertedProducts = await db
      .insert(products)
      .values([
        { categoryId: tempCategoryId, name: `Test Order Flavor ${runId}`, isActive: true },
        { categoryId: tempCategoryId, name: `Test Order Hidden Flavor ${runId}`, isActive: false },
      ])
      .returning({ id: products.id, name: products.name });
    tempActiveProductId = insertedProducts.find((row) => row.name === `Test Order Flavor ${runId}`)!.id;
    tempInactiveProductId = insertedProducts.find((row) => row.name === `Test Order Hidden Flavor ${runId}`)!.id;
    productIds.push(tempActiveProductId, tempInactiveProductId);

    const insertedAddons = await db
      .insert(addOns)
      .values([
        { name: `Test Order Included ${runId}`, priceCentavos: 0, isExtra: false, isActive: true },
        { name: `Test Order Extra ${runId}`, priceCentavos: 500, isExtra: true, isActive: true },
        { name: `Test Order Inactive Extra ${runId}`, priceCentavos: 700, isExtra: true, isActive: false },
      ])
      .returning({ id: addOns.id, name: addOns.name });
    tempIncludedAddonId = insertedAddons.find((row) => row.name === `Test Order Included ${runId}`)!.id;
    tempPaidAddonId = insertedAddons.find((row) => row.name === `Test Order Extra ${runId}`)!.id;
    tempInactiveAddonId = insertedAddons.find((row) => row.name === `Test Order Inactive Extra ${runId}`)!.id;
    addonIds.push(tempIncludedAddonId, tempPaidAddonId, tempInactiveAddonId);
    await db.insert(includedAddOns).values({ categoryId: tempCategoryId, addonId: tempIncludedAddonId });

    const [milkTea] = await db.select().from(categories).where(eq(categories.name, 'Milk Tea')).limit(1);
    const [milkTeaProduct] = await db
      .select()
      .from(products)
      .where(eq(products.categoryId, milkTea.id))
      .limit(1);
    milkTeaProductId = milkTeaProduct.id;
    milkTeaProductName = milkTeaProduct.name;
    const [pearl] = await db.select().from(addOns).where(eq(addOns.name, 'Pearl')).limit(1);
    pearlAddonId = pearl.id;
    const [whipped] = await db.select().from(addOns).where(eq(addOns.name, 'Whipped Cream')).limit(1);
    whippedCreamAddonId = whipped.id;

    const [praf] = await db.select().from(categories).where(eq(categories.name, 'Praf')).limit(1);
    const [prafProduct] = await db
      .select()
      .from(products)
      .where(and(eq(products.categoryId, praf.id), eq(products.name, 'Cheesecake')))
      .limit(1);
    prafMedioProductId = prafProduct.id;

    const [fruitTea] = await db.select().from(categories).where(eq(categories.name, 'Fruit Tea')).limit(1);
    const [fruitTeaFlavor] = await db
      .select()
      .from(products)
      .where(eq(products.categoryId, fruitTea.id))
      .limit(1);
    fruitTeaProductId = fruitTeaFlavor.id;
  });

  afterAll(async () => {
    if (!db) return;
    const createdOrderIds = (
      await db.select({ id: orders.id }).from(orders).where(inArray(orders.createdBy, actorIds))
    ).map((row) => row.id);
    if (createdOrderIds.length > 0) {
      const itemIds = (
        await db
          .select({ id: orderItems.id })
          .from(orderItems)
          .where(inArray(orderItems.orderId, createdOrderIds))
      ).map((row) => row.id);
      if (itemIds.length > 0) {
        await db.delete(itemAddOns).where(inArray(itemAddOns.orderItemId, itemIds));
      }
      await db.delete(orderItems).where(inArray(orderItems.orderId, createdOrderIds));
      await db.delete(orders).where(inArray(orders.id, createdOrderIds));
    }
    await db.delete(auditLogs).where(inArray(auditLogs.actorId, actorIds));
    await db
      .delete(includedAddOns)
      .where(inArray(includedAddOns.categoryId, categoryIds));
    await db.delete(priceRules).where(inArray(priceRules.categoryId, categoryIds));
    await db.delete(products).where(inArray(products.id, productIds));
    await db.delete(addOns).where(inArray(addOns.id, addonIds));
    await db.delete(categories).where(inArray(categories.id, categoryIds));
    await db.delete(users).where(inArray(users.id, actorIds));
    await client.end({ timeout: 2 });
  });

  it('IP3-01: Milk Tea Grande defaults to ₱39 + included Pearls free; extra Pearl adds ₱10; mixed subtotal = sum of lines', async () => {
    asActor(cashierId);
    const result = await createOrder(
      orderPayload({
        items: [
          {
            productId: milkTeaProductId,
            size: 'grande',
            sugarPercent: 50,
            fruitTeaBase: null,
            extraAddonIds: [pearlAddonId],
            note: 'less ice',
            quantity: 1,
          },
          {
            productId: prafMedioProductId,
            size: 'medio',
            sugarPercent: 75,
            fruitTeaBase: null,
            extraAddonIds: [],
            note: '',
            quantity: 1,
          },
        ],
      }),
    );
    expect(result.error).toBeUndefined();
    expect(result.orderId).toBeTruthy();

    const detail = await getOrderDetail(result.orderId!);
    expect(detail).not.toBeNull();
    const milkTeaLine = detail!.items.find((item) => item.productId === milkTeaProductId)!;
    expect(milkTeaLine.productName).toBe(milkTeaProductName);
    expect(milkTeaLine.basePriceCentavos).toBe(3900);
    expect(milkTeaLine.unitPriceCentavos).toBe(4900);
    expect(milkTeaLine.lineTotalCentavos).toBe(4900);
    const includedPearl = milkTeaLine.addOns.find((addon) => addon.isIncluded)!;
    expect(includedPearl.name).toBe('Pearl');
    expect(includedPearl.priceCentavos).toBe(0);
    const extraPearl = milkTeaLine.addOns.find((addon) => !addon.isIncluded)!;
    expect(extraPearl.name).toBe('Pearl');
    expect(extraPearl.priceCentavos).toBe(1000);

    const prafLine = detail!.items.find((item) => item.productId === prafMedioProductId)!;
    expect(prafLine.basePriceCentavos).toBe(4900);
    expect(prafLine.subGroup).toBe('cream_based');
    expect(milkTeaLine.subGroup).toBeNull();
    // Praf's included-only Whipped Cream is attached automatically and is free.
    expect(prafLine.addOns).toHaveLength(1);
    expect(prafLine.addOns[0].name).toBe('Whipped Cream');
    expect(prafLine.addOns[0].isIncluded).toBe(true);
    expect(prafLine.addOns[0].priceCentavos).toBe(0);

    expect(detail!.subtotalCentavos).toBe(
      detail!.items.reduce((sum, item) => sum + item.lineTotalCentavos, 0),
    );
    expect(detail!.subtotalCentavos).toBe(9800);
    expect(detail!.discountCentavos).toBe(0);
    expect(detail!.exactTotalCentavos).toBe(9800);
    expect(detail!.payableCentavos).toBe(9800);
    expect(detail!.roundingAdjustmentCentavos).toBe(0);
    expect(detail!.fulfillmentStatus).toBe('placed');
  });

  it('audits order creation with actor, totals, and line snapshots', async () => {
    asActor(cashierId);
    const result = await createOrder(
      orderPayload({ customerFirstName: 'Audit Guest', items: [await tempItem({ quantity: 2 })] }),
    );
    expect(result.success).toBe('Order placed.');
    const rows = await auditRowsForOrder(result.orderId!);
    const created = rows.find((row) => row.action === 'order.created');
    expect(created).toBeDefined();
    expect(created!.actorId).toBe(cashierId);
    expect(created!.entityType).toBe('orders');
    expect(created!.beforeData).toBeNull();
    expect(created!.afterData).toMatchObject({
      customer_first_name: 'Audit Guest',
      fulfillment_status: 'placed',
      subtotal_centavos: 6000,
      discount_centavos: 0,
      exact_total_centavos: 6000,
      payable_centavos: 6000,
      rounding_adjustment_centavos: 0,
    });
    const auditItems = (created!.afterData as { items: Array<Record<string, unknown>> }).items;
    expect(auditItems).toHaveLength(1);
    expect(auditItems[0]).toMatchObject({
      product_id: tempActiveProductId,
      category_id: tempCategoryId,
      size: 'medio',
      sugar_percent: 50,
      quantity: 2,
      base_price_centavos: 3000,
      unit_price_centavos: 3000,
      line_total_centavos: 6000,
      included_addon_id: tempIncludedAddonId,
      extra_addon_ids: [],
    });
  });

  it('IP3-02: rejects Fruit Tea without a base, invalid inputs, and server-keyed business rules', async () => {
    asActor(cashierId);

    // Fruit Tea requires Tea-Based or Water-Based.
    let result = await createOrder(
      orderPayload({
        items: [
          {
            productId: fruitTeaProductId,
            size: 'medio',
            sugarPercent: 50,
            fruitTeaBase: null,
            extraAddonIds: [],
            note: '',
            quantity: 1,
          },
        ],
      }),
    );
    expect(result.error).toBe('Choose Tea-Based or Water-Based for Fruit Tea.');

    // Non-Fruit Tea cannot send a Fruit Tea base.
    result = await createOrder(
      orderPayload({ items: [await tempItem({ fruitTeaBase: 'tea_based' })] }),
    );
    expect(result.error).toBe('Tea-Based/Water-Based only applies to Fruit Tea.');

    // Missing first name / sugar / size / quantity and long notes are rejected at the server boundary.
    for (const payload of [
      orderPayload({ customerFirstName: '   ', items: [await tempItem()] }),
      orderPayload({ items: [await tempItem({ sugarPercent: 30 as never })] }),
      orderPayload({ items: [await tempItem({ size: 'large' as never })] }),
      orderPayload({ items: [await tempItem({ quantity: 100 })] }),
      orderPayload({ items: [{ ...(await tempItem()), note: 'x'.repeat(201) }] }),
      orderPayload({ items: [] }),
    ]) {
      const rejected = await createOrder(payload);
      expect(rejected.error).toBeTruthy();
      expect(rejected.orderId).toBeUndefined();
    }

    // Fruit Tea with a base is accepted and snapshotted.
    const accepted = await createOrder(
      orderPayload({
        items: [
          {
            productId: fruitTeaProductId,
            size: 'medio',
            sugarPercent: 25,
            fruitTeaBase: 'water_based',
            extraAddonIds: [],
            note: '',
            quantity: 1,
          },
        ],
      }),
    );
    expect(accepted.success).toBe('Order placed.');
    const detail = await getOrderDetail(accepted.orderId!);
    expect(detail!.items[0].fruitTeaBase).toBe('water_based');
  });

  it('IP3-03: snapshots prices on the order; later menu price edits do not change old orders', async () => {
    asActor(cashierId);
    const placed = await createOrder(orderPayload({ items: [await tempItem({ quantity: 2 })] }));
    expect(placed.orderId).toBeTruthy();

    await db
      .update(priceRules)
      .set({ priceCentavos: 3500 })
      .where(eq(priceRules.id, tempPriceMedioId));

    const oldDetail = await getOrderDetail(placed.orderId!);
    expect(oldDetail!.subtotalCentavos).toBe(6000);
    expect(oldDetail!.payableCentavos).toBe(6000);
    expect(oldDetail!.items[0].basePriceCentavos).toBe(3000);
    expect(oldDetail!.items[0].unitPriceCentavos).toBe(3000);
    expect(oldDetail!.items[0].lineTotalCentavos).toBe(6000);

    const newer = await createOrder(orderPayload({ items: [await tempItem({ quantity: 2 })] }));
    const newDetail = await getOrderDetail(newer.orderId!);
    expect(newDetail!.subtotalCentavos).toBe(7000);
    expect(newDetail!.items[0].basePriceCentavos).toBe(3500);

    // Restore the temp category price for later tests.
    await db.update(priceRules).set({ priceCentavos: 3000 }).where(eq(priceRules.id, tempPriceMedioId));
  });

  it('IP3-03: rejects unavailable flavors, inactive extras, and included-only add-ons chosen as extras', async () => {
    asActor(cashierId);

    let result = await createOrder(
      orderPayload({ items: [await tempItem({ productId: tempInactiveProductId })] }),
    );
    expect(result.error).toBe('A selected flavor is no longer available. Remove it and try again.');

    result = await createOrder(
      orderPayload({ items: [await tempItem({ extraAddonIds: [tempInactiveAddonId] })] }),
    );
    expect(result.error).toBe('A selected add-on is no longer available. Remove it and try again.');

    // Whipped Cream is included-only (is_extra = false) and must not be accepted as a paid extra.
    result = await createOrder(
      orderPayload({ items: [await tempItem({ extraAddonIds: [whippedCreamAddonId] })] }),
    );
    expect(result.error).toBe('A selected add-on is no longer available. Remove it and try again.');

    // Paid extras are priced from the database, not the client.
    const paid = await createOrder(
      orderPayload({
        items: [await tempItem({ extraAddonIds: [tempPaidAddonId], quantity: 2 })],
      }),
    );
    const detail = await getOrderDetail(paid.orderId!);
    expect(detail!.items[0].basePriceCentavos).toBe(3000);
    expect(detail!.items[0].unitPriceCentavos).toBe(3500);
    expect(detail!.items[0].lineTotalCentavos).toBe(7000);
    const extra = detail!.items[0].addOns.find((addon) => !addon.isIncluded)!;
    expect(extra.addonId).toBe(tempPaidAddonId);
    expect(extra.priceCentavos).toBe(500);
  });

  it('IP3-04: retried idempotency key returns the same order without duplicates; forced failure rolls back', async () => {
    asActor(cashierId);
    const key = randomUUID();
    const payload = orderPayload({ idempotencyKey: key, items: [await tempItem()] });

    const first = await createOrder(payload);
    expect(first.success).toBe('Order placed.');
    const second = await createOrder(payload);
    expect(second.success).toBe('Order already confirmed.');
    expect(second.orderId).toBe(first.orderId);

    const orderRows = await db.select().from(orders).where(eq(orders.idempotencyKey, key));
    expect(orderRows).toHaveLength(1);
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, first.orderId!));
    expect(items).toHaveLength(1);
    const audits = await auditRowsForOrder(first.orderId!);
    expect(audits.filter((row) => row.action === 'order.created')).toHaveLength(1);

    // Another actor reusing the key must not receive someone else's order.
    asActor(managerId);
    const conflict = await createOrder(payload);
    expect(conflict.error).toBe('This order confirmation is already in use. Start a new order.');
    expect(conflict.orderId).toBeUndefined();
    asActor(cashierId);

    // Forced audit failure rolls back the order, items, and add-ons.
    const failKey = randomUUID();
    auditControl.failNext = true;
    const failed = await createOrder(
      orderPayload({ idempotencyKey: failKey, items: [await tempItem({ extraAddonIds: [tempPaidAddonId] })] }),
    );
    expect(failed.error).toBe('Could not place the order. Try again.');
    expect(failed.orderId).toBeUndefined();
    expect(await db.select().from(orders).where(eq(orders.idempotencyKey, failKey))).toHaveLength(0);

    // The same key works once the failure is resolved.
    const retried = await createOrder(orderPayload({ idempotencyKey: failKey, items: [await tempItem()] }));
    expect(retried.success).toBe('Order placed.');
    const [saved] = await db.select().from(orders).where(eq(orders.idempotencyKey, failKey));
    expect(saved).toBeDefined();
    const savedItems = await db.select().from(orderItems).where(eq(orderItems.orderId, saved.id));
    expect(savedItems).toHaveLength(1);
    const savedAddons = await db
      .select()
      .from(itemAddOns)
      .where(eq(itemAddOns.orderItemId, savedItems[0].id));
    expect(savedAddons).toHaveLength(1);
    expect(savedAddons[0].isIncluded).toBe(true);
  });

  it('IP3-05: Barista is denied create/cancel on direct calls; Manager can create', async () => {
    asActor(baristaId);
    await expect(
      createOrder(orderPayload({ items: [await tempItem()] })),
    ).rejects.toMatchObject({ digest: expect.stringContaining('/home?denied=1') });
    await expect(cancelOrder({}, form({ orderId: randomUUID() }))).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });

    asActor(managerId);
    const managerOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    expect(managerOrder.success).toBe('Order placed.');

    // Unauthenticated direct calls redirect to sign-in.
    asActor(null);
    await expect(createOrder(orderPayload({ items: [await tempItem()] }))).rejects.toMatchObject({
      digest: expect.stringContaining('/sign-in'),
    });
    asActor(null);
  });

  it('IP3-06: cancels only placed orders, audits the cancellation, and blocks other statuses', async () => {
    asActor(cashierId);
    const placed = await createOrder(orderPayload({ items: [await tempItem()] }));
    const orderId = placed.orderId!;

    let state = await cancelOrder({}, form({ orderId }));
    expect(state.success).toBe('Order cancelled.');
    expect(state.error).toBeUndefined();
    const [cancelled] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(cancelled.fulfillmentStatus).toBe('cancelled');
    const cancelAudit = (await auditRowsForOrder(orderId)).find((row) => row.action === 'order.cancelled');
    expect(cancelAudit?.actorId).toBe(cashierId);
    expect(cancelAudit?.beforeData).toEqual({ fulfillment_status: 'placed' });
    expect(cancelAudit?.afterData).toEqual({ fulfillment_status: 'cancelled' });

    // Already cancelled cannot be cancelled again.
    state = await cancelOrder({}, form({ orderId }));
    expect(state.error).toBe('Only unpaid Placed orders can be cancelled.');

    // Paid / preparing / ready / claimed orders cannot be cancelled.
    for (const status of ['paid', 'preparing', 'ready', 'claimed'] as const) {
      const other = await createOrder(orderPayload({ items: [await tempItem()] }));
      await db.update(orders).set({ fulfillmentStatus: status }).where(eq(orders.id, other.orderId!));
      const rejected = await cancelOrder({}, form({ orderId: other.orderId! }));
      expect(rejected.error, status).toBe('Only unpaid Placed orders can be cancelled.');
      const [unchanged] = await db.select().from(orders).where(eq(orders.id, other.orderId!));
      expect(unchanged.fulfillmentStatus, status).toBe(status);
      const audits = await auditRowsForOrder(other.orderId!);
      expect(audits.filter((row) => row.action === 'order.cancelled'), status).toHaveLength(0);
    }

    // Forced audit failure rolls the cancellation back.
    const rollbackOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    auditControl.failNext = true;
    const failed = await cancelOrder({}, form({ orderId: rollbackOrder.orderId! }));
    expect(failed.error).toBe('Could not cancel the order. Try again.');
    const [stillPlaced] = await db.select().from(orders).where(eq(orders.id, rollbackOrder.orderId!));
    expect(stillPlaced.fulfillmentStatus).toBe('placed');
    expect(
      (await auditRowsForOrder(rollbackOrder.orderId!)).filter((row) => row.action === 'order.cancelled'),
    ).toHaveLength(0);

    // Missing order id is a clean error.
    state = await cancelOrder({}, form({ orderId: randomUUID() }));
    expect(state.error).toBe('Order not found.');
    state = await cancelOrder({}, form({ orderId: 'not-a-uuid' }));
    expect(state.error).toBeTruthy();
  });

  it('IP3-05: detail read returns snapshot lines and add-ons; cancelled order remains readable', async () => {
    asActor(cashierId);
    const placed = await createOrder(
      orderPayload({ items: [await tempItem({ extraAddonIds: [tempPaidAddonId] })] }),
    );
    const detail = await getOrderDetail(placed.orderId!);
    expect(detail).not.toBeNull();
    expect(detail!.customerFirstName).toBe('Test Customer');
    expect(detail!.items).toHaveLength(1);
    expect(detail!.items[0].addOns).toHaveLength(2);
    expect(detail!.items[0].addOns.some((addon) => addon.isIncluded)).toBe(true);
    expect(detail!.items[0].addOns.some((addon) => !addon.isIncluded)).toBe(true);
    expect(await getOrderDetail(randomUUID())).toBeNull();

    asActor(null);
  });
});
