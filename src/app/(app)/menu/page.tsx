import { requirePermission } from '@/lib/auth/current-user';
import { getMenuCatalog } from '@/lib/menu/catalog';
import { AddOnManager } from './add-on-manager';
import { CategoryCard } from './category-manager';

export default async function MenuPage() {
  await requirePermission('manage_menu');
  const catalog = await getMenuCatalog();

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Menu</h1>
        <p className="mt-1 text-sm text-stone-600">
          Edit prices, availability, flavors, and add-ons. Every change is recorded in the audit log.
        </p>
      </div>

      {catalog.categories.length === 0 ? (
        <p className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          No menu categories yet. Ask the administrator to run the menu seed.
        </p>
      ) : (
        <div className="space-y-4">
          {catalog.categories.map((category) => (
            <CategoryCard key={category.id} category={category} addOns={catalog.addOns} />
          ))}
        </div>
      )}

      <AddOnManager addOns={catalog.addOns} />
    </section>
  );
}
