import { and, asc, desc, eq, gte, ilike, inArray, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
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
  refundLines,
  refunds,
  remakes,
  users,
} from '@/db/schema';
import type { ProductSubGroup } from '@/lib/menu/shared';
import { deriveMoneyState } from './refunds';
import {
  QUEUE_STATUSES,
  type DiscountIdType,
  type FruitTeaBase,
  type OrderDetail,
  type OrderDetailItemAddOn,
  type OrderDetailRefund,
  type OrderHistoryEntry,
  type OrderHistoryItem,
  type OrderStatus,
  type PaymentMethod,
  type QueueOrder,
  type QueueOrderAddOn,
  type QueueRemake,
  type QueueStatus,
  type RefundMethod,
  type RemakeStatus,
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

  const refundRows = await db
    .select({
      id: refunds.id,
      amountCentavos: refunds.amountCentavos,
      reason: refunds.reason,
      method: refunds.method,
      approvedBy: refunds.approvedBy,
      approvedByName: users.name,
      createdAt: refunds.createdAt,
    })
    .from(refunds)
    .innerJoin(users, eq(refunds.approvedBy, users.id))
    .where(eq(refunds.orderId, orderId))
    .orderBy(asc(refunds.createdAt), asc(refunds.id));

  const refundLineRows =
    refundRows.length > 0
      ? await db
          .select({
            refundId: refundLines.refundId,
            orderItemId: refundLines.orderItemId,
            quantity: refundLines.quantity,
            amountCentavos: refundLines.amountCentavos,
          })
          .from(refundLines)
          .where(
            inArray(
              refundLines.refundId,
              refundRows.map((row) => row.id),
            ),
          )
      : [];

  const refundedQuantityByItem = new Map<string, number>();
  for (const line of refundLineRows) {
    refundedQuantityByItem.set(
      line.orderItemId,
      (refundedQuantityByItem.get(line.orderItemId) ?? 0) + line.quantity,
    );
  }
  const refundedCentavos = refundRows.reduce((sum, row) => sum + row.amountCentavos, 0);
  const refundsList: OrderDetailRefund[] = refundRows.map((row) => ({
    id: row.id,
    amountCentavos: row.amountCentavos,
    reason: row.reason,
    method: row.method as RefundMethod,
    approvedBy: row.approvedBy,
    approvedByName: row.approvedByName,
    createdAt: row.createdAt,
    lines: refundLineRows
      .filter((line) => line.refundId === row.id)
      .map((line) => ({
        orderItemId: line.orderItemId,
        quantity: line.quantity,
        amountCentavos: line.amountCentavos,
      })),
  }));

  const recordedUser = alias(users, 'remake_recorded_by');
  const completedUser = alias(users, 'remake_completed_by');
  const remakeRows = await db
    .select({
      id: remakes.id,
      orderItemId: remakes.orderItemId,
      quantity: remakes.quantity,
      reason: remakes.reason,
      status: remakes.status,
      recordedBy: remakes.recordedBy,
      recordedByName: recordedUser.name,
      recordedAt: remakes.recordedAt,
      completedBy: remakes.completedBy,
      completedByName: completedUser.name,
      completedAt: remakes.completedAt,
    })
    .from(remakes)
    .innerJoin(orderItems, eq(remakes.orderItemId, orderItems.id))
    .innerJoin(recordedUser, eq(remakes.recordedBy, recordedUser.id))
    .leftJoin(completedUser, eq(remakes.completedBy, completedUser.id))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(remakes.recordedAt), asc(remakes.id));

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
    refundedCentavos,
    moneyState: deriveMoneyState({
      hasPayment: Boolean(paymentRow),
      refundedCentavos,
      payableCentavos: order.payableCentavos,
    }),
    refunds: refundsList,
    remakes: remakeRows.map((row) => ({
      ...row,
      status: row.status as RemakeStatus,
    })),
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
      refundedQuantity: refundedQuantityByItem.get(row.id) ?? 0,
      addOns: addOnsByItem.get(row.id) ?? [],
    })),
  };
}

// Callers must require view_queue. The returned projection never includes prices, totals, discounts, or payments.
export async function getQueueOrders(): Promise<QueueOrder[]> {
  const db = getDb();
  const orderRows = await db
    .select({
      id: orders.id,
      customerFirstName: orders.customerFirstName,
      fulfillmentStatus: orders.fulfillmentStatus,
      createdAt: orders.createdAt,
      payableCentavos: orders.payableCentavos,
    })
    .from(orders)
    .where(inArray(orders.fulfillmentStatus, [...QUEUE_STATUSES]))
    .orderBy(asc(orders.createdAt), asc(orders.id));
  if (orderRows.length === 0) return [];

  // Fully refunded orders leave the barista queue; the payable amount is used only for filtering.
  const refundTotals = await db
    .select({
      orderId: refunds.orderId,
      refundedCentavos: sql<number>`coalesce(sum(${refunds.amountCentavos}), 0)::int`,
    })
    .from(refunds)
    .where(
      inArray(
        refunds.orderId,
        orderRows.map((row) => row.id),
      ),
    )
    .groupBy(refunds.orderId);
  const refundedByOrder = new Map(refundTotals.map((row) => [row.orderId, row.refundedCentavos]));
  const queueRows = orderRows.filter(
    (row) => !(row.payableCentavos > 0 && (refundedByOrder.get(row.id) ?? 0) >= row.payableCentavos),
  );
  if (queueRows.length === 0) return [];

  const orderIds = queueRows.map((row) => row.id);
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

  const refundQuantityRows = await db
    .select({ orderItemId: refundLines.orderItemId, quantity: refundLines.quantity })
    .from(refundLines)
    .innerJoin(refunds, eq(refundLines.refundId, refunds.id))
    .where(inArray(refunds.orderId, orderIds));
  const refundedQuantityByItem = new Map<string, number>();
  for (const line of refundQuantityRows) {
    refundedQuantityByItem.set(
      line.orderItemId,
      (refundedQuantityByItem.get(line.orderItemId) ?? 0) + line.quantity,
    );
  }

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
      refundedQuantity: refundedQuantityByItem.get(row.id) ?? 0,
      addOns: addOnsByItem.get(row.id) ?? [],
    });
    itemsByOrder.set(row.orderId, list);
  }

  const statusRank = new Map(QUEUE_STATUSES.map((status, index) => [status, index]));
  return queueRows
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

// Callers must require take_order. Paid orders only (unpaid and cancelled are excluded); never loads Senior/PWD ID data.
export async function getOrdersForHistory(query: {
  startUtc: Date;
  endExclusiveUtc: Date;
  firstName?: string;
}): Promise<OrderHistoryEntry[]> {
  const db = getDb();
  const conditions = [
    gte(orders.createdAt, query.startUtc),
    lt(orders.createdAt, query.endExclusiveUtc),
  ];
  const firstName = query.firstName?.trim();
  if (firstName) {
    const escaped = firstName.replace(/[\\%_]/g, '\\$&');
    conditions.push(ilike(orders.customerFirstName, `%${escaped}%`));
  }

  const orderRows = await db
    .select({
      id: orders.id,
      customerFirstName: orders.customerFirstName,
      fulfillmentStatus: orders.fulfillmentStatus,
      createdAt: orders.createdAt,
      payableCentavos: orders.payableCentavos,
    })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .where(and(...conditions))
    .orderBy(desc(orders.createdAt), desc(orders.id));
  if (orderRows.length === 0) return [];

  const orderIds = orderRows.map((row) => row.id);
  const refundTotals = await db
    .select({
      orderId: refunds.orderId,
      refundedCentavos: sql<number>`coalesce(sum(${refunds.amountCentavos}), 0)::int`,
    })
    .from(refunds)
    .where(inArray(refunds.orderId, orderIds))
    .groupBy(refunds.orderId);
  const refundedByOrder = new Map(
    refundTotals.map((row) => [row.orderId, row.refundedCentavos]),
  );

  const itemRows = await db
    .select({
      orderId: orderItems.orderId,
      productName: products.name,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .innerJoin(products, eq(orderItems.productId, products.id))
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(asc(orderItems.createdAt), asc(orderItems.id));
  const itemsByOrder = new Map<string, OrderHistoryItem[]>();
  for (const row of itemRows) {
    const list = itemsByOrder.get(row.orderId) ?? [];
    list.push({ productName: row.productName, quantity: row.quantity });
    itemsByOrder.set(row.orderId, list);
  }

  return orderRows.map((row) => {
    const refundedCentavos = refundedByOrder.get(row.id) ?? 0;
    return {
      id: row.id,
      customerFirstName: row.customerFirstName,
      fulfillmentStatus: row.fulfillmentStatus as OrderStatus,
      createdAt: row.createdAt,
      payableCentavos: row.payableCentavos,
      refundedCentavos,
      moneyState: deriveMoneyState({
        hasPayment: true,
        refundedCentavos,
        payableCentavos: row.payableCentavos,
      }),
      items: itemsByOrder.get(row.id) ?? [],
    };
  });
}

// Callers must require view_queue. Pending remakes show even when the original order is already Claimed.
// The projection never includes prices, totals, discounts, or payments.
export async function getPendingRemakes(): Promise<QueueRemake[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: remakes.id,
      orderId: orders.id,
      customerFirstName: orders.customerFirstName,
      productName: products.name,
      size: orderItems.size,
      quantity: remakes.quantity,
      reason: remakes.reason,
      recordedAt: remakes.recordedAt,
    })
    .from(remakes)
    .innerJoin(orderItems, eq(remakes.orderItemId, orderItems.id))
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .innerJoin(products, eq(orderItems.productId, products.id))
    .where(eq(remakes.status, 'pending'))
    .orderBy(asc(remakes.recordedAt), asc(remakes.id));
  return rows.map((row) => ({ ...row, size: row.size as 'medio' | 'grande' }));
}
