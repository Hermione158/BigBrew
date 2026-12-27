import { asc, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db/client';
import {
  addOns,
  categories,
  discounts,
  itemAddOns,
  orderItems,
  orders,
  payments,
  products,
  users,
} from '@/db/schema';
import type { ProductSubGroup } from '@/lib/menu/shared';
import {
  QUEUE_STATUSES,
  type DiscountIdType,
  type FruitTeaBase,
  type OrderDetail,
  type OrderDetailItemAddOn,
  type OrderStatus,
  type PaymentMethod,
  type QueueOrder,
  type QueueOrderAddOn,
  type QueueStatus,
  type SugarPercent,
} from './shared';

// Callers must require the take_order permission before using this read model (Barista has no price access).
export async function getOrderDetail(orderId: string): Promise<OrderDetail | null> {
  const db = getDb();
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;

  const itemRows = await db
    .select({
      id: orderItems.id,
      productId: orderItems.productId,
      productName: products.name,
      categoryId: orderItems.categoryId,
      categoryName: categories.name,
      subGroup: products.subGroup,
      size: orderItems.size,
      sugarPercent: orderItems.sugarPercent,
      fruitTeaBase: orderItems.fruitTeaBase,
      note: orderItems.note,
      quantity: orderItems.quantity,
      basePriceCentavos: orderItems.basePriceCentavos,
      unitPriceCentavos: orderItems.unitPriceCentavos,
      lineTotalCentavos: orderItems.lineTotalCentavos,
    })
    .from(orderItems)
    .innerJoin(products, eq(orderItems.productId, products.id))
    .innerJoin(categories, eq(orderItems.categoryId, categories.id))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.createdAt), asc(orderItems.id));

  const addonRows =
    itemRows.length > 0
      ? await db
          .select({
            orderItemId: itemAddOns.orderItemId,
            addonId: itemAddOns.addonId,
            name: addOns.name,
            isIncluded: itemAddOns.isIncluded,
            priceCentavos: itemAddOns.priceCentavos,
          })
          .from(itemAddOns)
          .innerJoin(addOns, eq(itemAddOns.addonId, addOns.id))
          .where(
            inArray(
              itemAddOns.orderItemId,
              itemRows.map((row) => row.id),
            ),
          )
      : [];

  const addOnsByItem = new Map<string, OrderDetailItemAddOn[]>();
  for (const row of addonRows) {
    const list = addOnsByItem.get(row.orderItemId) ?? [];
    list.push({
      addonId: row.addonId,
      name: row.name,
      isIncluded: row.isIncluded,
      priceCentavos: row.priceCentavos,
    });
    addOnsByItem.set(row.orderItemId, list);
  }

  const [paymentRow] = await db
    .select({
      method: payments.method,
      amountCentavos: payments.amountCentavos,
      status: payments.status,
      markedBy: payments.markedBy,
      markedByName: users.name,
      markedAt: payments.markedAt,
    })
    .from(payments)
    .innerJoin(users, eq(payments.markedBy, users.id))
    .where(eq(payments.orderId, orderId))
    .limit(1);

  const [discountRow] = await db
    .select({
      type: discounts.type,
      rateBps: discounts.rateBps,
      amountCentavos: discounts.amountCentavos,
      idType: discounts.idType,
      idNumber: discounts.idNumber,
      appliedBy: discounts.appliedBy,
      appliedByName: users.name,
      appliedAt: discounts.appliedAt,
    })
    .from(discounts)
    .innerJoin(users, eq(discounts.appliedBy, users.id))
    .where(eq(discounts.orderId, orderId))
    .limit(1);

  return {
    id: order.id,
    customerFirstName: order.customerFirstName,
    fulfillmentStatus: order.fulfillmentStatus as OrderStatus,
    createdAt: order.createdAt,
    createdBy: order.createdBy,
    subtotalCentavos: order.subtotalCentavos,
    discountCentavos: order.discountCentavos,
    exactTotalCentavos: order.exactTotalCentavos,
    payableCentavos: order.payableCentavos,
    roundingAdjustmentCentavos: order.roundingAdjustmentCentavos,
    moneyState: paymentRow ? 'paid' : 'unpaid',
    discount: discountRow
      ? {
          type: discountRow.type as 'senior_pwd',
          rateBps: discountRow.rateBps as 2000,
          amountCentavos: discountRow.amountCentavos,
          idType: discountRow.idType as DiscountIdType | null,
          idNumber: discountRow.idNumber,
          appliedBy: discountRow.appliedBy,
          appliedByName: discountRow.appliedByName,
          appliedAt: discountRow.appliedAt,
        }
      : null,
    payment: paymentRow
      ? {
          method: paymentRow.method as PaymentMethod,
          amountCentavos: paymentRow.amountCentavos,
          status: paymentRow.status as 'manual_paid',
          markedBy: paymentRow.markedBy,
          markedByName: paymentRow.markedByName,
          markedAt: paymentRow.markedAt,
        }
      : null,
    items: itemRows.map((row) => ({
      ...row,
      subGroup: row.subGroup as ProductSubGroup | null,
      size: row.size as 'medio' | 'grande',
      sugarPercent: row.sugarPercent as SugarPercent,
      fruitTeaBase: row.fruitTeaBase as FruitTeaBase | null,
      addOns: addOnsByItem.get(row.id) ?? [],
    })),
  };
}

// Callers must require view_queue. The projection never selects prices, totals, discounts, or payments.
// shortcut: fully refunded orders are excluded once Slice 6 adds refunds.
export async function getQueueOrders(): Promise<QueueOrder[]> {
  const db = getDb();
  const orderRows = await db
    .select({
      id: orders.id,
      customerFirstName: orders.customerFirstName,
      fulfillmentStatus: orders.fulfillmentStatus,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(inArray(orders.fulfillmentStatus, [...QUEUE_STATUSES]))
    .orderBy(asc(orders.createdAt), asc(orders.id));
  if (orderRows.length === 0) return [];

  const orderIds = orderRows.map((row) => row.id);
  const itemRows = await db
    .select({
      id: orderItems.id,
      orderId: orderItems.orderId,
      productName: products.name,
      categoryName: categories.name,
      size: orderItems.size,
      sugarPercent: orderItems.sugarPercent,
      fruitTeaBase: orderItems.fruitTeaBase,
      note: orderItems.note,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .innerJoin(products, eq(orderItems.productId, products.id))
    .innerJoin(categories, eq(orderItems.categoryId, categories.id))
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(asc(orderItems.createdAt), asc(orderItems.id));

  const addonRows =
    itemRows.length > 0
      ? await db
          .select({
            orderItemId: itemAddOns.orderItemId,
            addonId: itemAddOns.addonId,
            name: addOns.name,
            isIncluded: itemAddOns.isIncluded,
          })
          .from(itemAddOns)
          .innerJoin(addOns, eq(itemAddOns.addonId, addOns.id))
          .where(
            inArray(
              itemAddOns.orderItemId,
              itemRows.map((row) => row.id),
            ),
          )
      : [];

  const addOnsByItem = new Map<string, QueueOrderAddOn[]>();
  for (const row of addonRows) {
    const list = addOnsByItem.get(row.orderItemId) ?? [];
    list.push({ addonId: row.addonId, name: row.name, isIncluded: row.isIncluded });
    addOnsByItem.set(row.orderItemId, list);
  }

  const itemsByOrder = new Map<string, QueueOrder['items']>();
  for (const row of itemRows) {
    const list = itemsByOrder.get(row.orderId) ?? [];
    list.push({
      id: row.id,
      productName: row.productName,
      categoryName: row.categoryName,
      size: row.size as 'medio' | 'grande',
      sugarPercent: row.sugarPercent as SugarPercent,
      fruitTeaBase: row.fruitTeaBase as FruitTeaBase | null,
      note: row.note,
      quantity: row.quantity,
      addOns: addOnsByItem.get(row.id) ?? [],
    });
    itemsByOrder.set(row.orderId, list);
  }

  const statusRank = new Map(QUEUE_STATUSES.map((status, index) => [status, index]));
  return orderRows
    .map((row) => ({
      id: row.id,
      customerFirstName: row.customerFirstName,
      fulfillmentStatus: row.fulfillmentStatus as QueueStatus,
      createdAt: row.createdAt,
      items: itemsByOrder.get(row.id) ?? [],
    }))
    .sort(
      (a, b) =>
        statusRank.get(a.fulfillmentStatus)! - statusRank.get(b.fulfillmentStatus)! ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
}
