'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import {
  formatPesos,
  SIZE_LABELS,
  SUBGROUP_LABELS,
  type DrinkSize,
  type OrderingMenu,
  type ProductSubGroup,
} from '@/lib/menu/shared';
import {
  FRUIT_TEA_BASE_LABELS,
  FRUIT_TEA_BASES,
  FRUIT_TEA_CATEGORY_NAME,
  MAX_LINE_QUANTITY,
  MAX_NOTE_LENGTH,
  SUGAR_PERCENTS,
  type CreateOrderInput,
  type FruitTeaBase,
  type SugarPercent,
} from '@/lib/ordering/shared';
import { customerFirstNameSchema, firstIssue } from '@/lib/validation';
import { createOrder } from '../actions';

type CartLine = {
  key: string;
  productId: string;
  categoryId: string;
  size: DrinkSize;
  sugarPercent: SugarPercent;
  fruitTeaBase: FruitTeaBase | null;
  extraAddonIds: string[];
  note: string;
  quantity: number;
};

const inputClass = 'w-full min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base';

// Owner confirmed 2026-12-26: Praf flavors are shown separated, Cream-Based first then Coffee-Based.
const FLAVOR_GROUP_ORDER: readonly ProductSubGroup[] = ['cream_based', 'coffee_based'];

function chipClass(selected: boolean) {
  return `min-h-11 rounded-lg border px-3 text-sm font-medium disabled:opacity-60 ${
    selected ? 'border-amber-700 bg-amber-700 text-white' : 'border-stone-300 bg-white'
  }`;
}

export function OrderBuilder({ menu }: { menu: OrderingMenu }) {
  const router = useRouter();
  const [firstName, setFirstName] = useState('');
  const [firstNameError, setFirstNameError] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [size, setSize] = useState<DrinkSize | null>(null);
  const [sugarPercent, setSugarPercent] = useState<SugarPercent | null>(null);
  const [fruitTeaBase, setFruitTeaBase] = useState<FruitTeaBase | null>(null);
  const [extraAddonIds, setExtraAddonIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const idempotencyKeyRef = useRef<string | null>(null);

  const categoryById = new Map(menu.categories.map((category) => [category.id, category]));
  const productById = new Map(
    menu.categories.flatMap((category) => category.products).map((product) => [product.id, product]),
  );
  const extraAddonById = new Map(menu.extraAddOns.map((addon) => [addon.id, addon]));

  const category = categoryId ? (categoryById.get(categoryId) ?? null) : null;
  const flavors = category?.products ?? [];
  const hasFlavorGroups = flavors.some((flavor) => flavor.subGroup !== null);
  const product = productId ? (productById.get(productId) ?? null) : null;
  const isFruitTea = category?.name === FRUIT_TEA_CATEGORY_NAME;
  const basePrice = category?.prices.find((price) => price.size === size)?.priceCentavos ?? null;
  const extrasPrice = extraAddonIds.reduce(
    (sum, id) => sum + (extraAddonById.get(id)?.priceCentavos ?? 0),
    0,
  );
  const unitPrice = basePrice === null ? null : basePrice + extrasPrice;

  function linePrice(line: CartLine) {
    const lineCategory = categoryById.get(line.categoryId);
    const base = lineCategory?.prices.find((price) => price.size === line.size)?.priceCentavos ?? 0;
    const extras = line.extraAddonIds.reduce(
      (sum, id) => sum + (extraAddonById.get(id)?.priceCentavos ?? 0),
      0,
    );
    return base + extras;
  }

  const cartTotal = cart.reduce((sum, line) => sum + linePrice(line) * line.quantity, 0);

  function resetSelection() {
    setCategoryId(null);
    setProductId(null);
    setSize(null);
    setSugarPercent(null);
    setFruitTeaBase(null);
    setExtraAddonIds([]);
    setNote('');
    setQuantity(1);
  }

  function cartChanged() {
    idempotencyKeyRef.current = null;
    setError(null);
  }

  function selectCategory(nextCategoryId: string) {
    setCategoryId(nextCategoryId);
    setProductId(null);
    setSize(null);
    setSugarPercent(null);
    setFruitTeaBase(null);
    setExtraAddonIds([]);
    setNote('');
    setQuantity(1);
    setError(null);
  }

  function flavorButtons(list: typeof flavors) {
    return list.map((flavor) => (
      <button
        key={flavor.id}
        type="button"
        aria-pressed={productId === flavor.id}
        className={chipClass(productId === flavor.id)}
        onClick={() => {
          setProductId(flavor.id);
          setError(null);
        }}
      >
        {flavor.name}
      </button>
    ));
  }

  function toggleExtraAddon(addonId: string) {
    setExtraAddonIds((current) =>
      current.includes(addonId) ? current.filter((id) => id !== addonId) : [...current, addonId],
    );
  }

  function addOrUpdateLine() {
    setError(null);
    if (!category || !product) {
      setError('Select a category and flavor.');
      return;
    }
    if (!size) {
      setError('Select a size.');
      return;
    }
    if (sugarPercent === null) {
      setError('Select a sugar level.');
      return;
    }
    if (isFruitTea && !fruitTeaBase) {
      setError('Choose Tea-Based or Water-Based for Fruit Tea.');
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) {
      setError(`Quantity must be from 1 to ${MAX_LINE_QUANTITY}.`);
      return;
    }
    const line: CartLine = {
      key: editingKey ?? crypto.randomUUID(),
      productId: product.id,
      categoryId: category.id,
      size,
      sugarPercent,
      fruitTeaBase: isFruitTea ? fruitTeaBase : null,
      extraAddonIds,
      note: note.trim(),
      quantity,
    };
    if (editingKey) {
      setCart((current) => current.map((item) => (item.key === editingKey ? line : item)));
      setEditingKey(null);
    } else {
      setCart((current) => [...current, line]);
    }
    cartChanged();
    resetSelection();
  }

  function editLine(line: CartLine) {
    setEditingKey(line.key);
    setCategoryId(line.categoryId);
    setProductId(line.productId);
    setSize(line.size);
    setSugarPercent(line.sugarPercent);
    setFruitTeaBase(line.fruitTeaBase);
    setExtraAddonIds(line.extraAddonIds);
    setNote(line.note);
    setQuantity(line.quantity);
    setError(null);
    cartChanged();
  }

  function cancelEdit() {
    setEditingKey(null);
    resetSelection();
    setError(null);
  }

  function removeLine(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
    if (editingKey === key) cancelEdit();
    cartChanged();
  }

  function confirmOrder() {
    setError(null);
    const parsedName = customerFirstNameSchema.safeParse(firstName);
    if (!parsedName.success) {
      setFirstNameError(firstIssue(parsedName.error));
      return;
    }
    setFirstNameError(null);
    if (cart.length === 0) {
      setError('Add at least one drink.');
      return;
    }
    // Reuse the same key on retry; clear it whenever the cart changes so a new confirmation gets a new key.
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = crypto.randomUUID();
    const payload: CreateOrderInput = {
      idempotencyKey: idempotencyKeyRef.current,
      customerFirstName: parsedName.data,
      items: cart.map((line) => ({
        productId: line.productId,
        size: line.size,
        sugarPercent: line.sugarPercent,
        fruitTeaBase: line.fruitTeaBase,
        extraAddonIds: line.extraAddonIds,
        note: line.note,
        quantity: line.quantity,
      })),
    };
    startTransition(async () => {
      try {
        const result = await createOrder(payload);
        if (result.orderId) {
          idempotencyKeyRef.current = null;
          setCart([]);
          router.push(`/orders/${result.orderId}`);
          return;
        }
        setError(result.error ?? 'Could not place the order. Try again.');
      } catch {
        setError('No connection. Not saved yet. Check your connection and try again.');
      }
    });
  }

  return (
    <div className="mt-4 space-y-5">
      <div>
        <label htmlFor="customer-first-name" className="mb-1 block text-sm font-medium">
          Customer first name
        </label>
        <input
          id="customer-first-name"
          name="customerFirstName"
          value={firstName}
          onChange={(event) => {
            const value = event.target.value;
            setFirstName(value);
            if (value.trim() === '') {
              setFirstNameError(null);
              return;
            }
            const parsed = customerFirstNameSchema.safeParse(value);
            setFirstNameError(parsed.success ? null : firstIssue(parsed.error));
          }}
          autoComplete="off"
          aria-invalid={firstNameError ? true : undefined}
          aria-describedby={firstNameError ? 'customer-first-name-error' : 'customer-first-name-help'}
          className={inputClass}
        />
        {firstNameError ? (
          <p
            id="customer-first-name-error"
            role="alert"
            className="mt-1 text-sm text-red-800"
          >
            {firstNameError}
          </p>
        ) : (
          <p id="customer-first-name-help" className="mt-1 text-xs text-stone-600">
            At least 2 letters, no numbers. Asked once per order, used when calling the customer.
          </p>
        )}
      </div>

      <section aria-labelledby="category-heading" className="space-y-2">
        <h2 id="category-heading" className="text-base font-bold">
          1. Category
        </h2>
        <div className="grid grid-cols-2 gap-2">
          {menu.categories.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={categoryId === option.id}
              className={chipClass(categoryId === option.id)}
              onClick={() => selectCategory(option.id)}
            >
              {option.name}
            </button>
          ))}
        </div>
      </section>

      {category ? (
        <section aria-labelledby="flavor-heading" className="space-y-2">
          <h2 id="flavor-heading" className="text-base font-bold">
            2. Flavor
          </h2>
          {flavors.length === 0 ? (
            <p className="text-sm text-stone-600">No flavors available in this category.</p>
          ) : hasFlavorGroups ? (
            <div className="space-y-3">
              {FLAVOR_GROUP_ORDER.map((subGroup) => {
                const groupFlavors = flavors.filter((flavor) => flavor.subGroup === subGroup);
                if (groupFlavors.length === 0) return null;
                const headingId = `flavor-group-${subGroup}`;
                return (
                  <div key={subGroup} role="group" aria-labelledby={headingId}>
                    <h3 id={headingId} className="mb-1 text-sm font-medium">
                      {SUBGROUP_LABELS[subGroup]}
                    </h3>
                    <div className="flex flex-wrap gap-2">{flavorButtons(groupFlavors)}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">{flavorButtons(flavors)}</div>
          )}
        </section>
      ) : null}

      {category && product ? (
        <section aria-labelledby="options-heading" className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
          <h2 id="options-heading" className="text-base font-bold">
            3. Drink options
          </h2>

          <div>
            <h3 className="mb-1 text-sm font-medium">Size</h3>
            <div className="flex flex-wrap gap-2">
              {category.prices.map((price) => (
                <button
                  key={price.size}
                  type="button"
                  aria-pressed={size === price.size}
                  className={chipClass(size === price.size)}
                  onClick={() => setSize(price.size)}
                >
                  {SIZE_LABELS[price.size]} ({formatPesos(price.priceCentavos)})
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-1 text-sm font-medium">Sugar level</h3>
            <div className="flex flex-wrap gap-2">
              {SUGAR_PERCENTS.map((percent) => (
                <button
                  key={percent}
                  type="button"
                  aria-pressed={sugarPercent === percent}
                  className={chipClass(sugarPercent === percent)}
                  onClick={() => setSugarPercent(percent)}
                >
                  {percent}%
                </button>
              ))}
            </div>
          </div>

          {isFruitTea ? (
            <div>
              <h3 className="mb-1 text-sm font-medium">Fruit Tea base</h3>
              <div className="flex flex-wrap gap-2">
                {FRUIT_TEA_BASES.map((base) => (
                  <button
                    key={base}
                    type="button"
                    aria-pressed={fruitTeaBase === base}
                    className={chipClass(fruitTeaBase === base)}
                    onClick={() => setFruitTeaBase(base)}
                  >
                    {FRUIT_TEA_BASE_LABELS[base]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <h3 className="mb-1 text-sm font-medium">Add-ons</h3>
            {category.includedAddOn ? (
              <p className="text-sm">
                Included free: <span className="font-medium">{category.includedAddOn.name}</span>
              </p>
            ) : null}
            {menu.extraAddOns.length > 0 ? (
              <fieldset className="mt-2">
                <legend className="text-sm text-stone-600">Extra add-ons (charged)</legend>
                <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {menu.extraAddOns.map((addon) => (
                    <label
                      key={addon.id}
                      htmlFor={`extra-addon-${addon.id}`}
                      className="flex min-h-11 items-center gap-2 text-sm"
                    >
                      <input
                        id={`extra-addon-${addon.id}`}
                        type="checkbox"
                        checked={extraAddonIds.includes(addon.id)}
                        onChange={() => toggleExtraAddon(addon.id)}
                        className="h-5 w-5"
                      />
                      {addon.name} (+{formatPesos(addon.priceCentavos)})
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
          </div>

          <div>
            <label htmlFor="drink-note" className="mb-1 block text-sm font-medium">
              Note for this drink (optional)
            </label>
            <input
              id="drink-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={MAX_NOTE_LENGTH}
              placeholder="For example: extra ice"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="drink-quantity" className="mb-1 block text-sm font-medium">
              Quantity
            </label>
            <input
              id="drink-quantity"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_LINE_QUANTITY}
              step={1}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
              className="min-h-11 w-28 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
            />
          </div>

          {unitPrice !== null ? (
            <p className="text-sm font-medium">
              Per drink: {formatPesos(unitPrice)}
              {Number.isInteger(quantity) && quantity >= 1
                ? ` · Line total: ${formatPesos(unitPrice * quantity)}`
                : ''}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={addOrUpdateLine}
              className="min-h-11 rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-60"
            >
              {editingKey ? 'Update drink' : 'Add drink'}
            </button>
            {editingKey ? (
              <button
                type="button"
                disabled={pending}
                onClick={cancelEdit}
                className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
              >
                Cancel edit
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <section aria-labelledby="cart-heading" className="space-y-3">
        <h2 id="cart-heading" className="text-base font-bold">
          Order review ({cart.length} {cart.length === 1 ? 'drink' : 'drinks'})
        </h2>
        {cart.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-600">
            No drinks yet. Choose a category to start the order.
          </p>
        ) : (
          <ul className="space-y-3">
            {cart.map((line) => {
              const lineCategory = categoryById.get(line.categoryId);
              const lineProduct = productById.get(line.productId);
              const lineUnitPrice = linePrice(line);
              return (
                <li key={line.key} className="rounded-xl border border-stone-200 bg-white p-4">
                  <p className="font-semibold">
                    {line.quantity}× {lineProduct?.name ?? 'Flavor'} · {lineCategory?.name ?? 'Category'}
                    {lineProduct?.subGroup ? ` · ${SUBGROUP_LABELS[lineProduct.subGroup]}` : ''}
                  </p>
                  <p className="mt-1 text-sm text-stone-600">
                    {SIZE_LABELS[line.size]} · Sugar {line.sugarPercent}%
                    {line.fruitTeaBase ? ` · ${FRUIT_TEA_BASE_LABELS[line.fruitTeaBase]}` : ''}
                  </p>
                  {lineCategory?.includedAddOn ? (
                    <p className="mt-1 text-sm">Included free: {lineCategory.includedAddOn.name}</p>
                  ) : null}
                  {line.extraAddonIds.length > 0 ? (
                    <p className="mt-1 text-sm">
                      Extra:{' '}
                      {line.extraAddonIds
                        .map((id) => {
                          const addon = extraAddonById.get(id);
                          return addon ? `${addon.name} (+${formatPesos(addon.priceCentavos)})` : '';
                        })
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  ) : null}
                  {line.note ? <p className="mt-1 text-sm">Note: {line.note}</p> : null}
                  <p className="mt-2 text-sm">
                    {formatPesos(lineUnitPrice)} each · {formatPesos(lineUnitPrice * line.quantity)}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => editLine(line)}
                      aria-label={`Edit ${lineProduct?.name ?? 'drink'}`}
                      className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => removeLine(line.key)}
                      aria-label={`Remove ${lineProduct?.name ?? 'drink'}`}
                      className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-base font-semibold">Subtotal: {formatPesos(cartTotal)}</p>
        <button
          type="button"
          disabled={pending}
          onClick={confirmOrder}
          className="min-h-12 w-full rounded-lg bg-amber-700 px-4 font-medium text-white disabled:opacity-60"
        >
          {pending ? 'Placing order...' : 'Confirm order'}
        </button>
      </section>
    </div>
  );
}
