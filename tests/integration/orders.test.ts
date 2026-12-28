import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  applyDiscount,
  cancelOrder,
  createOrder,
  markOrderPaid,
} from '@/app/(app)/orders/actions';
import { advanceOrderStatus } from '@/app/(app)/queue/actions';
import {
  approveRefund,
  completeRemake,
  recordRemake,
} from '@/app/(app)/orders/refund-actions';
import { createDb } from '@/db/client';
import {
  addOns,
  auditLogs,
  categories,
  discounts,
  includedAddOns,
  itemAddOns,
  orderItems,
  orders,
  payments,
  priceRules,
  products,
  refundLines,
  refunds,
  remakes,
  users,
} from '@/db/schema';
import { seedMenu } from '@/db/seed-menu';
import { resolveOrderHistoryFilter } from '@/lib/ordering/order-history';
import {
  getOrderDetail,
  getOrdersForHistory,
  getPendingRemakes,
  getQueueOrders,
} from '@/lib/ordering/orders';
import {
  REMEDY_WINDOW_ERROR,
  type CreateOrderInput,
  type OrderItemInput,
} from '@/lib/ordering/shared';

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
  let ownerId = '';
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
    ownerId = randomUUID();
    actorIds.push(cashierId, managerId, baristaId, ownerId);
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
      {
        id: ownerId,
        name: 'Order Owner',
        email: `order-owner-${runId}@example.invalid`,
        role: 'owner',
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
      const refundIds = (
        await db
          .select({ id: refunds.id })
          .from(refunds)
          .where(inArray(refunds.orderId, createdOrderIds))
      ).map((row) => row.id);
      if (refundIds.length > 0) {
        await db.delete(refundLines).where(inArray(refundLines.refundId, refundIds));
      }
      await db.delete(refunds).where(inArray(refunds.orderId, createdOrderIds));
      await db.delete(payments).where(inArray(payments.orderId, createdOrderIds));
      await db.delete(discounts).where(inArray(discounts.orderId, createdOrderIds));
      const itemIds = (
        await db
          .select({ id: orderItems.id })
          .from(orderItems)
          .where(inArray(orderItems.orderId, createdOrderIds))
      ).map((row) => row.id);
      if (itemIds.length > 0) {
        await db.delete(remakes).where(inArray(remakes.orderItemId, itemIds));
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
    expect(detail!.moneyState).toBe('unpaid');
    expect(detail!.payment).toBeNull();
    expect(detail!.discount).toBeNull();
    expect(await getOrderDetail(randomUUID())).toBeNull();

    asActor(null);
  });

  it('IP4-01: ₱71.00 order with Senior/PWD → ₱56.00 payable for Cash and GCash', async () => {
    asActor(cashierId);
    await db.update(priceRules).set({ priceCentavos: 7100 }).where(eq(priceRules.id, tempPriceMedioId));
    try {
      const cashOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
      const gcashOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
      expect(cashOrder.orderId).toBeTruthy();
      expect(gcashOrder.orderId).toBeTruthy();

      for (const orderId of [cashOrder.orderId!, gcashOrder.orderId!]) {
        const applied = await applyDiscount({ orderId });
        expect(applied.success).toBe('Senior/PWD discount applied.');
      }

      const cashDetail = await getOrderDetail(cashOrder.orderId!);
      expect(cashDetail!.subtotalCentavos).toBe(7100);
      expect(cashDetail!.discountCentavos).toBe(1420);
      expect(cashDetail!.exactTotalCentavos).toBe(5680);
      expect(cashDetail!.payableCentavos).toBe(5600);
      expect(cashDetail!.roundingAdjustmentCentavos).toBe(80);
      expect(cashDetail!.moneyState).toBe('unpaid');
      expect(cashDetail!.discount).toMatchObject({
        type: 'senior_pwd',
        rateBps: 2000,
        amountCentavos: 1420,
        idType: null,
        idNumber: null,
        appliedBy: cashierId,
        appliedByName: 'Order Cashier',
      });

      expect((await markOrderPaid({ orderId: cashOrder.orderId!, method: 'cash' })).success).toBe(
        'Payment recorded. Manually marked as paid.',
      );
      expect((await markOrderPaid({ orderId: gcashOrder.orderId!, method: 'gcash' })).success).toBe(
        'Payment recorded. Manually marked as paid.',
      );

      for (const [orderId, method] of [
        [cashOrder.orderId!, 'cash'],
        [gcashOrder.orderId!, 'gcash'],
      ] as const) {
        const detail = await getOrderDetail(orderId);
        expect(detail!.fulfillmentStatus).toBe('paid');
        expect(detail!.moneyState).toBe('paid');
        expect(detail!.payableCentavos).toBe(5600);
        expect(detail!.payment).toMatchObject({
          method,
          amountCentavos: 5600,
          status: 'manual_paid',
          markedBy: cashierId,
          markedByName: 'Order Cashier',
        });
        expect(detail!.payment!.markedAt).toBeInstanceOf(Date);
      }
    } finally {
      await db.update(priceRules).set({ priceCentavos: 3000 }).where(eq(priceRules.id, tempPriceMedioId));
    }
  });

  it('IP4-02: discount with/without ID fields is atomic, audited without ID data, single-use, and role-limited', async () => {
    asActor(cashierId);
    const placed = await createOrder(orderPayload({ items: [await tempItem()] }));
    const orderId = placed.orderId!;

    const applied = await applyDiscount({ orderId, idType: 'senior', idNumber: '  12-3456-789-0123456  ' });
    expect(applied.success).toBe('Senior/PWD discount applied.');
    const [discountRow] = await db.select().from(discounts).where(eq(discounts.orderId, orderId));
    expect(discountRow).toMatchObject({
      orderId,
      type: 'senior_pwd',
      rateBps: 2000,
      amountCentavos: 600,
      idType: 'senior',
      idNumber: '12-3456-789-0123456',
      appliedBy: cashierId,
    });
    const [updatedOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(updatedOrder).toMatchObject({
      subtotalCentavos: 3000,
      discountCentavos: 600,
      exactTotalCentavos: 2400,
      payableCentavos: 2400,
      roundingAdjustmentCentavos: 0,
    });

    const discountAudits = (await auditRowsForOrder(orderId)).filter(
      (row) => row.action === 'order.discount_applied',
    );
    expect(discountAudits).toHaveLength(1);
    expect(discountAudits[0].actorId).toBe(cashierId);
    expect(discountAudits[0].beforeData).toMatchObject({
      subtotal_centavos: 3000,
      discount_centavos: 0,
      exact_total_centavos: 3000,
      payable_centavos: 3000,
    });
    expect(discountAudits[0].afterData).toMatchObject({
      discount_type: 'senior_pwd',
      rate_bps: 2000,
      discount_centavos: 600,
      exact_total_centavos: 2400,
      payable_centavos: 2400,
      rounding_adjustment_centavos: 0,
      applied_by: cashierId,
    });
    const auditText = JSON.stringify(discountAudits[0]);
    expect(auditText).not.toContain('12-3456-789-0123456');
    expect(auditText).not.toContain('id_number');
    expect(auditText).not.toContain('id_type');

    // No stacking: a second discount is rejected without new rows.
    asActor(managerId);
    const second = await applyDiscount({ orderId });
    expect(second.error).toBe('This order already has a Senior/PWD discount.');
    asActor(cashierId);
    expect(await db.select().from(discounts).where(eq(discounts.orderId, orderId))).toHaveLength(1);
    expect(
      (await auditRowsForOrder(orderId)).filter((row) => row.action === 'order.discount_applied'),
    ).toHaveLength(1);

    // Optional ID fields can be blank; Manager can apply the discount.
    const managerOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    asActor(managerId);
    const blank = await applyDiscount({ orderId: managerOrder.orderId!, idType: '', idNumber: '   ' });
    expect(blank.success).toBe('Senior/PWD discount applied.');
    const [blankDiscount] = await db
      .select()
      .from(discounts)
      .where(eq(discounts.orderId, managerOrder.orderId!));
    expect(blankDiscount.idType).toBeNull();
    expect(blankDiscount.idNumber).toBeNull();
    expect(blankDiscount.appliedBy).toBe(managerId);

    // Owner can apply the discount too (with a PWD ID type).
    const ownerOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    asActor(ownerId);
    const ownerApplied = await applyDiscount({
      orderId: ownerOrder.orderId!,
      idType: 'pwd',
      idNumber: '12-3456-789-0123457',
    });
    expect(ownerApplied.success).toBe('Senior/PWD discount applied.');
    const [ownerDiscount] = await db
      .select()
      .from(discounts)
      .where(eq(discounts.orderId, ownerOrder.orderId!));
    expect(ownerDiscount.idType).toBe('pwd');
    expect(ownerDiscount.appliedBy).toBe(ownerId);

    // Forced audit failure rolls back the discount row + totals; the same request succeeds on retry.
    const rollbackOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    asActor(cashierId);
    auditControl.failNext = true;
    const failed = await applyDiscount({
      orderId: rollbackOrder.orderId!,
      idNumber: '12-3456-789-0123458',
    });
    expect(failed.error).toBe('Could not apply the discount. Try again.');
    expect(
      await db.select().from(discounts).where(eq(discounts.orderId, rollbackOrder.orderId!)),
    ).toHaveLength(0);
    const [stillUnchanged] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, rollbackOrder.orderId!));
    expect(stillUnchanged.discountCentavos).toBe(0);
    expect(stillUnchanged.exactTotalCentavos).toBe(3000);
    expect(stillUnchanged.payableCentavos).toBe(3000);
    expect(
      (await auditRowsForOrder(rollbackOrder.orderId!)).filter(
        (row) => row.action === 'order.discount_applied',
      ),
    ).toHaveLength(0);
    const retried = await applyDiscount({ orderId: rollbackOrder.orderId! });
    expect(retried.success).toBe('Senior/PWD discount applied.');

    // Discount is rejected once paid or cancelled.
    await markOrderPaid({ orderId: managerOrder.orderId!, method: 'cash' });
    const paidWithoutDiscount = await createOrder(orderPayload({ items: [await tempItem()] }));
    await markOrderPaid({ orderId: paidWithoutDiscount.orderId!, method: 'cash' });
    const afterPaid = await applyDiscount({ orderId: paidWithoutDiscount.orderId! });
    expect(afterPaid.error).toBe('Only unpaid Placed orders can get a Senior/PWD discount.');
    const cancelledOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    await cancelOrder({}, form({ orderId: cancelledOrder.orderId! }));
    const afterCancel = await applyDiscount({ orderId: cancelledOrder.orderId! });
    expect(afterCancel.error).toBe('Only unpaid Placed orders can get a Senior/PWD discount.');

    const missing = await applyDiscount({ orderId: randomUUID() });
    expect(missing.error).toBe('Order not found.');

    // Role checks on direct calls.
    asActor(baristaId);
    await expect(applyDiscount({ orderId: managerOrder.orderId! })).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });
    asActor(null);
    await expect(applyDiscount({ orderId: managerOrder.orderId! })).rejects.toMatchObject({
      digest: expect.stringContaining('/sign-in'),
    });
    asActor(null);
  });

  it('VAL-02: rejects invalid ID numbers and first names clearly without writing data (server + DB checks)', async () => {
    asActor(cashierId);
    const placed = await createOrder(orderPayload({ items: [await tempItem()] }));
    const orderId = placed.orderId!;
    const [beforeOrder] = await db.select().from(orders).where(eq(orders.id, orderId));

    for (const idNumber of [
      'asdasd',
      'A',
      '123-456',
      '1234567890123456',
      '12-3456-789-012345',
      '12-3456-789-01234567',
      '12 3456 789 0123456',
      '12/3456/789/0123456',
    ]) {
      const rejected = await applyDiscount({ orderId, idNumber });
      expect(rejected.error, idNumber).toBeTruthy();
      expect(rejected.error, idNumber).not.toContain(idNumber);
      expect(rejected.success, idNumber).toBeUndefined();
    }
    expect(await db.select().from(discounts).where(eq(discounts.orderId, orderId))).toHaveLength(0);
    const [afterOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(afterOrder).toMatchObject({
      discountCentavos: beforeOrder.discountCentavos,
      exactTotalCentavos: beforeOrder.exactTotalCentavos,
      payableCentavos: beforeOrder.payableCentavos,
    });
    expect(
      (await auditRowsForOrder(orderId)).filter((row) => row.action === 'order.discount_applied'),
    ).toHaveLength(0);

    for (const customerFirstName of ['A', '1', '123', 'Juan123', '@@', 'A'.repeat(101)]) {
      const rejected = await createOrder(
        orderPayload({ customerFirstName, items: [await tempItem()] }),
      );
      expect(rejected.error, customerFirstName).toBeTruthy();
      expect(rejected.orderId, customerFirstName).toBeUndefined();
    }
    const validName = await createOrder(
      orderPayload({ customerFirstName: 'Peña', items: [await tempItem()] }),
    );
    expect(validName.success).toBe('Order placed.');
    expect((await getOrderDetail(validName.orderId!))!.customerFirstName).toBe('Peña');

    const invalidOrderValues = {
      idempotencyKey: randomUUID(),
      createdBy: cashierId,
      subtotalCentavos: 0,
      discountCentavos: 0,
      exactTotalCentavos: 0,
      payableCentavos: 0,
      roundingAdjustmentCentavos: 0,
    };
    for (const customerFirstName of ['A', '12', 'Juan123', '@@', ' Jo ', 'A'.repeat(101)]) {
      await expect(
        db.insert(orders).values({ ...invalidOrderValues, idempotencyKey: randomUUID(), customerFirstName }),
        customerFirstName,
      ).rejects.toThrow();
    }
    await expect(
      db.insert(discounts).values({
        orderId,
        type: 'senior_pwd',
        rateBps: 2000,
        amountCentavos: 0,
        idNumber: 'asdasd',
        appliedBy: cashierId,
      }),
    ).rejects.toThrow();
  });

  it('IP4-03/04/05: marking paid is atomic, single-use, manual wording, and rejects invalid states', async () => {
    asActor(cashierId);
    const rollbackOrder = await createOrder(
      orderPayload({ items: [await tempItem({ extraAddonIds: [tempPaidAddonId] })] }),
    );
    auditControl.failNext = true;
    const failed = await markOrderPaid({ orderId: rollbackOrder.orderId!, method: 'gcash' });
    expect(failed.error).toBe('Could not mark the order as paid. Try again.');
    expect(
      await db.select().from(payments).where(eq(payments.orderId, rollbackOrder.orderId!)),
    ).toHaveLength(0);
    const [stillPlaced] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, rollbackOrder.orderId!));
    expect(stillPlaced.fulfillmentStatus).toBe('placed');
    expect(
      (await auditRowsForOrder(rollbackOrder.orderId!)).filter(
        (row) => row.action === 'order.payment_marked',
      ),
    ).toHaveLength(0);

    // Retry succeeds and writes payment, status, and audit once.
    const paid = await markOrderPaid({ orderId: rollbackOrder.orderId!, method: 'gcash' });
    expect(paid.success).toBe('Payment recorded. Manually marked as paid.');
    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, rollbackOrder.orderId!));
    expect(paymentRows).toHaveLength(1);
    expect(paymentRows[0]).toMatchObject({
      orderId: rollbackOrder.orderId,
      method: 'gcash',
      amountCentavos: 3500,
      status: 'manual_paid',
      markedBy: cashierId,
    });
    expect(paymentRows[0].markedAt).toBeInstanceOf(Date);
    const [paidOrder] = await db.select().from(orders).where(eq(orders.id, rollbackOrder.orderId!));
    expect(paidOrder.fulfillmentStatus).toBe('paid');
    const paymentAudits = (await auditRowsForOrder(rollbackOrder.orderId!)).filter(
      (row) => row.action === 'order.payment_marked',
    );
    expect(paymentAudits).toHaveLength(1);
    expect(paymentAudits[0].actorId).toBe(cashierId);
    expect(paymentAudits[0].beforeData).toMatchObject({ fulfillment_status: 'placed' });
    expect(paymentAudits[0].afterData).toMatchObject({
      fulfillment_status: 'paid',
      method: 'gcash',
      amount_centavos: 3500,
      status: 'manual_paid',
      marked_by: cashierId,
    });
    expect(JSON.stringify(paymentAudits[0])).not.toMatch(/verified/i);
    expect(paid.success).not.toMatch(/verified/i);

    // Duplicate payment (same or different device/role) is rejected with no second row.
    const duplicate = await markOrderPaid({ orderId: rollbackOrder.orderId!, method: 'cash' });
    expect(duplicate.error).toBe('This order is already marked as paid.');
    asActor(managerId);
    const managerDuplicate = await markOrderPaid({
      orderId: rollbackOrder.orderId!,
      method: 'gcash',
    });
    expect(managerDuplicate.error).toBe('This order is already marked as paid.');
    expect(
      await db.select().from(payments).where(eq(payments.orderId, rollbackOrder.orderId!)),
    ).toHaveLength(1);

    // Manager and Owner can mark paid too.
    const managerOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    const managerPaid = await markOrderPaid({ orderId: managerOrder.orderId!, method: 'cash' });
    expect(managerPaid.success).toBe('Payment recorded. Manually marked as paid.');
    asActor(ownerId);
    const ownerOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    const ownerPaid = await markOrderPaid({ orderId: ownerOrder.orderId!, method: 'cash' });
    expect(ownerPaid.success).toBe('Payment recorded. Manually marked as paid.');

    // Cancelled orders cannot be marked paid.
    asActor(cashierId);
    const cancelled = await createOrder(orderPayload({ items: [await tempItem()] }));
    await cancelOrder({}, form({ orderId: cancelled.orderId! }));
    const cancelledPaid = await markOrderPaid({ orderId: cancelled.orderId!, method: 'cash' });
    expect(cancelledPaid.error).toBe('Cancelled orders cannot be marked as paid.');
    expect(
      await db.select().from(payments).where(eq(payments.orderId, cancelled.orderId!)),
    ).toHaveLength(0);

    // Non-placed unpaid statuses are rejected.
    const preparing = await createOrder(orderPayload({ items: [await tempItem()] }));
    await db
      .update(orders)
      .set({ fulfillmentStatus: 'preparing' })
      .where(eq(orders.id, preparing.orderId!));
    const skipped = await markOrderPaid({ orderId: preparing.orderId!, method: 'cash' });
    expect(skipped.error).toBe('Only unpaid Placed orders can be marked as paid.');
    expect(
      await db.select().from(payments).where(eq(payments.orderId, preparing.orderId!)),
    ).toHaveLength(0);

    // Client-supplied amount is rejected; the server always uses orders.payable_centavos.
    const fresh = await createOrder(orderPayload({ items: [await tempItem()] }));
    const mismatched = await markOrderPaid({
      orderId: fresh.orderId!,
      method: 'cash',
      amountCentavos: 1,
    } as never);
    expect(mismatched.error).toBeTruthy();
    expect(
      await db.select().from(payments).where(eq(payments.orderId, fresh.orderId!)),
    ).toHaveLength(0);
    const missing = await markOrderPaid({ orderId: randomUUID(), method: 'cash' });
    expect(missing.error).toBe('Order not found.');

    // Cancelling is blocked once a payment exists, including a synthetic placed + payment row.
    const paidThenCancel = await cancelOrder({}, form({ orderId: rollbackOrder.orderId! }));
    expect(paidThenCancel.error).toBe('Only unpaid Placed orders can be cancelled.');
    const [stillPaid] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, rollbackOrder.orderId!));
    expect(stillPaid.fulfillmentStatus).toBe('paid');

    await db.insert(payments).values({
      orderId: fresh.orderId!,
      method: 'cash',
      amountCentavos: 3000,
      status: 'manual_paid',
      markedBy: cashierId,
    });
    const placedWithPayment = await cancelOrder({}, form({ orderId: fresh.orderId! }));
    expect(placedWithPayment.error).toBe('Only unpaid Placed orders can be cancelled.');
    const [stillPlacedOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, fresh.orderId!));
    expect(stillPlacedOrder.fulfillmentStatus).toBe('placed');

    // Role checks on direct calls.
    asActor(baristaId);
    await expect(markOrderPaid({ orderId: fresh.orderId!, method: 'cash' })).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });
    asActor(null);
    await expect(markOrderPaid({ orderId: fresh.orderId!, method: 'cash' })).rejects.toMatchObject({
      digest: expect.stringContaining('/sign-in'),
    });
    asActor(null);
  });

  it('IP5-01/02/03/05: queue projection, strict transitions, role checks, conflicts, and audit', async () => {
    asActor(cashierId);
    const placed = await createOrder(
      orderPayload({
        customerFirstName: 'Queue Guest',
        items: [await tempItem({ extraAddonIds: [tempPaidAddonId], note: 'less ice' })],
      }),
    );
    const orderId = placed.orderId!;

    // Placed is not queued and cannot skip straight to preparing.
    expect((await getQueueOrders()).some((order) => order.id === orderId)).toBe(false);
    asActor(baristaId);
    let result = await advanceOrderStatus({ orderId, status: 'preparing' });
    expect(result.error).toContain('Refresh');
    expect(result.success).toBeUndefined();

    // Invalid input and missing orders are clean errors.
    expect((await advanceOrderStatus({ orderId: 'not-a-uuid', status: 'preparing' } as never)).error).toBeTruthy();
    expect((await advanceOrderStatus({ orderId, status: 'paid' } as never)).error).toBeTruthy();
    expect((await advanceOrderStatus({ orderId: randomUUID(), status: 'preparing' })).error).toBe('Order not found.');

    // Cashier marks paid; the queue includes it with a minimized projection (no prices/payment/discount/audit).
    asActor(cashierId);
    await markOrderPaid({ orderId, method: 'gcash' });
    const queued = (await getQueueOrders()).find((order) => order.id === orderId)!;
    expect(queued).toMatchObject({ customerFirstName: 'Queue Guest', fulfillmentStatus: 'paid' });
    expect(queued.items).toHaveLength(1);
    expect(queued.items[0]).toMatchObject({
      size: 'medio',
      sugarPercent: 50,
      note: 'less ice',
      quantity: 1,
    });
    expect(queued.items[0].addOns.map((addon) => addon.name).sort()).toEqual(
      [`Test Order Extra ${runId}`, `Test Order Included ${runId}`].sort(),
    );
    expect(Object.keys(queued).sort()).toEqual(['createdAt', 'customerFirstName', 'fulfillmentStatus', 'id', 'items']);
    expect(queued.items[0].refundedQuantity).toBe(0);
    expect(Object.keys(queued.items[0]).sort()).toEqual([
      'addOns',
      'categoryName',
      'fruitTeaBase',
      'id',
      'note',
      'productName',
      'quantity',
      'refundedQuantity',
      'size',
      'sugarPercent',
    ]);
    expect(JSON.stringify(queued)).not.toMatch(/centavos|price|discount|payment|method|payable|idNumber|audit/i);

    // Manager/Cashier cannot mark Preparing/Ready; Barista cannot mark Claimed.
    asActor(cashierId);
    await expect(advanceOrderStatus({ orderId, status: 'preparing' })).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });
    asActor(managerId);
    await expect(advanceOrderStatus({ orderId, status: 'preparing' })).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });
    await expect(advanceOrderStatus({ orderId, status: 'ready' })).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });
    asActor(baristaId);
    await expect(advanceOrderStatus({ orderId, status: 'claimed' })).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });

    // paid → preparing (Barista), duplicate conflict rejected without a second audit.
    result = await advanceOrderStatus({ orderId, status: 'preparing' });
    expect(result.success).toBe('Order marked Preparing.');
    let [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(row.fulfillmentStatus).toBe('preparing');
    const duplicate = await advanceOrderStatus({ orderId, status: 'preparing' });
    expect(duplicate.error).toBe('This order is Preparing, not Paid. Refresh and try again.');
    expect(duplicate.success).toBeUndefined();

    // Skipping preparing → claimed is rejected and writes nothing.
    asActor(cashierId);
    const skipped = await advanceOrderStatus({ orderId, status: 'claimed' });
    expect(skipped.error).toBe('This order is Preparing, not Ready. Refresh and try again.');
    [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(row.fulfillmentStatus).toBe('preparing');

    // preparing → ready (Owner), then ready → claimed (Cashier); claimed leaves the queue.
    asActor(ownerId);
    result = await advanceOrderStatus({ orderId, status: 'ready' });
    expect(result.success).toBe('Order marked Ready.');
    asActor(cashierId);
    result = await advanceOrderStatus({ orderId, status: 'claimed' });
    expect(result.success).toBe('Order marked Claimed.');
    expect((await getQueueOrders()).some((order) => order.id === orderId)).toBe(false);
    [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(row.fulfillmentStatus).toBe('claimed');
    const alreadyClaimed = await advanceOrderStatus({ orderId, status: 'claimed' });
    expect(alreadyClaimed.error).toBe('This order is Claimed, not Ready. Refresh and try again.');

    const statusAudits = (await auditRowsForOrder(orderId)).filter(
      (audit) => audit.action === 'order.status_changed',
    );
    expect(statusAudits).toHaveLength(3);
    expect(statusAudits.map((audit) => [audit.actorId, audit.beforeData, audit.afterData])).toEqual(
      expect.arrayContaining([
        [baristaId, { fulfillment_status: 'paid' }, { fulfillment_status: 'preparing' }],
        [ownerId, { fulfillment_status: 'preparing' }, { fulfillment_status: 'ready' }],
        [cashierId, { fulfillment_status: 'ready' }, { fulfillment_status: 'claimed' }],
      ]),
    );

    // Owner can also mark Preparing/Ready; Manager can mark Claimed.
    asActor(cashierId);
    const managerOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    await markOrderPaid({ orderId: managerOrder.orderId!, method: 'cash' });
    asActor(ownerId);
    expect((await advanceOrderStatus({ orderId: managerOrder.orderId!, status: 'preparing' })).success).toBe(
      'Order marked Preparing.',
    );
    expect((await advanceOrderStatus({ orderId: managerOrder.orderId!, status: 'ready' })).success).toBe(
      'Order marked Ready.',
    );
    asActor(managerId);
    expect((await advanceOrderStatus({ orderId: managerOrder.orderId!, status: 'claimed' })).success).toBe(
      'Order marked Claimed.',
    );

    // Forced audit failure rolls the status change back; retry succeeds.
    asActor(cashierId);
    const rollbackOrder = await createOrder(orderPayload({ items: [await tempItem()] }));
    await markOrderPaid({ orderId: rollbackOrder.orderId!, method: 'cash' });
    asActor(baristaId);
    auditControl.failNext = true;
    const failed = await advanceOrderStatus({ orderId: rollbackOrder.orderId!, status: 'preparing' });
    expect(failed.error).toBe('Could not update the order status. Try again.');
    const [stillPaid] = await db.select().from(orders).where(eq(orders.id, rollbackOrder.orderId!));
    expect(stillPaid.fulfillmentStatus).toBe('paid');
    expect(
      (await auditRowsForOrder(rollbackOrder.orderId!)).filter(
        (audit) => audit.action === 'order.status_changed',
      ),
    ).toHaveLength(0);
    expect((await advanceOrderStatus({ orderId: rollbackOrder.orderId!, status: 'preparing' })).success).toBe(
      'Order marked Preparing.',
    );

    // Unauthenticated direct call redirects to sign-in.
    asActor(null);
    await expect(
      advanceOrderStatus({ orderId: rollbackOrder.orderId!, status: 'ready' }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('/sign-in') });
    asActor(null);
  });

  it('IP6-01/02/04: partial then full refund returns original payable, keeps status, cash only, roles, audit, idempotency, rollback', async () => {
    await db.update(priceRules).set({ priceCentavos: 3100 }).where(eq(priceRules.id, tempPriceMedioId));
    try {
      asActor(cashierId);
      const placed = await createOrder(
        orderPayload({ customerFirstName: 'Refund Guest', items: [await tempItem({ quantity: 3 })] }),
      );
      const orderId = placed.orderId!;
      expect(
        (await applyDiscount({ orderId, idType: 'senior', idNumber: '12-3456-789-0123456' })).success,
      ).toBe('Senior/PWD discount applied.');
      expect((await markOrderPaid({ orderId, method: 'gcash' })).success).toBeTruthy();

      asActor(baristaId);
      expect((await advanceOrderStatus({ orderId, status: 'preparing' })).success).toBeTruthy();
      asActor(ownerId);
      expect((await advanceOrderStatus({ orderId, status: 'ready' })).success).toBeTruthy();
      asActor(cashierId);
      expect((await advanceOrderStatus({ orderId, status: 'claimed' })).success).toBeTruthy();

      const before = (await getOrderDetail(orderId))!;
      expect(before.payableCentavos).toBe(7400);
      expect(before.moneyState).toBe('paid');
      expect(before.refunds).toEqual([]);
      const itemId = before.items[0].id;
      expect(before.items[0]).toMatchObject({ quantity: 3, refundedQuantity: 0, unitPriceCentavos: 3100 });

      // Unpaid orders cannot be refunded.
      asActor(cashierId);
      const unpaid = await createOrder(orderPayload({ items: [await tempItem()] }));
      const unpaidItemId = (await getOrderDetail(unpaid.orderId!))!.items[0].id;
      asActor(managerId);
      expect(
        (
          await approveRefund({
            idempotencyKey: randomUUID(),
            orderId: unpaid.orderId!,
            orderItemId: unpaidItemId,
            quantity: 1,
            reason: 'Not paid yet',
          })
        ).error,
      ).toBe('Only paid orders can be refunded.');

      // Only Manager/Owner may approve refunds.
      for (const actor of [cashierId, baristaId]) {
        asActor(actor);
        await expect(
          approveRefund({
            idempotencyKey: randomUUID(),
            orderId,
            orderItemId: itemId,
            quantity: 1,
            reason: 'Wrong flavor',
          }),
        ).rejects.toMatchObject({ digest: expect.stringContaining('/home?denied=1') });
      }

      // Validation rejects client-supplied amounts; audit failure rolls the refund back.
      asActor(managerId);
      expect(
        (
          await approveRefund({
            idempotencyKey: randomUUID(),
            orderId,
            orderItemId: itemId,
            quantity: 1,
            reason: 'Wrong flavor',
            amountCentavos: 2400,
          } as never)
        ).error,
      ).toBeTruthy();
      auditControl.failNext = true;
      expect(
        (
          await approveRefund({
            idempotencyKey: randomUUID(),
            orderId,
            orderItemId: itemId,
            quantity: 1,
            reason: 'Wrong flavor',
          })
        ).error,
      ).toBe('Could not record the refund. Try again.');
      expect(await db.select().from(refunds).where(eq(refunds.orderId, orderId))).toHaveLength(0);

      // First refund: ₱31.00 − 20% = ₱24.80 → ₱24.00 cash even though the order was paid by GCash.
      const key1 = randomUUID();
      expect(
        await approveRefund({ idempotencyKey: key1, orderId, orderItemId: itemId, quantity: 1, reason: 'Wrong flavor' }),
      ).toMatchObject({ success: 'Partial refund recorded. Cash refunded.', orderId });

      // Idempotent retry succeeds without a second row; another approver cannot reuse the key.
      expect(
        await approveRefund({ idempotencyKey: key1, orderId, orderItemId: itemId, quantity: 1, reason: 'Wrong flavor' }),
      ).toMatchObject({ success: 'Refund already recorded.', orderId });
      asActor(ownerId);
      expect(
        (
          await approveRefund({ idempotencyKey: key1, orderId, orderItemId: itemId, quantity: 1, reason: 'Wrong flavor' })
        ).error,
      ).toBe('This refund request is already in use. Start a new refund.');
      asActor(managerId);

      const afterFirst = (await getOrderDetail(orderId))!;
      expect(afterFirst.fulfillmentStatus).toBe('claimed');
      expect(afterFirst.moneyState).toBe('partially_refunded');
      expect(afterFirst.refundedCentavos).toBe(2400);
      expect(afterFirst.items[0].refundedQuantity).toBe(1);
      expect(afterFirst.payment!.method).toBe('gcash');
      expect(afterFirst.refunds).toHaveLength(1);
      expect(afterFirst.refunds[0]).toMatchObject({
        amountCentavos: 2400,
        method: 'cash',
        reason: 'Wrong flavor',
        approvedBy: managerId,
        approvedByName: 'Order Manager',
      });
      expect(afterFirst.refunds[0].lines).toEqual([
        { orderItemId: itemId, quantity: 1, amountCentavos: 2400 },
      ]);

      // Over-refunding the remaining quantity is rejected.
      expect(
        (
          await approveRefund({
            idempotencyKey: randomUUID(),
            orderId,
            orderItemId: itemId,
            quantity: 3,
            reason: 'Too many',
          })
        ).error,
      ).toBe('Only 2 of this drink can still be refunded.');
      expect(await db.select().from(refunds).where(eq(refunds.orderId, orderId))).toHaveLength(1);

      // Second refund is ₱24.00; the third completes the full refund and returns the ₱2.00 remainder.
      expect(
        (
          await approveRefund({
            idempotencyKey: randomUUID(),
            orderId,
            orderItemId: itemId,
            quantity: 1,
            reason: 'Still wrong',
          })
        ).success,
      ).toBe('Partial refund recorded. Cash refunded.');
      expect((await getOrderDetail(orderId))!.moneyState).toBe('partially_refunded');
      expect(
        (
          await approveRefund({
            idempotencyKey: randomUUID(),
            orderId,
            orderItemId: itemId,
            quantity: 1,
            reason: 'Last one',
          })
        ).success,
      ).toBe('Full refund recorded. Cash refunded.');

      const finalDetail = (await getOrderDetail(orderId))!;
      expect(finalDetail.payableCentavos).toBe(7400);
      expect(finalDetail.refundedCentavos).toBe(7400);
      expect(finalDetail.moneyState).toBe('refunded');
      expect(finalDetail.fulfillmentStatus).toBe('claimed');
      expect(finalDetail.refunds.map((refund) => refund.amountCentavos)).toEqual([2400, 2400, 2600]);
      expect(finalDetail.refunds[2].lines).toEqual([
        { orderItemId: itemId, quantity: 1, amountCentavos: 2600 },
      ]);
      expect(finalDetail.items[0].refundedQuantity).toBe(3);

      // A fully refunded drink/order cannot be refunded again.
      expect(
        (
          await approveRefund({
            idempotencyKey: randomUUID(),
            orderId,
            orderItemId: itemId,
            quantity: 1,
            reason: 'One too many',
          })
        ).error,
      ).toBe('This drink is already fully refunded.');

      // Audit rows record the money state and never include the Senior/PWD ID number.
      const refundAudits = (await auditRowsForOrder(orderId)).filter(
        (audit) => audit.action === 'order.refund_approved',
      );
      expect(refundAudits).toHaveLength(3);
      expect(JSON.stringify(refundAudits.map((audit) => [audit.beforeData, audit.afterData]))).not.toMatch(
        /12-3456-789-0123456/,
      );
      const auditSummaries = refundAudits.map((audit) => ({
        actorId: audit.actorId,
        before: audit.beforeData,
        after: audit.afterData,
      }));
      expect(auditSummaries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            actorId: managerId,
            before: expect.objectContaining({ fulfillment_status: 'claimed', money_state: 'paid', refunded_centavos: 0 }),
            after: expect.objectContaining({
              money_state: 'partially_refunded',
              refunded_centavos: 2400,
              amount_centavos: 2400,
              method: 'cash',
              completes_full_refund: false,
            }),
          }),
          expect.objectContaining({
            actorId: managerId,
            before: expect.objectContaining({ refunded_centavos: 4800 }),
            after: expect.objectContaining({
              money_state: 'refunded',
              refunded_centavos: 7400,
              amount_centavos: 2600,
              completes_full_refund: true,
            }),
          }),
        ]),
      );
    } finally {
      await db.update(priceRules).set({ priceCentavos: 3000 }).where(eq(priceRules.id, tempPriceMedioId));
    }
  });

  it('IP6-03: a fully refunded order leaves the queue and cannot be marked Claimed; concurrent refunds allow only one winner', async () => {
    asActor(cashierId);
    const placed = await createOrder(
      orderPayload({ customerFirstName: 'Full Refund Guest', items: [await tempItem()] }),
    );
    const orderId = placed.orderId!;
    await markOrderPaid({ orderId, method: 'cash' });
    asActor(baristaId);
    expect((await advanceOrderStatus({ orderId, status: 'preparing' })).success).toBeTruthy();
    asActor(ownerId);
    expect((await advanceOrderStatus({ orderId, status: 'ready' })).success).toBeTruthy();
    const itemId = (await getOrderDetail(orderId))!.items[0].id;

    // Two different refund requests race for the only drink; the row lock serializes them.
    asActor(managerId);
    const raced = await Promise.all([
      approveRefund({ idempotencyKey: randomUUID(), orderId, orderItemId: itemId, quantity: 1, reason: 'Race A' }),
      approveRefund({ idempotencyKey: randomUUID(), orderId, orderItemId: itemId, quantity: 1, reason: 'Race B' }),
    ]);
    expect(raced.filter((result) => result.success)).toHaveLength(1);
    expect(raced.filter((result) => result.error)).toEqual([
      { error: 'This drink is already fully refunded.' },
    ]);
    expect(raced.find((result) => result.success)?.success).toBe('Full refund recorded. Cash refunded.');

    const detail = (await getOrderDetail(orderId))!;
    expect(detail.moneyState).toBe('refunded');
    expect(detail.refundedCentavos).toBe(3000);
    expect(detail.fulfillmentStatus).toBe('ready');
    expect(detail.refunds).toHaveLength(1);

    // Ready + fully refunded: gone from the barista queue and blocked from advancing.
    expect((await getQueueOrders()).some((order) => order.id === orderId)).toBe(false);
    const queuedDetail = await getQueueOrders();
    expect(JSON.stringify(queuedDetail)).not.toContain(orderId);
    asActor(cashierId);
    const blocked = await advanceOrderStatus({ orderId, status: 'claimed' });
    expect(blocked.error).toBe('This order is fully refunded and cannot be marked Claimed.');
    const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(row.fulfillmentStatus).toBe('ready');
  });

  it('IP6-05/06/07: remakes require a paid order, role rules, quantity cap, pending queue survives claimed, one-way completion, idempotency, audit rollback', async () => {
    asActor(cashierId);
    const unpaid = await createOrder(orderPayload({ items: [await tempItem({ quantity: 2 })] }));
    const unpaidItemId = (await getOrderDetail(unpaid.orderId!))!.items[0].id;
    expect(
      (
        await recordRemake({
          idempotencyKey: randomUUID(),
          orderItemId: unpaidItemId,
          quantity: 1,
          reason: 'Wrong flavor',
        })
      ).error,
    ).toBe('Remakes can only be recorded for paid orders.');

    const placed = await createOrder(
      orderPayload({ customerFirstName: 'Remake Guest', items: [await tempItem({ quantity: 2 })] }),
    );
    const orderId = placed.orderId!;
    await markOrderPaid({ orderId, method: 'cash' });
    const itemId = (await getOrderDetail(orderId))!.items[0].id;

    // Barista cannot record remakes; cashier/manager/owner can, within the ordered quantity.
    asActor(baristaId);
    await expect(
      recordRemake({ idempotencyKey: randomUUID(), orderItemId: itemId, quantity: 1, reason: 'Wrong flavor' }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('/home?denied=1') });
    asActor(cashierId);
    expect(
      (
        await recordRemake({
          idempotencyKey: randomUUID(),
          orderItemId: itemId,
          quantity: 3,
          reason: 'Too many',
        })
      ).error,
    ).toBe('Remake quantity cannot be more than the ordered quantity (2).');
    expect(
      (
        await recordRemake({
          idempotencyKey: randomUUID(),
          orderItemId: randomUUID(),
          quantity: 1,
          reason: 'Missing drink',
        })
      ).error,
    ).toBe('Drink not found.');
    expect(
      (
        await recordRemake({
          idempotencyKey: randomUUID(),
          orderItemId: itemId,
          quantity: 1,
          reason: '   ',
        })
      ).error,
    ).toBeTruthy();

    // Advance to Claimed first: a pending remake must still appear on the barista queue.
    asActor(baristaId);
    await advanceOrderStatus({ orderId, status: 'preparing' });
    asActor(ownerId);
    await advanceOrderStatus({ orderId, status: 'ready' });
    asActor(cashierId);
    expect((await advanceOrderStatus({ orderId, status: 'claimed' })).success).toBe('Order marked Claimed.');

    // Audit failure rolls the remake back; retrying with the same key succeeds once.
    auditControl.failNext = true;
    const remakeKey = randomUUID();
    expect(
      (
        await recordRemake({
          idempotencyKey: remakeKey,
          orderItemId: itemId,
          quantity: 1,
          reason: 'No seals',
        })
      ).error,
    ).toBe('Could not record the remake. Try again.');
    expect(await db.select().from(remakes).where(eq(remakes.orderItemId, itemId))).toHaveLength(0);

    expect(
      await recordRemake({
        idempotencyKey: remakeKey,
        orderItemId: itemId,
        quantity: 1,
        reason: 'No seals',
      }),
    ).toMatchObject({
      success: 'Remake recorded. It is now Pending on the barista queue.',
      orderId,
    });
    expect(
      (
        await recordRemake({
          idempotencyKey: remakeKey,
          orderItemId: itemId,
          quantity: 1,
          reason: 'No seals',
        })
      ).success,
    ).toBe('Remake already recorded.');
    asActor(managerId);
    expect(
      (
        await recordRemake({
          idempotencyKey: remakeKey,
          orderItemId: itemId,
          quantity: 1,
          reason: 'No seals',
        })
      ).error,
    ).toBe('This remake request is already in use. Start a new remake.');

    // Pending remakes projection: shown for a claimed order, without prices/discounts/payments.
    const pending = (await getPendingRemakes()).find((remake) => remake.orderId === orderId)!;
    expect(pending).toMatchObject({
      customerFirstName: 'Remake Guest',
      productName: `Test Order Flavor ${runId}`,
      size: 'medio',
      quantity: 1,
      reason: 'No seals',
    });
    expect(Object.keys(pending).sort()).toEqual([
      'customerFirstName',
      'id',
      'orderId',
      'productName',
      'quantity',
      'reason',
      'recordedAt',
      'size',
    ]);
    expect(JSON.stringify(pending)).not.toMatch(/centavos|price|discount|payment|payable/i);
    expect((await getQueueOrders()).some((order) => order.id === orderId)).toBe(false);

    // Order detail includes the remake history with names.
    let orderDetail = (await getOrderDetail(orderId))!;
    expect(orderDetail.remakes).toHaveLength(1);
    expect(orderDetail.remakes[0]).toMatchObject({
      orderItemId: itemId,
      quantity: 1,
      reason: 'No seals',
      status: 'pending',
      recordedBy: cashierId,
      recordedByName: 'Order Cashier',
      completedBy: null,
      completedByName: null,
      completedAt: null,
    });

    // Only Barista/Owner may complete; Cashier is denied; audit failure rolls back; completion is final.
    asActor(cashierId);
    await expect(completeRemake({ remakeId: pending.id })).rejects.toMatchObject({
      digest: expect.stringContaining('/home?denied=1'),
    });
    asActor(baristaId);
    auditControl.failNext = true;
    expect((await completeRemake({ remakeId: pending.id })).error).toBe(
      'Could not update the remake. Try again.',
    );
    expect((await getOrderDetail(orderId))!.remakes[0].status).toBe('pending');
    expect((await completeRemake({ remakeId: pending.id })).success).toBe('Remake marked Done.');
    expect((await completeRemake({ remakeId: pending.id })).error).toBe(
      'This remake is already marked Done. Refresh and try again.',
    );
    expect((await completeRemake({ remakeId: randomUUID() })).error).toBe('Remake task not found.');

    orderDetail = (await getOrderDetail(orderId))!;
    expect(orderDetail.remakes[0]).toMatchObject({
      status: 'done',
      completedBy: baristaId,
      completedByName: 'Order Barista',
    });
    expect(orderDetail.remakes[0].completedAt).toBeInstanceOf(Date);
    expect((await getPendingRemakes()).some((remake) => remake.id === pending.id)).toBe(false);

    // Multiple remakes on the same item are allowed (quantity 1..ordered per task, no cumulative cap).
    asActor(cashierId);
    expect(
      (
        await recordRemake({
          idempotencyKey: randomUUID(),
          orderItemId: itemId,
          quantity: 2,
          reason: 'Second remake',
        })
      ).success,
    ).toBeTruthy();

    // Remake audits: recorded + completed, no money moved, no prices or ID data.
    const remakeAudits = (await auditRowsForOrder(orderId)).filter((audit) =>
      audit.action.startsWith('order.remake_'),
    );
    expect(remakeAudits).toHaveLength(3);
    expect(remakeAudits.map((audit) => audit.action).sort()).toEqual([
      'order.remake_completed',
      'order.remake_recorded',
      'order.remake_recorded',
    ]);
    const recordedAudit = remakeAudits.find(
      (audit) =>
        audit.action === 'order.remake_recorded' &&
        JSON.stringify(audit.afterData).includes('No seals'),
    )!;
    expect(recordedAudit.actorId).toBe(cashierId);
    expect(recordedAudit.afterData).toMatchObject({
      order_item_id: itemId,
      quantity: 1,
      reason: 'No seals',
      status: 'pending',
      recorded_by: cashierId,
      money_moved: false,
    });
    const completedAudit = remakeAudits.find((audit) => audit.action === 'order.remake_completed')!;
    expect(completedAudit.actorId).toBe(baristaId);
    expect(completedAudit.beforeData).toMatchObject({ remake_id: pending.id, status: 'pending' });
    expect(completedAudit.afterData).toMatchObject({
      remake_id: pending.id,
      status: 'done',
      completed_by: baristaId,
    });
    expect(JSON.stringify(remakeAudits.map((audit) => [audit.beforeData, audit.afterData]))).not.toMatch(
      /centavos|payable|id_number/i,
    );
  });

  it('BR-REF-013: refunds and remakes are only recorded on the payment day in Asia/Manila', async () => {
    asActor(cashierId);
    const placed = await createOrder(
      orderPayload({ customerFirstName: 'Same Day Guest', items: [await tempItem({ quantity: 2 })] }),
    );
    const orderId = placed.orderId!;
    await markOrderPaid({ orderId, method: 'cash' });
    const itemId = (await getOrderDetail(orderId))!.items[0].id;
    const oldPaymentDay = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

    await db.update(payments).set({ markedAt: oldPaymentDay }).where(eq(payments.orderId, orderId));

    // An old paid order cannot get a new refund or remake, and nothing is written or audited.
    asActor(managerId);
    expect(
      (
        await approveRefund({
          idempotencyKey: randomUUID(),
          orderId,
          orderItemId: itemId,
          quantity: 1,
          reason: 'Two days later',
        })
      ).error,
    ).toBe(REMEDY_WINDOW_ERROR);
    asActor(cashierId);
    expect(
      (
        await recordRemake({
          idempotencyKey: randomUUID(),
          orderItemId: itemId,
          quantity: 1,
          reason: 'Two days later',
        })
      ).error,
    ).toBe(REMEDY_WINDOW_ERROR);
    expect(await db.select().from(refunds).where(eq(refunds.orderId, orderId))).toHaveLength(0);
    expect(await db.select().from(remakes).where(eq(remakes.orderItemId, itemId))).toHaveLength(0);
    expect(
      (await auditRowsForOrder(orderId)).filter(
        (audit) =>
          audit.action === 'order.refund_approved' || audit.action === 'order.remake_recorded',
      ),
    ).toHaveLength(0);

    // Same payment day still allows both; retrying an already-recorded request next day stays idempotent.
    await db.update(payments).set({ markedAt: new Date() }).where(eq(payments.orderId, orderId));
    const refundKey = randomUUID();
    asActor(managerId);
    expect(
      (
        await approveRefund({
          idempotencyKey: refundKey,
          orderId,
          orderItemId: itemId,
          quantity: 1,
          reason: 'Same day',
        })
      ).success,
    ).toBe('Partial refund recorded. Cash refunded.');
    asActor(cashierId);
    const remakeKey = randomUUID();
    expect(
      (
        await recordRemake({
          idempotencyKey: remakeKey,
          orderItemId: itemId,
          quantity: 1,
          reason: 'Same day',
        })
      ).success,
    ).toBe('Remake recorded. It is now Pending on the barista queue.');

    await db.update(payments).set({ markedAt: oldPaymentDay }).where(eq(payments.orderId, orderId));
    asActor(managerId);
    expect(
      await approveRefund({
        idempotencyKey: refundKey,
        orderId,
        orderItemId: itemId,
        quantity: 1,
        reason: 'Same day',
      }),
    ).toMatchObject({ success: 'Refund already recorded.', orderId });
    expect(
      (
        await approveRefund({
          idempotencyKey: randomUUID(),
          orderId,
          orderItemId: itemId,
          quantity: 1,
          reason: 'Next day',
        })
      ).error,
    ).toBe(REMEDY_WINDOW_ERROR);
    asActor(cashierId);
    expect(
      await recordRemake({
        idempotencyKey: remakeKey,
        orderItemId: itemId,
        quantity: 1,
        reason: 'Same day',
      }),
    ).toMatchObject({ success: 'Remake already recorded.', orderId });
    expect(
      (
        await recordRemake({
          idempotencyKey: randomUUID(),
          orderItemId: itemId,
          quantity: 1,
          reason: 'Next day',
        })
      ).error,
    ).toBe(REMEDY_WINDOW_ERROR);
  });

  it('BB-FR-010: Orders history lists paid orders only with Manila day filtering and first-name search, without ID data', async () => {
    asActor(cashierId);
    const historyRun = runId.replace(/[0-9]/g, (digit) => 'abcdefghij'[Number(digit)]);
    const guestName = `History ${historyRun}`;
    const paid = await createOrder(
      orderPayload({ customerFirstName: guestName, items: [await tempItem({ quantity: 2 })] }),
    );
    const unpaid = await createOrder(
      orderPayload({ customerFirstName: guestName, items: [await tempItem()] }),
    );
    const cancelled = await createOrder(
      orderPayload({ customerFirstName: guestName, items: [await tempItem()] }),
    );
    expect(paid.orderId).toBeTruthy();
    expect(unpaid.orderId).toBeTruthy();
    expect(cancelled.orderId).toBeTruthy();

    expect(
      (
        await applyDiscount({
          orderId: paid.orderId!,
          idType: 'senior',
          idNumber: '12-3456-789-0123456',
        })
      ).success,
    ).toBe('Senior/PWD discount applied.');
    expect((await markOrderPaid({ orderId: paid.orderId!, method: 'gcash' })).success).toBeTruthy();
    expect((await cancelOrder({}, form({ orderId: cancelled.orderId! }))).success).toBe(
      'Order cancelled.',
    );

    // First instant of Manila day 2026-01-15 is 16:00 UTC on Jan 14.
    const manilaMidnight = new Date('2026-01-14T16:00:00.000Z');
    await db
      .update(orders)
      .set({ createdAt: manilaMidnight })
      .where(inArray(orders.id, [paid.orderId!, cancelled.orderId!]));

    const queryHistory = (from: string, to: string, firstName?: string) => {
      const filter = resolveOrderHistoryFilter({ from, to, firstName });
      if (!filter.range) throw new Error(filter.error ?? 'Invalid range');
      return getOrdersForHistory({ ...filter.range, firstName: filter.firstName });
    };

    expect(await queryHistory('2026-01-14', '2026-01-14', guestName)).toEqual([]);
    const entries = await queryHistory('2026-01-15', '2026-01-15', guestName);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: paid.orderId!,
      customerFirstName: guestName,
      fulfillmentStatus: 'paid',
      payableCentavos: 4800,
      refundedCentavos: 0,
      moneyState: 'paid',
      items: [{ productName: `Test Order Flavor ${runId}`, quantity: 2 }],
    });
    const serialized = JSON.stringify(entries[0]);
    expect(serialized).not.toContain('12-3456-789-0123456');
    expect(serialized).not.toMatch(/idNumber|id_number|idType/);

    // Case-insensitive partial name search; LIKE wildcards are literal; unpaid/cancelled are excluded.
    expect(
      (await queryHistory('2026-01-15', '2026-01-15', guestName.toUpperCase())).map(
        (entry) => entry.id,
      ),
    ).toEqual([paid.orderId]);
    expect(await queryHistory('2026-01-15', '2026-01-15', `${guestName}%`)).toEqual([]);
    expect(await queryHistory('2026-01-15', '2026-01-15', 'Different Guest')).toEqual([]);
    const todayFilter = resolveOrderHistoryFilter({ firstName: guestName }, new Date());
    expect(todayFilter.range).not.toBeNull();
    expect(await getOrdersForHistory({ ...todayFilter.range!, firstName: guestName })).toEqual([]);

    // Fully refunded orders stay in history with derived money state; fulfillment status is unchanged.
    const itemId = (await getOrderDetail(paid.orderId!))!.items[0].id;
    asActor(managerId);
    expect(
      (
        await approveRefund({
          idempotencyKey: randomUUID(),
          orderId: paid.orderId!,
          orderItemId: itemId,
          quantity: 2,
          reason: 'History full refund',
        })
      ).success,
    ).toBe('Full refund recorded. Cash refunded.');
    asActor(cashierId);
    const refundedEntries = await queryHistory('2026-01-15', '2026-01-15', guestName);
    expect(refundedEntries).toHaveLength(1);
    expect(refundedEntries[0]).toMatchObject({
      id: paid.orderId!,
      fulfillmentStatus: 'paid',
      moneyState: 'refunded',
      refundedCentavos: 4800,
    });
  });
});
