import Link from 'next/link';
import { requirePermission } from '@/lib/auth/current-user';
import { formatPesos } from '@/lib/menu/shared';
import {
  resolveOrderHistoryFilter,
  type OrderHistorySearchParams,
} from '@/lib/ordering/order-history';
import { getOrdersForHistory } from '@/lib/ordering/orders';
import {
  MONEY_STATE_LABELS,
  ORDER_STATUS_LABELS,
  type OrderHistoryEntry,
} from '@/lib/ordering/shared';

const inputClass = 'mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm';

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function formatOrderStatus(entry: OrderHistoryEntry) {
  const fulfillment = ORDER_STATUS_LABELS[entry.fulfillmentStatus];
  if (entry.moneyState === 'paid') {
    return entry.fulfillmentStatus === 'paid' ? fulfillment : `${fulfillment} · ${MONEY_STATE_LABELS.paid}`;
  }
  return `${fulfillment} · ${MONEY_STATE_LABELS[entry.moneyState]}`;
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<OrderHistorySearchParams>;
}) {
  await requirePermission('take_order');
  const filter = resolveOrderHistoryFilter(await searchParams);
  const orders = filter.range
    ? await getOrdersForHistory({ ...filter.range, firstName: filter.firstName })
    : [];

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Orders</h1>
        <p className="mt-1 text-sm text-stone-600">
          Paid orders only. Open an order to record a remake or approve a refund.
        </p>
      </div>

      <form
        method="get"
        action="/orders"
        className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            From
            <input type="date" name="from" defaultValue={filter.from} className={inputClass} />
          </label>
          <label className="block text-sm font-medium">
            To
            <input type="date" name="to" defaultValue={filter.to} className={inputClass} />
          </label>
        </div>
        <label className="block text-sm font-medium">
          Customer first name
          <input
            type="search"
            name="firstName"
            defaultValue={filter.firstName}
            placeholder="Optional"
            className={inputClass}
          />
        </label>
        {filter.error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {filter.error}
          </p>
        ) : null}
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-amber-700 px-4 text-sm font-medium text-white"
        >
          Apply
        </button>
      </form>

      {filter.error ? null : orders.length === 0 ? (
        <p className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          No paid orders found for this date range.
        </p>
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => (
            <li key={order.id}>
              <article className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-base font-bold">{order.customerFirstName}</h2>
                  <p className="shrink-0 text-xs text-stone-600">{formatDateTime(order.createdAt)}</p>
                </div>
                <p className="mt-1 text-sm font-medium">{formatOrderStatus(order)}</p>
                <p className="mt-1 text-sm text-stone-600">
                  Payable {formatPesos(order.payableCentavos)}
                  {order.refundedCentavos > 0
                    ? ` · Refunded ${formatPesos(order.refundedCentavos)}`
                    : ''}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  {order.items
                    .map((item) => `${item.quantity}× ${item.productName}`)
                    .join(', ')}
                </p>
                <Link
                  href={`/orders/${order.id}`}
                  className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-medium"
                >
                  Open order
                </Link>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
