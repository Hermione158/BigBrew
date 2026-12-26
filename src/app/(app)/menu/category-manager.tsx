'use client';

import { useActionState } from 'react';
import {
  centavosToPesoInput,
  PRODUCT_SUBGROUPS,
  SIZE_LABELS,
  SUBGROUP_LABELS,
  type MenuCatalogAddOn,
  type MenuCatalogCategory,
  type MenuCatalogPrice,
  type MenuCatalogProduct,
} from '@/lib/menu/shared';
import {
  createProduct,
  setIncludedAddOn,
  updateCategory,
  updatePrice,
  updateProduct,
  type MenuActionState,
} from './actions';
import { MenuFeedback } from './feedback';

const initialState: MenuActionState = {};
const inputClass = 'w-full min-h-11 rounded-lg border border-stone-300 px-3 py-2 text-base';
const checkboxClass = 'h-5 w-5';

function CategorySettingsForm({ category }: { category: MenuCatalogCategory }) {
  const [state, action, pending] = useActionState(updateCategory, initialState);

  return (
    <>
      <form action={action} className="mt-4 space-y-3 border-t border-stone-200 pt-4">
        <input type="hidden" name="categoryId" value={category.id} />
        <h3 className="text-sm font-semibold">Category settings</h3>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div>
            <label htmlFor={`category-order-${category.id}`} className="mb-1 block text-sm font-medium">
              Display order
            </label>
            <input
              id={`category-order-${category.id}`}
              name="displayOrder"
              type="number"
              inputMode="numeric"
              min={0}
              max={999}
              step={1}
              required
              defaultValue={category.displayOrder}
              className="min-h-11 w-28 rounded-lg border border-stone-300 px-3 py-2 text-base"
            />
          </div>
          <label
            htmlFor={`category-active-${category.id}`}
            className="flex min-h-11 items-center gap-2 text-sm"
          >
            <input
              id={`category-active-${category.id}`}
              name="isActive"
              type="checkbox"
              defaultChecked={category.isActive}
              className={checkboxClass}
            />
            Active
          </label>
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
          >
            {pending ? 'Saving...' : 'Save category'}
          </button>
        </div>
      </form>
      <MenuFeedback state={state} />
    </>
  );
}

function PriceForm({ categoryName, price }: { categoryName: string; price: MenuCatalogPrice }) {
  const [state, action, pending] = useActionState(updatePrice, initialState);

  return (
    <div>
      <form
        id={`price-form-${price.id}`}
        action={action}
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <input type="hidden" name="priceRuleId" value={price.id} />
        <div className="flex-1">
          <label htmlFor={`price-${price.id}`} className="mb-1 block text-sm font-medium">
            {SIZE_LABELS[price.size]} price (₱)
          </label>
          <input
            id={`price-${price.id}`}
            name="price"
            type="text"
            inputMode="decimal"
            required
            defaultValue={centavosToPesoInput(price.priceCentavos)}
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          aria-label={`Save ${categoryName} ${SIZE_LABELS[price.size]} price`}
          className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
        >
          {pending ? 'Saving...' : 'Save price'}
        </button>
      </form>
      <MenuFeedback state={state} />
    </div>
  );
}

function IncludedAddOnForm({
  category,
  addOns,
}: {
  category: MenuCatalogCategory;
  addOns: MenuCatalogAddOn[];
}) {
  const [state, action, pending] = useActionState(setIncludedAddOn, initialState);

  if (addOns.length === 0) {
    return <p className="text-sm text-stone-600">Add an add-on below before setting a free inclusion.</p>;
  }

  return (
    <>
      <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <input type="hidden" name="categoryId" value={category.id} />
        <div className="flex-1">
          <label htmlFor={`included-${category.id}`} className="mb-1 block text-sm font-medium">
            Free included add-on
          </label>
          <select
            id={`included-${category.id}`}
            name="addonId"
            required
            defaultValue={category.includedAddOnId ?? ''}
            className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
          >
            <option value="" disabled>
              Select add-on
            </option>
            {addOns.map((addOn) => (
              <option
                key={addOn.id}
                value={addOn.id}
                disabled={!addOn.isActive && addOn.id !== category.includedAddOnId}
              >
                {addOn.name}
                {addOn.isExtra ? '' : ' (included-only)'}
                {addOn.isActive ? '' : ' (inactive)'}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
        >
          {pending ? 'Saving...' : 'Save included add-on'}
        </button>
      </form>
      <MenuFeedback state={state} />
    </>
  );
}

function SubGroupSelect({ id, defaultValue }: { id: string; defaultValue: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        Sub-group
      </label>
      <select
        id={id}
        name="subGroup"
        required
        defaultValue={defaultValue}
        className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
      >
        <option value="" disabled>
          Select sub-group
        </option>
        {PRODUCT_SUBGROUPS.map((subGroup) => (
          <option key={subGroup} value={subGroup}>
            {SUBGROUP_LABELS[subGroup]}
          </option>
        ))}
      </select>
    </div>
  );
}

function ProductForm({ product, isPraf }: { product: MenuCatalogProduct; isPraf: boolean }) {
  const [state, action, pending] = useActionState(updateProduct, initialState);

  return (
    <li className="rounded-lg border border-stone-200 p-3">
      <form action={action} className="space-y-3">
        <input type="hidden" name="productId" value={product.id} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`product-name-${product.id}`} className="mb-1 block text-sm font-medium">
              Flavor name
            </label>
            <input
              id={`product-name-${product.id}`}
              name="name"
              required
              maxLength={100}
              defaultValue={product.name}
              className={inputClass}
            />
          </div>
          {isPraf ? (
            <SubGroupSelect
              id={`product-subgroup-${product.id}`}
              defaultValue={product.subGroup ?? ''}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <label
            htmlFor={`product-active-${product.id}`}
            className="flex min-h-11 items-center gap-2 text-sm"
          >
            <input
              id={`product-active-${product.id}`}
              name="isActive"
              type="checkbox"
              defaultChecked={product.isActive}
              className={checkboxClass}
            />
            Active
          </label>
          <button
            type="submit"
            disabled={pending}
            aria-label={`Save flavor ${product.name}`}
            className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
          >
            {pending ? 'Saving...' : 'Save flavor'}
          </button>
        </div>
      </form>
      <MenuFeedback state={state} />
    </li>
  );
}

function CreateProductForm({ categoryId, isPraf }: { categoryId: string; isPraf: boolean }) {
  const [state, action, pending] = useActionState(createProduct, initialState);

  return (
    <li className="rounded-lg border border-dashed border-stone-300 p-3">
      <form action={action} className="space-y-3" noValidate>
        <h4 className="text-sm font-semibold">Add flavor</h4>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`new-product-name-${categoryId}`} className="mb-1 block text-sm font-medium">
              Flavor name
            </label>
            <input
              id={`new-product-name-${categoryId}`}
              name="name"
              required
              maxLength={100}
              className={inputClass}
            />
          </div>
          {isPraf ? (
            <SubGroupSelect id={`new-product-subgroup-${categoryId}`} defaultValue="" />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <label
            htmlFor={`new-product-active-${categoryId}`}
            className="flex min-h-11 items-center gap-2 text-sm"
          >
            <input
              id={`new-product-active-${categoryId}`}
              name="isActive"
              type="checkbox"
              defaultChecked
              className={checkboxClass}
            />
            Active
          </label>
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
          >
            {pending ? 'Adding...' : 'Add flavor'}
          </button>
        </div>
      </form>
      <MenuFeedback state={state} />
    </li>
  );
}

export function CategoryCard({
  category,
  addOns,
}: {
  category: MenuCatalogCategory;
  addOns: MenuCatalogAddOn[];
}) {
  const isPraf = category.name === 'Praf';

  return (
    <section
      aria-labelledby={`category-${category.id}`}
      className="rounded-xl border border-stone-200 bg-white p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 id={`category-${category.id}`} className="text-lg font-bold">
          {category.name}
        </h2>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
            category.isActive ? 'bg-green-100 text-green-900' : 'bg-stone-200 text-stone-700'
          }`}
        >
          {category.isActive ? 'Active' : 'Inactive'}
        </span>
      </div>

      <CategorySettingsForm category={category} />

      <div className="mt-4 space-y-3 border-t border-stone-200 pt-4">
        <h3 className="text-sm font-semibold">Prices</h3>
        {category.prices.length === 0 ? (
          <p className="text-sm text-stone-600">No prices configured.</p>
        ) : (
          category.prices.map((price) => (
            <PriceForm key={price.id} categoryName={category.name} price={price} />
          ))
        )}
      </div>

      <div className="mt-4 space-y-2 border-t border-stone-200 pt-4">
        <h3 className="text-sm font-semibold">Free included add-on</h3>
        <IncludedAddOnForm category={category} addOns={addOns} />
      </div>

      <div className="mt-4 space-y-3 border-t border-stone-200 pt-4">
        <h3 className="text-sm font-semibold">Flavors ({category.products.length})</h3>
        {category.products.length === 0 ? (
          <p className="text-sm text-stone-600">No flavors yet.</p>
        ) : (
          <ul className="space-y-3">
            {category.products.map((product) => (
              <ProductForm key={product.id} product={product} isPraf={isPraf} />
            ))}
          </ul>
        )}
        <ul>
          <CreateProductForm categoryId={category.id} isPraf={isPraf} />
        </ul>
      </div>
    </section>
  );
}
