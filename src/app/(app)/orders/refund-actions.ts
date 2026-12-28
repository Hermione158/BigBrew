'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { writeAudit } from '@/db/audit';
import { getDb } from '@/db/client';
import { isUniqueViolation } from '@/db/errors';
import {
  discounts,
  orderItems,
  orders,
  payments,
  refundLines,
  refunds,
  remakes,
} from '@/db/schema';
import { requirePermission } from '@/lib/auth/current-user';
import { isSameManilaDay } from '@/lib/ordering/order-history';
import { allocateRefund, deriveMoneyState } from '@/lib/ordering/refunds';
import {
  REMEDY_WINDOW_ERROR,
  type ApproveRefundInput,
  type CompleteRemakeInput,
  type RecordRemakeInput,
} from '@/lib/ordering/shared';
import {
  approveRefundSchema,
  completeRemakeSchema,
  firstIssue,
  recordRemakeSchema,
} from '@/lib/validation';

export type RefundActionState = { error?: string; success?: string; orderId?: string };

// Remake is the default remedy: no money rows and no stock deduction.
export async function recordRemake(input: RecordRemakeInput): Promise<RefundActionState> {
  const actor = await requirePermission('record_remake');
  const parsed = recordRemakeSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = parsed.data;

  let result: RefundActionState;
  try {
    result = await getDb().transaction(async (tx): Promise<RefundActionState> => {
      const [existing] = await tx
        .select({ id: remakes.id, orderId: orderItems.orderId, recordedBy: remakes.recordedBy })
        .from(remakes)
        .innerJoin(orderItems, eq(remakes.orderItemId, orderItems.id))
        .where(eq(remakes.idempotencyKey, data.idempotencyKey))
        .limit(1);
      if (existing) {
        if (existing.recordedBy !== actor.id) {
          return { error: 'This remake request is already in use. Start a new remake.' };
        }
        return { success: 'Remake already recorded.', orderId: existing.orderId };
      }

      const [item] = await tx
        .select({ id: orderItems.id, orderId: orderItems.orderId, quantity: orderItems.quantity })
        .from(orderItems)
        .where(eq(orderItems.id, data.orderItemId))
        .limit(1);
      if (!item) return { error: 'Drink not found.' };

      const [payment] = await tx
        .select({ id: payments.id, markedAt: payments.markedAt })
        .from(payments)
        .where(eq(payments.orderId, item.orderId))
        .limit(1);
      if (!payment) return { error: 'Remakes can only be recorded for paid orders.' };
      if (!isSameManilaDay(payment.markedAt)) return { error: REMEDY_WINDOW_ERROR };

      if (data.quantity > item.quantity) {
        return { error: `Remake quantity cannot be more than the ordered quantity (${item.quantity}).` };
      }

      const [created] = await tx
        .insert(remakes)
        .values({
          idempotencyKey: data.idempotencyKey,
          orderItemId: item.id,
          quantity: data.quantity,
          reason: data.reason,
          status: 'pending',
          recordedBy: actor.id,
        })
        .returning({ id: remakes.id });

      await writeAudit(tx, {
        actorId: actor.id,
        action: 'order.remake_recorded',
        entityType: 'orders',
        entityId: item.orderId,
        beforeData: null,
        afterData: {
          remake_id: created.id,
          order_item_id: item.id,
          quantity: data.quantity,
          reason: data.reason,
          status: 'pending',
          recorded_by: actor.id,
          money_moved: false,
        },
      });

      return {
        success: 'Remake recorded. It is now Pending on the barista queue.',
        orderId: item.orderId,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const [existing] = await getDb()
        .select({ id: remakes.id, orderId: orderItems.orderId, recordedBy: remakes.recordedBy })
        .from(remakes)
        .innerJoin(orderItems, eq(remakes.orderItemId, orderItems.id))
        .where(eq(remakes.idempotencyKey, data.idempotencyKey))
        .limit(1);
      if (existing && existing.recordedBy === actor.id) {
        result = { success: 'Remake already recorded.', orderId: existing.orderId };
      } else {
        result = { error: 'This remake request is already in use. Start a new remake.' };
      }
    } else {
      result = { error: 'Could not record the remake. Try again.' };
    }
  }

  if (result.success) {
    revalidatePath('/queue');
    if (result.orderId) revalidatePath(`/orders/${result.orderId}`);
  }
  return result;
}

export async function completeRemake(input: CompleteRemakeInput): Promise<RefundActionState> {
  const actor = await requirePermission('complete_remake');
  const parsed = completeRemakeSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = parsed.data;

  let result: RefundActionState;
  try {
    result = await getDb().transaction(async (tx): Promise<RefundActionState> => {
      const [remake] = await tx
        .select({ id: remakes.id, status: remakes.status, orderItemId: remakes.orderItemId })
        .from(remakes)
        .where(eq(remakes.id, data.remakeId))
        .for('update')
        .limit(1);
      if (!remake) return { error: 'Remake task not found.' };
      if (remake.status !== 'pending') {
        return { error: 'This remake is already marked Done. Refresh and try again.' };
      }

      const [item] = await tx
        .select({ orderId: orderItems.orderId })
        .from(orderItems)
        .where(eq(orderItems.id, remake.orderItemId))
        .limit(1);
      if (!item) return { error: 'Remake task not found.' };

      const [updated] = await tx
        .update(remakes)
        .set({ status: 'done', completedBy: actor.id, completedAt: new Date() })
        .where(eq(remakes.id, remake.id))
        .returning({ id: remakes.id });
      if (!updated) {
        return { error: 'This remake changed on another device. Refresh and try again.' };
      }

      await writeAudit(tx, {
        actorId: actor.id,
        action: 'order.remake_completed',
        entityType: 'orders',
        entityId: item.orderId,
        beforeData: { remake_id: remake.id, status: 'pending' },
        afterData: { remake_id: remake.id, status: 'done', completed_by: actor.id },
      });

      return { success: 'Remake marked Done.', orderId: item.orderId };
    });
  } catch {
    result = { error: 'Could not update the remake. Try again.' };
  }

  if (result.success) {
    revalidatePath('/queue');
    if (result.orderId) revalidatePath(`/orders/${result.orderId}`);
  }
  return result;
}

// Cash refunds are exceptional and require Manager/Owner approval. The server calculates every amount.
export async function approveRefund(input: ApproveRefundInput): Promise<RefundActionState> {
  const actor = await requirePermission('approve_refund');
  const parsed = approveRefundSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = parsed.data;

  let result: RefundActionState;
  try {
    result = await getDb().transaction(async (tx): Promise<RefundActionState> => {
      const [existing] = await tx
        .select({ id: refunds.id, orderId: refunds.orderId, approvedBy: refunds.approvedBy })
        .from(refunds)
        .where(eq(refunds.idempotencyKey, data.idempotencyKey))
        .limit(1);
      if (existing) {
        if (existing.approvedBy !== actor.id) {
          return { error: 'This refund request is already in use. Start a new refund.' };
        }
        return { success: 'Refund already recorded.', orderId: existing.orderId };
      }

      const [order] = await tx
        .select({
          id: orders.id,
          fulfillmentStatus: orders.fulfillmentStatus,
          payableCentavos: orders.payableCentavos,
        })
        .from(orders)
        .where(eq(orders.id, data.orderId))
        .for('update')
        .limit(1);
      if (!order) return { error: 'Order not found.' };

      const [payment] = await tx
        .select({ id: payments.id, markedAt: payments.markedAt })
        .from(payments)
        .where(eq(payments.orderId, order.id))
        .limit(1);
      if (!payment) return { error: 'Only paid orders can be refunded.' };
      if (!isSameManilaDay(payment.markedAt)) return { error: REMEDY_WINDOW_ERROR };

      const itemRows = await tx
        .select({
          id: orderItems.id,
          quantity: orderItems.quantity,
          unitPriceCentavos: orderItems.unitPriceCentavos,
        })
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .for('update');

      const [discountRow] = await tx
        .select({ rateBps: discounts.rateBps })
        .from(discounts)
        .where(eq(discounts.orderId, order.id))
        .limit(1);
      const discountRateBps = discountRow?.rateBps ?? 0;

      const existingLines = await tx
        .select({
          orderItemId: refundLines.orderItemId,
          quantity: refundLines.quantity,
          amountCentavos: refundLines.amountCentavos,
        })
        .from(refundLines)
        .innerJoin(refunds, eq(refundLines.refundId, refunds.id))
        .where(eq(refunds.orderId, order.id));

      const refundedQtyByItem = new Map<string, number>();
      let alreadyRefundedCentavos = 0;
      for (const line of existingLines) {
        refundedQtyByItem.set(
          line.orderItemId,
          (refundedQtyByItem.get(line.orderItemId) ?? 0) + line.quantity,
        );
        alreadyRefundedCentavos += line.amountCentavos;
      }

      const allocation = allocateRefund({
        items: itemRows.map((row) => ({
          orderItemId: row.id,
          unitPriceCentavos: row.unitPriceCentavos,
          quantity: row.quantity,
          alreadyRefundedQuantity: refundedQtyByItem.get(row.id) ?? 0,
        })),
        payableCentavos: order.payableCentavos,
        alreadyRefundedCentavos,
        discountRateBps,
        request: { orderItemId: data.orderItemId, quantity: data.quantity },
      });
      if (!allocation.ok) return { error: allocation.error };

      const [created] = await tx
        .insert(refunds)
        .values({
          idempotencyKey: data.idempotencyKey,
          orderId: order.id,
          amountCentavos: allocation.amountCentavos,
          reason: data.reason,
          approvedBy: actor.id,
          method: 'cash',
        })
        .returning({ id: refunds.id });

      await tx.insert(refundLines).values(
        allocation.lines.map((line) => ({
          refundId: created.id,
          orderItemId: line.orderItemId,
          quantity: line.quantity,
          amountCentavos: line.amountCentavos,
        })),
      );

      const refundedAfterCentavos = alreadyRefundedCentavos + allocation.amountCentavos;
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'order.refund_approved',
        entityType: 'orders',
        entityId: order.id,
        beforeData: {
          fulfillment_status: order.fulfillmentStatus,
          money_state: deriveMoneyState({
            hasPayment: true,
            refundedCentavos: alreadyRefundedCentavos,
            payableCentavos: order.payableCentavos,
          }),
          refunded_centavos: alreadyRefundedCentavos,
        },
        afterData: {
          refund_id: created.id,
          fulfillment_status: order.fulfillmentStatus,
          money_state: deriveMoneyState({
            hasPayment: true,
            refundedCentavos: refundedAfterCentavos,
            payableCentavos: order.payableCentavos,
          }),
          refunded_centavos: refundedAfterCentavos,
          amount_centavos: allocation.amountCentavos,
          method: 'cash',
          reason: data.reason,
          approved_by: actor.id,
          completes_full_refund: allocation.completesFullRefund,
          lines: allocation.lines.map((line) => ({
            order_item_id: line.orderItemId,
            quantity: line.quantity,
            amount_centavos: line.amountCentavos,
          })),
        },
      });

      return {
        success: allocation.completesFullRefund
          ? 'Full refund recorded. Cash refunded.'
          : 'Partial refund recorded. Cash refunded.',
        orderId: order.id,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const [existing] = await getDb()
        .select({ id: refunds.id, orderId: refunds.orderId, approvedBy: refunds.approvedBy })
        .from(refunds)
        .where(eq(refunds.idempotencyKey, data.idempotencyKey))
        .limit(1);
      if (existing && existing.approvedBy === actor.id) {
        result = { success: 'Refund already recorded.', orderId: existing.orderId };
      } else {
        result = { error: 'This refund request is already in use. Start a new refund.' };
      }
    } else {
      result = { error: 'Could not record the refund. Try again.' };
    }
  }

  if (result.success) {
    revalidatePath('/queue');
    if (result.orderId) revalidatePath(`/orders/${result.orderId}`);
  }
  return result;
}
