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
import type {
  DiscountIdType,
  FruitTeaBase,
  OrderDetail,
  OrderDetailItemAddOn,
  OrderStatus,
  PaymentMethod,
  SugarPercent,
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
