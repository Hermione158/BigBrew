'use client';

import { useActionState } from 'react';
import { centavosToPesoInput, type MenuCatalogAddOn } from '@/lib/menu/shared';
import { createAddOn, updateAddOn, type MenuActionState } from './actions';
import { MenuFeedback } from './feedback';

const initialState: MenuActionState = {};

const inputClass =
  'w-full min-h-11 rounded-lg border border-stone-300 px-3 py-2 text-base';

function AddOnForm({ addOn }: { addOn: MenuCatalogAddOn }) {
  const [state, action, pending] = useActionState(updateAddOn, initialState);

  return (
    <li className="rounded-xl border border-stone-200 bg-white p-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="addOnId" value={addOn.id} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
          <div>
            <label htmlFor={`addon-name-${addOn.id}`} className="mb-1 block text-sm font-medium">
              Add-on name
            </label>
            <input
              id={`addon-name-${addOn.id}`}
              name="name"
              defaultValue={addOn.name}
              required
              maxLength={100}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor={`addon-price-${addOn.id}`} className="mb-1 block text-sm font-medium">
              Price (₱)
            </label>
            <input
              id={`addon-price-${addOn.id}`}
              name="price"
              type="text"
              inputMode="decimal"
              defaultValue={centavosToPesoInput(addOn.priceCentavos)}
              required
              className={inputClass}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <label htmlFor={`addon-extra-${addOn.id}`} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              id={`addon-extra-${addOn.id}`}
              name="isExtra"
              type="checkbox"
              defaultChecked={addOn.isExtra}
              className="h-5 w-5"
            />
            Offered as a paid extra
          </label>
          <label htmlFor={`addon-active-${addOn.id}`} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              id={`addon-active-${addOn.id}`}
              name="isActive"
              type="checkbox"
              defaultChecked={addOn.isActive}
              className="h-5 w-5"
            />
            Active
          </label>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
        >
          {pending ? 'Saving...' : 'Save add-on'}
        </button>
      </form>
      <MenuFeedback state={state} />
    </li>
  );
}

function CreateAddOnForm() {
  const [state, action, pending] = useActionState(createAddOn, initialState);

  return (
    <li className="rounded-xl border border-dashed border-stone-300 bg-white p-4">
      <form action={action} className="space-y-3" noValidate>
        <h3 className="font-semibold">New add-on</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
          <div>
            <label htmlFor="new-addon-name" className="mb-1 block text-sm font-medium">
              Add-on name
            </label>
            <input
              id="new-addon-name"
              name="name"
              required
              maxLength={100}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="new-addon-price" className="mb-1 block text-sm font-medium">
              Price (₱)
            </label>
            <input
              id="new-addon-price"
              name="price"
              type="text"
              inputMode="decimal"
              required
              className={inputClass}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <label htmlFor="new-addon-extra" className="flex min-h-11 items-center gap-2 text-sm">
            <input
              id="new-addon-extra"
              name="isExtra"
              type="checkbox"
              defaultChecked
              className="h-5 w-5"
            />
            Offered as a paid extra
          </label>
          <label htmlFor="new-addon-active" className="flex min-h-11 items-center gap-2 text-sm">
            <input
              id="new-addon-active"
              name="isActive"
              type="checkbox"
              defaultChecked
              className="h-5 w-5"
            />
            Active
          </label>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
        >
          {pending ? 'Adding...' : 'Add add-on'}
        </button>
      </form>
      <MenuFeedback state={state} />
    </li>
  );
}

export function AddOnManager({ addOns }: { addOns: MenuCatalogAddOn[] }) {
  const paidExtras = addOns.filter((addOn) => addOn.isExtra && addOn.isActive).length;

  return (
    <section aria-labelledby="add-ons-heading" className="space-y-3">
      <div>
        <h2 id="add-ons-heading" className="text-lg font-bold">
          Add-ons
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          {paidExtras} active paid {paidExtras === 1 ? 'extra is' : 'extras are'} offered. Untick “Offered
          as a paid extra” for an add-on that is only used as a category’s free inclusion.
        </p>
      </div>
      <ul className="space-y-3">
        {addOns.map((addOn) => (
          <AddOnForm key={addOn.id} addOn={addOn} />
        ))}
        <CreateAddOnForm />
      </ul>
    </section>
  );
}
