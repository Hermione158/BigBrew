import { requirePermission } from '@/lib/auth/current-user';
import { SIZE_LABELS } from '@/lib/menu/shared';
import { getQueueOrders } from '@/lib/ordering/orders';
import {
  FRUIT_TEA_BASE_LABELS,
  ORDER_STATUS_LABELS,
  QUEUE_STATUSES,
  type OrderStatusAction,
  type QueueOrder,
  type QueueStatus,
} from '@/lib/ordering/shared';
import { can } from '@/lib/permissions';
import { QueueActionButton } from './queue-action-button';
import { RefreshQueueButton } from './refresh-queue-button';

function formatQueueTime(date: Date) {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function actionForStatus(status: QueueStatus): OrderStatusAction | null {
  if (status === 'paid') return 'preparing';
  if (status === 'preparing') return 'ready';
  return 'claimed';
}

function QueueCard({
  order,
  canPrepare,
  canClaim,
}: {
  order: QueueOrder;
  canPrepare: boolean;
  canClaim: boolean;
}) {
  const action = actionForStatus(order.fulfillmentStatus);
  const showAction =
    action === 'claimed' ? canClaim && order.fulfillmentStatus === 'ready' : canPrepare;
  const drinkCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <article
      aria-labelledby={`queue-order-${order.id}`}
      className="rounded-xl border border-stone-200 bg-white p-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={`queue-order-${order.id}`} className="text-base font-bold">
          {order.customerFirstName}
        </h3>
        <p className="shrink-0 text-xs text-stone-600">{formatQueueTime(order.createdAt)}</p>
      </div>
      <p className="mt-1 text-sm text-stone-600">
        {drinkCount} {drinkCount === 1 ? 'drink' : 'drinks'}
      </p>
      <ul className="mt-3 space-y-2">
        {order.items.map((item) => (
          <li key={item.id} className="text-sm">
            <p className="font-medium">
              {item.quantity}× {item.productName} · {SIZE_LABELS[item.size]}
            </p>
            <p className="text-stone-600">
              {item.categoryName} · Sugar {item.sugarPercent}%
              {item.fruitTeaBase ? ` · ${FRUIT_TEA_BASE_LABELS[item.fruitTeaBase]}` : ''}
            </p>
            {item.addOns.map((addon) => (
              <p key={`${item.id}-${addon.isIncluded ? 'included' : 'extra'}-${addon.addonId}`}>
                {addon.isIncluded ? 'Included free' : 'Extra'}: {addon.name}
              </p>
            ))}
            {item.note ? <p>Note: {item.note}</p> : null}
          </li>
        ))}
      </ul>
      {showAction && action ? (
        <div className="mt-4">
          <QueueActionButton orderId={order.id} action={action} />
        </div>
      ) : null}
    </article>
  );
}

export default async function QueuePage() {
  const actor = await requirePermission('view_queue');
  const orders = await getQueueOrders();
  const canPrepare = can(actor.role, 'mark_preparing_ready');
  const canClaim = can(actor.role, 'mark_claimed');

  return (
    <section className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Barista Queue</h1>
          <p className="mt-1 text-sm text-stone-600">
            Paid orders first, then Preparing, then Ready. No prices or payment details are shown
            here.
          </p>
        </div>
        <RefreshQueueButton />
      </div>

      {orders.length === 0 ? (
        <p className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          No pending orders.
        </p>
      ) : (
        QUEUE_STATUSES.map((status) => {
          const sectionOrders = orders.filter((order) => order.fulfillmentStatus === status);
          if (sectionOrders.length === 0) return null;
          return (
            <section key={status} aria-labelledby={`queue-section-${status}`} className="space-y-3">
              <h2 id={`queue-section-${status}`} className="text-sm font-bold uppercase tracking-wide">
                {ORDER_STATUS_LABELS[status]} ({sectionOrders.length})
              </h2>
              <ul className="space-y-3">
                {sectionOrders.map((order) => (
                  <li key={order.id}>
                    <QueueCard order={order} canPrepare={canPrepare} canClaim={canClaim} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </section>
  );
}
