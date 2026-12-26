import { asc, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { addOns, categories, itemAddOns, orderItems, orders, products } from '@/db/schema';
import type { ProductSubGroup } from '@/lib/menu/shared';
import type {
  FruitTeaBase,
  OrderDetail,
  OrderDetailItemAddOn,
  OrderStatus,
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
