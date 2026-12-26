import { requirePermission } from '@/lib/auth/current-user';
import { getOrderingMenu } from '@/lib/menu/catalog';
import { OrderBuilder } from './order-builder';

export default async function NewOrderPage() {
  await requirePermission('take_order');
  const menu = await getOrderingMenu();

  return (
    <section>
      <h1 className="text-xl font-bold">New order</h1>
      <p className="mt-1 text-sm text-stone-600">
        Build the order, then confirm to save it as Placed. The server calculates the prices.
      </p>
      {menu.categories.length === 0 ? (
        <p className="mt-4 rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          No active menu items yet. Ask the owner or manager to activate the menu.
        </p>
      ) : (
        <OrderBuilder menu={menu} />
      )}
    </section>
  );
}
