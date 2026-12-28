import { notFound } from 'next/navigation';
import { requirePermission } from '@/lib/auth/current-user';
import { formatPesos, SIZE_LABELS, SUBGROUP_LABELS } from '@/lib/menu/shared';
import { isSameManilaDay } from '@/lib/ordering/order-history';
import { getOrderDetail } from '@/lib/ordering/orders';
import {
  DISCOUNT_ID_TYPE_LABELS,
  FRUIT_TEA_BASE_LABELS,
  MONEY_STATE_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  REMAKE_STATUS_LABELS,
  REFUND_METHOD_LABELS,
  type OrderDetailDiscount,
} from '@/lib/ordering/shared';
import { can } from '@/lib/permissions';
import { CancelOrderButton } from './cancel-order-button';
import { DiscountAction, MarkPaidActions } from './order-payment-actions';
import { OrderRefundRemake } from './order-refund-remake';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function DiscountInfo({ discount }: { discount: OrderDetailDiscount }) {
  return (
    <>
      <p className="text-sm">
        Applied by {discount.appliedByName} · {formatDateTime(discount.appliedAt)}
      </p>
      {discount.idType || discount.idNumber ? (
        <p className="text-sm text-stone-600">
          ID
          {discount.idType ? `: ${DISCOUNT_ID_TYPE_LABELS[discount.idType]}` : ''}
          {discount.idNumber ? ` · ${discount.idNumber}` : ''}
        </p>
      ) : null}
    </>
  );
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePermission('take_order');
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const order = await getOrderDetail(id);
  if (!order) notFound();

  const statusLine =
    order.fulfillmentStatus === 'paid' && order.moneyState === 'paid' && order.payment
      ? `${ORDER_STATUS_LABELS.paid} · manually marked as paid by ${order.payment.markedByName}`
      : `${ORDER_STATUS_LABELS[order.fulfillmentStatus]} · ${MONEY_STATE_LABELS[order.moneyState]}`;
  const canTakeAction = order.fulfillmentStatus === 'placed' && !order.payment;
  const canApproveRefund = can(actor.role, 'approve_refund');
  const remedyOpen = order.payment ? isSameManilaDay(order.payment.markedAt) : false;
  const itemNameById = new Map(order.items.map((item) => [item.id, item.productName]));

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">{order.customerFirstName}</h1>
        <p className="mt-1 text-sm font-medium">{statusLine}</p>
        <p className="mt-1 text-xs text-stone-600">{formatDateTime(order.createdAt)}</p>
      </div>

      <section aria-labelledby="order-items-heading" className="space-y-3">
        <h2 id="order-items-heading" className="text-base font-bold">
          Drinks
        </h2>
        <ul className="space-y-3">
          {order.items.map((item) => {
            const included = item.addOns.filter((addon) => addon.isIncluded);
            const extras = item.addOns.filter((addon) => !addon.isIncluded);
            return (
              <li key={item.id} className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="font-semibold">
                  {item.quantity}× {item.productName}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  {item.categoryName}
                  {item.subGroup ? ` · ${SUBGROUP_LABELS[item.subGroup]}` : ''} · {SIZE_LABELS[item.size]} · Sugar{' '}
                  {item.sugarPercent}%
                  {item.fruitTeaBase ? ` · ${FRUIT_TEA_BASE_LABELS[item.fruitTeaBase]}` : ''}
                </p>
                {included.map((addon) => (
                  <p key={`included-${addon.addonId}`} className="mt-1 text-sm">
                    Included free: {addon.name}
                  </p>
                ))}
                {extras.map((addon) => (
                  <p key={`extra-${addon.addonId}`} className="mt-1 text-sm">
                    Extra: {addon.name} (+{formatPesos(addon.priceCentavos)})
                  </p>
                ))}
                {item.note ? <p className="mt-1 text-sm">Note: {item.note}</p> : null}
                {item.refundedQuantity > 0 ? (
                  <p className="mt-1 text-sm font-medium text-red-800">
                    Refunded: {item.refundedQuantity} of {item.quantity}
                  </p>
                ) : null}
                <p className="mt-2 text-sm">
                  {formatPesos(item.unitPriceCentavos)} each · {formatPesos(item.lineTotalCentavos)}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <dl className="space-y-1 rounded-xl border border-stone-200 bg-white p-4 text-sm">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{formatPesos(order.subtotalCentavos)}</dd>
        </div>
        {order.discount ? (
          <div className="flex justify-between">
            <dt>Senior/PWD 20%</dt>
            <dd>−{formatPesos(order.discountCentavos)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt>Exact total</dt>
          <dd>{formatPesos(order.exactTotalCentavos)}</dd>
        </div>
        {order.roundingAdjustmentCentavos > 0 ? (
          <div className="flex justify-between">
            <dt>Truncation adjustment</dt>
            <dd>−{formatPesos(order.roundingAdjustmentCentavos)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between pt-1 text-base font-bold">
          <dt>Payable</dt>
          <dd>{formatPesos(order.payableCentavos)}</dd>
        </div>
      </dl>

      {canTakeAction ? (
        <section aria-labelledby="discount-heading" className="space-y-2">
          <h2 id="discount-heading" className="text-base font-bold">
            Senior/PWD discount
          </h2>
          {order.discount ? (
            <>
              <DiscountInfo discount={order.discount} />
              <button
                type="button"
                disabled
                className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium text-stone-500"
              >
                Discount applied
              </button>
            </>
          ) : (
            <DiscountAction orderId={order.id} />
          )}
        </section>
      ) : order.discount ? (
        <section aria-labelledby="discount-heading" className="space-y-1">
          <h2 id="discount-heading" className="text-base font-bold">
            Senior/PWD discount
          </h2>
          <DiscountInfo discount={order.discount} />
        </section>
      ) : null}

      {canTakeAction ? (
        <MarkPaidActions orderId={order.id} payableCentavos={order.payableCentavos} />
      ) : null}

      {order.payment ? (
        <section
          aria-labelledby="payment-heading"
          className="space-y-1 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h2 id="payment-heading" className="text-base font-bold">
            Payment
          </h2>
          <p className="text-sm font-medium">
            {PAYMENT_METHOD_LABELS[order.payment.method]} {formatPesos(order.payment.amountCentavos)}
          </p>
          <p className="text-sm text-stone-600">
            Manually marked as paid by {order.payment.markedByName} ·{' '}
            {formatDateTime(order.payment.markedAt)}
          </p>
          <p className="text-sm text-stone-600">Order sent to barista queue.</p>
          {order.refundedCentavos > 0 ? (
            <p className="text-sm font-medium">
              Refunded in cash: {formatPesos(order.refundedCentavos)} of{' '}
              {formatPesos(order.payableCentavos)}
            </p>
          ) : null}
        </section>
      ) : null}

      {order.payment ? (
        <OrderRefundRemake
          orderId={order.id}
          actorName={actor.name}
          payableCentavos={order.payableCentavos}
          refundedCentavos={order.refundedCentavos}
          discountRateBps={order.discount?.rateBps ?? 0}
          drinks={order.items.map((item) => ({
            id: item.id,
            productName: item.productName,
            quantity: item.quantity,
            refundedQuantity: item.refundedQuantity,
            unitPriceCentavos: item.unitPriceCentavos,
          }))}
          canApproveRefund={canApproveRefund}
          remedyOpen={remedyOpen}
        />
      ) : null}

      {order.refunds.length > 0 ? (
        <section
          aria-labelledby="refunds-heading"
          className="space-y-2 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h2 id="refunds-heading" className="text-base font-bold">
            Refunds
          </h2>
          <ul className="space-y-3">
            {order.refunds.map((refund) => (
              <li key={refund.id} className="text-sm">
                <p className="font-medium">
                  {formatPesos(refund.amountCentavos)} · {REFUND_METHOD_LABELS[refund.method]}
                </p>
                <p className="text-stone-600">
                  Approved by {refund.approvedByName} · {formatDateTime(refund.createdAt)}
                </p>
                <p>Reason: {refund.reason}</p>
                {refund.lines.map((line) => (
                  <p key={`${refund.id}-${line.orderItemId}`} className="text-stone-600">
                    {line.quantity}× {itemNameById.get(line.orderItemId) ?? 'Drink'} ·{' '}
                    {formatPesos(line.amountCentavos)}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {order.remakes.length > 0 ? (
        <section
          aria-labelledby="remakes-heading"
          className="space-y-2 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h2 id="remakes-heading" className="text-base font-bold">
            Remakes
          </h2>
          <ul className="space-y-3">
            {order.remakes.map((remake) => (
              <li key={remake.id} className="text-sm">
                <p className="font-medium">
                  {remake.quantity}× {itemNameById.get(remake.orderItemId) ?? 'Drink'} ·{' '}
                  {REMAKE_STATUS_LABELS[remake.status]}
                </p>
                <p className="text-stone-600">
                  Recorded by {remake.recordedByName} · {formatDateTime(remake.recordedAt)}
                </p>
                {remake.status === 'done' && remake.completedAt ? (
                  <p className="text-stone-600">
                    Done by {remake.completedByName ?? 'staff'} · {formatDateTime(remake.completedAt)}
                  </p>
                ) : null}
                <p>Reason: {remake.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {canTakeAction ? (
        <section aria-labelledby="cancel-order-heading" className="space-y-2">
          <h2 id="cancel-order-heading" className="text-base font-bold">
            Cancel order
          </h2>
          <p className="text-sm text-stone-600">Cancelling is only possible before payment.</p>
          <CancelOrderButton orderId={order.id} />
        </section>
      ) : null}
    </section>
  );
}
