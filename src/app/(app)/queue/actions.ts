'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { writeAudit } from '@/db/audit';
import { getDb } from '@/db/client';
import { orders, refunds } from '@/db/schema';
import { requirePermission } from '@/lib/auth/current-user';
import {
  ORDER_STATUS_ACTION_FROM,
  ORDER_STATUS_LABELS,
  type AdvanceOrderStatusInput,
  type OrderStatusAction,
} from '@/lib/ordering/shared';
import { advanceOrderStatusSchema, firstIssue } from '@/lib/validation';

export type QueueActionState = { error?: string; success?: string };

export async function advanceOrderStatus(input: AdvanceOrderStatusInput): Promise<QueueActionState> {
  const action = (input as { status?: OrderStatusAction } | null)?.status;
  const actor = await requirePermission(
    action === 'claimed' ? 'mark_claimed' : 'mark_preparing_ready',
  );
  const parsed = advanceOrderStatusSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = parsed.data;
  const from = ORDER_STATUS_ACTION_FROM[data.status];

  let result: QueueActionState;
  try {
    result = await getDb().transaction(async (tx) => {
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

      // Fully refunded orders leave the queue and cannot advance (including marking Claimed).
      const [refundTotal] = await tx
        .select({
          refundedCentavos: sql<number>`coalesce(sum(${refunds.amountCentavos}), 0)::int`,
        })
        .from(refunds)
        .where(eq(refunds.orderId, order.id));
      if (
        order.payableCentavos > 0 &&
        refundTotal.refundedCentavos >= order.payableCentavos
      ) {
        return {
          error: `This order is fully refunded and cannot be marked ${ORDER_STATUS_LABELS[data.status]}.`,
        };
      }

      if (order.fulfillmentStatus !== from) {
        const current = ORDER_STATUS_LABELS[order.fulfillmentStatus as keyof typeof ORDER_STATUS_LABELS];
        return {
          error: `This order is ${current ?? 'no longer available'}, not ${ORDER_STATUS_LABELS[from]}. Refresh and try again.`,
        };
      }

      const [updated] = await tx
        .update(orders)
        .set({ fulfillmentStatus: data.status, updatedAt: new Date() })
        .where(and(eq(orders.id, order.id), eq(orders.fulfillmentStatus, from)))
        .returning({ id: orders.id });
      if (!updated) {
        return { error: 'Order changed on another device. Refresh and try again.' };
      }

      await writeAudit(tx, {
        actorId: actor.id,
        action: 'order.status_changed',
        entityType: 'orders',
        entityId: order.id,
        beforeData: { fulfillment_status: from },
        afterData: { fulfillment_status: data.status },
      });
      return { success: `Order marked ${ORDER_STATUS_LABELS[data.status]}.` };
    });
  } catch {
    result = { error: 'Could not update the order status. Try again.' };
  }

  if (result.success) {
    revalidatePath('/queue');
    revalidatePath(`/orders/${data.orderId}`);
  }
  return result;
}
