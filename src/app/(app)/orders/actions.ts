'use server';

import { eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { writeAudit } from '@/db/audit';
import { getDb } from '@/db/client';
import { isUniqueViolation } from '@/db/errors';
import {
  addOns,
  categories,
  includedAddOns,
  itemAddOns,
  orderItems,
  orders,
  priceRules,
  products,
} from '@/db/schema';
import { requirePermission } from '@/lib/auth/current-user';
import { calculateOrderTotals } from '@/lib/ordering/pricing';
import {
  FRUIT_TEA_CATEGORY_NAME,
  MAX_CENTAVOS,
  type CreateOrderInput,
  type FruitTeaBase,
  type SugarPercent,
} from '@/lib/ordering/shared';
import { cancelOrderSchema, createOrderSchema, firstIssue } from '@/lib/validation';

export type OrderActionState = { error?: string; success?: string; orderId?: string };

export async function createOrder(input: CreateOrderInput): Promise<OrderActionState> {
  const actor = await requirePermission('take_order');
  const parsed = createOrderSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = parsed.data;

  try {
    return await getDb().transaction(async (tx): Promise<OrderActionState> => {
      // A retried confirmation returns the order that was already saved for this actor.
      const [existing] = await tx
        .select({ id: orders.id, createdBy: orders.createdBy })
        .from(orders)
        .where(eq(orders.idempotencyKey, data.idempotencyKey))
        .limit(1);
      if (existing) {
        if (existing.createdBy !== actor.id) {
          return { error: 'This order confirmation is already in use. Start a new order.' };
        }
        return { success: 'Order already confirmed.', orderId: existing.id };
      }

      const categoryRows = await tx
        .select({ id: categories.id, name: categories.name, isActive: categories.isActive })
        .from(categories);
      const categoryById = new Map(categoryRows.map((row) => [row.id, row]));
      const productIds = [...new Set(data.items.map((item) => item.productId))];
      const productRows = await tx
        .select({
          id: products.id,
          categoryId: products.categoryId,
          name: products.name,
          isActive: products.isActive,
        })
        .from(products)
        .where(inArray(products.id, productIds));
      const productById = new Map(productRows.map((row) => [row.id, row]));
      const priceRows = await tx
        .select({
          categoryId: priceRules.categoryId,
          size: priceRules.size,
          priceCentavos: priceRules.priceCentavos,
        })
        .from(priceRules);
      const priceByCategorySize = new Map(
        priceRows.map((row) => [`${row.categoryId}:${row.size}`, row.priceCentavos]),
      );
      const includedRows = await tx
        .select({ categoryId: includedAddOns.categoryId, id: addOns.id, name: addOns.name })
        .from(includedAddOns)
        .innerJoin(addOns, eq(includedAddOns.addonId, addOns.id))
        .where(eq(addOns.isActive, true));
      const includedByCategory = new Map(includedRows.map((row) => [row.categoryId, row]));
      const extraIds = [...new Set(data.items.flatMap((item) => item.extraAddonIds))];
      const extraRows =
        extraIds.length > 0
          ? await tx
              .select({
                id: addOns.id,
                name: addOns.name,
                priceCentavos: addOns.priceCentavos,
                isExtra: addOns.isExtra,
                isActive: addOns.isActive,
              })
              .from(addOns)
              .where(inArray(addOns.id, extraIds))
          : [];
      const extraById = new Map(extraRows.map((row) => [row.id, row]));

      const prepared = [];
      for (const item of data.items) {
        const product = productById.get(item.productId);
        const category = product ? categoryById.get(product.categoryId) : undefined;
        if (!product || !product.isActive || !category || !category.isActive) {
          return { error: 'A selected flavor is no longer available. Remove it and try again.' };
        }
        const basePriceCentavos = priceByCategorySize.get(`${category.id}:${item.size}`);
        if (basePriceCentavos === undefined) {
          return { error: 'The selected size is not available for that category.' };
        }
        const isFruitTea = category.name === FRUIT_TEA_CATEGORY_NAME;
        if (isFruitTea && !item.fruitTeaBase) {
          return { error: 'Choose Tea-Based or Water-Based for Fruit Tea.' };
        }
        if (!isFruitTea && item.fruitTeaBase) {
          return { error: 'Tea-Based/Water-Based only applies to Fruit Tea.' };
        }
        const extras = [];
        for (const addonId of item.extraAddonIds) {
          const addon = extraById.get(addonId);
          // No free extras: only active paid extras with a price above 0 can be added.
          if (!addon || !addon.isActive || !addon.isExtra || addon.priceCentavos <= 0) {
            return { error: 'A selected add-on is no longer available. Remove it and try again.' };
          }
          extras.push(addon);
        }
        prepared.push({
          productId: product.id,
          productName: product.name,
          categoryId: category.id,
          categoryName: category.name,
          size: item.size,
          sugarPercent: item.sugarPercent as SugarPercent,
          fruitTeaBase: item.fruitTeaBase as FruitTeaBase | null,
          note: item.note,
          quantity: item.quantity,
          basePriceCentavos,
          extras,
          included: includedByCategory.get(category.id) ?? null,
        });
      }

      const totals = calculateOrderTotals(
        prepared.map((line) => ({
          basePriceCentavos: line.basePriceCentavos,
          extraAddonPricesCentavos: line.extras.map((extra) => extra.priceCentavos),
          quantity: line.quantity,
        })),
        0,
      );
      const tooLarge =
        totals.lines.some(
          (line) => line.unitPriceCentavos > MAX_CENTAVOS || line.lineTotalCentavos > MAX_CENTAVOS,
        ) ||
        totals.subtotalCentavos > MAX_CENTAVOS ||
        totals.exactTotalCentavos > MAX_CENTAVOS ||
        totals.payableCentavos > MAX_CENTAVOS;
      if (tooLarge) return { error: 'This order total is too large to record.' };

      const [created] = await tx
        .insert(orders)
        .values({
          idempotencyKey: data.idempotencyKey,
          customerFirstName: data.customerFirstName,
          createdBy: actor.id,
          subtotalCentavos: totals.subtotalCentavos,
          discountCentavos: totals.discountCentavos,
          exactTotalCentavos: totals.exactTotalCentavos,
          payableCentavos: totals.payableCentavos,
          roundingAdjustmentCentavos: totals.roundingAdjustmentCentavos,
        })
        .returning({ id: orders.id });

      const auditItems = [];
      for (const [index, line] of prepared.entries()) {
        const pricing = totals.lines[index];
        const [itemRow] = await tx
          .insert(orderItems)
          .values({
            orderId: created.id,
            productId: line.productId,
            categoryId: line.categoryId,
            size: line.size,
            sugarPercent: line.sugarPercent,
            fruitTeaBase: line.fruitTeaBase,
            note: line.note,
            quantity: line.quantity,
            basePriceCentavos: line.basePriceCentavos,
            unitPriceCentavos: pricing.unitPriceCentavos,
            lineTotalCentavos: pricing.lineTotalCentavos,
          })
          .returning({ id: orderItems.id });
        const addonValues = [];
        if (line.included) {
          addonValues.push({
            orderItemId: itemRow.id,
            addonId: line.included.id,
            isIncluded: true,
            priceCentavos: 0,
          });
        }
        for (const extra of line.extras) {
          addonValues.push({
            orderItemId: itemRow.id,
            addonId: extra.id,
            isIncluded: false,
            priceCentavos: extra.priceCentavos,
          });
        }
        if (addonValues.length > 0) await tx.insert(itemAddOns).values(addonValues);
        auditItems.push({
          product_id: line.productId,
          product_name: line.productName,
          category_id: line.categoryId,
          category_name: line.categoryName,
          size: line.size,
          sugar_percent: line.sugarPercent,
          fruit_tea_base: line.fruitTeaBase,
          note: line.note,
          quantity: line.quantity,
          base_price_centavos: line.basePriceCentavos,
          unit_price_centavos: pricing.unitPriceCentavos,
          line_total_centavos: pricing.lineTotalCentavos,
          included_addon_id: line.included?.id ?? null,
          extra_addon_ids: line.extras.map((extra) => extra.id),
        });
      }

      await writeAudit(tx, {
        actorId: actor.id,
        action: 'order.created',
        entityType: 'orders',
        entityId: created.id,
        beforeData: null,
        afterData: {
          customer_first_name: data.customerFirstName,
          fulfillment_status: 'placed',
          subtotal_centavos: totals.subtotalCentavos,
          discount_centavos: totals.discountCentavos,
          exact_total_centavos: totals.exactTotalCentavos,
          payable_centavos: totals.payableCentavos,
          rounding_adjustment_centavos: totals.roundingAdjustmentCentavos,
          items: auditItems,
        },
      });

      return { success: 'Order placed.', orderId: created.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const [existing] = await getDb()
        .select({ id: orders.id, createdBy: orders.createdBy })
        .from(orders)
        .where(eq(orders.idempotencyKey, data.idempotencyKey))
        .limit(1);
      if (existing && existing.createdBy === actor.id) {
        return { success: 'Order already confirmed.', orderId: existing.id };
      }
      return { error: 'This order confirmation is already in use. Start a new order.' };
    }
    return { error: 'Could not place the order. Try again.' };
  }
}

export async function cancelOrder(
  _prev: OrderActionState,
  formData: FormData,
): Promise<OrderActionState> {
  const actor = await requirePermission('take_order');
  const parsed = cancelOrderSchema.safeParse({ orderId: formData.get('orderId') });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: OrderActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, parsed.data.orderId))
        .for('update')
        .limit(1);
      if (!before) return { error: 'Order not found.' };
      // shortcut: only 'placed' orders have no payment yet; when payments arrive in Slice 4, also require no payment row.
      if (before.fulfillmentStatus !== 'placed') {
        return { error: 'Only unpaid Placed orders can be cancelled.' };
      }
      await tx
        .update(orders)
        .set({ fulfillmentStatus: 'cancelled', updatedAt: new Date() })
        .where(eq(orders.id, before.id));
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'order.cancelled',
        entityType: 'orders',
        entityId: before.id,
        beforeData: { fulfillment_status: before.fulfillmentStatus },
        afterData: { fulfillment_status: 'cancelled' },
      });
      return { success: 'Order cancelled.' };
    });
  } catch {
    result = { error: 'Could not cancel the order. Try again.' };
  }

  if (result.success) {
    revalidatePath(`/orders/${parsed.data.orderId}`);
    revalidatePath('/orders/new');
  }
  return result;
}
