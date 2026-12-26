import { notFound } from 'next/navigation';
import { requirePermission } from '@/lib/auth/current-user';
import { formatPesos, SIZE_LABELS, SUBGROUP_LABELS } from '@/lib/menu/shared';
import { getOrderDetail } from '@/lib/ordering/orders';
import { FRUIT_TEA_BASE_LABELS, ORDER_STATUS_LABELS } from '@/lib/ordering/shared';
import { CancelOrderButton } from './cancel-order-button';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('take_order');
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const order = await getOrderDetail(id);
  if (!order) notFound();

  const createdAt = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(order.createdAt);
  // shortcut: no payments table until Slice 4; the money/refund state is Unpaid for every Slice 3 order.
  const moneyState = 'Unpaid';

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">{order.customerFirstName}</h1>
        <p className="mt-1 text-sm font-medium">
          {ORDER_STATUS_LABELS[order.fulfillmentStatus]} · {moneyState}
        </p>
        <p className="mt-1 text-xs text-stone-600">{createdAt}</p>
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
        {order.discountCentavos > 0 ? (
          <div className="flex justify-between">
            <dt>Discount</dt>
            <dd>−{formatPesos(order.discountCentavos)}</dd>
          </div>
        ) : null}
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

      {order.fulfillmentStatus === 'placed' ? (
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
