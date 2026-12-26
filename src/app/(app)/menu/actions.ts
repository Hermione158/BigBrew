'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { writeAudit } from '@/db/audit';
import { getDb } from '@/db/client';
import { addOns, categories, includedAddOns, priceRules, products } from '@/db/schema';
import { requirePermission } from '@/lib/auth/current-user';
import type { ProductSubGroup } from '@/lib/menu/shared';
import {
  firstIssue,
  menuAddOnCreateSchema,
  menuAddOnUpdateSchema,
  menuCategoryUpdateSchema,
  menuIncludedAddOnSchema,
  menuPriceUpdateSchema,
  menuProductCreateSchema,
  menuProductUpdateSchema,
} from '@/lib/validation';

export type MenuActionState = { error?: string; success?: string };

function isUniqueViolation(error: unknown): boolean {
  let current = error as { code?: string; cause?: unknown } | undefined;
  while (current && typeof current === 'object') {
    if (current.code === '23505') return true;
    current = current.cause as { code?: string; cause?: unknown } | undefined;
  }
  return false;
}

// Only Praf flavors have a Coffee-Based / Cream-Based sub-group.
function normalizeSubGroup(categoryName: string, value: string): ProductSubGroup | null | 'invalid' {
  if (categoryName !== 'Praf') return null;
  return value === 'coffee_based' || value === 'cream_based' ? value : 'invalid';
}

export async function updateCategory(
  _prev: MenuActionState,
  formData: FormData,
): Promise<MenuActionState> {
  const actor = await requirePermission('manage_menu');
  const parsed = menuCategoryUpdateSchema.safeParse({
    categoryId: formData.get('categoryId'),
    displayOrder: formData.get('displayOrder'),
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: MenuActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(categories)
        .where(eq(categories.id, parsed.data.categoryId))
        .for('update')
        .limit(1);
      if (!before) return { error: 'Category not found.' };
      if (before.displayOrder === parsed.data.displayOrder && before.isActive === parsed.data.isActive) {
        return { success: 'No changes.' };
      }

      await tx
        .update(categories)
        .set({
          displayOrder: parsed.data.displayOrder,
          isActive: parsed.data.isActive,
          updatedAt: new Date(),
        })
        .where(eq(categories.id, before.id));
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'menu.category_updated',
        entityType: 'categories',
        entityId: before.id,
        beforeData: {
          name: before.name,
          display_order: before.displayOrder,
          is_active: before.isActive,
        },
        afterData: {
          name: before.name,
          display_order: parsed.data.displayOrder,
          is_active: parsed.data.isActive,
        },
      });
      return { success: 'Category updated.' };
    });
  } catch {
    result = { error: 'Could not update the category. Try again.' };
  }

  if (result.success) revalidatePath('/menu');
  return result;
}

export async function updatePrice(
  _prev: MenuActionState,
  formData: FormData,
): Promise<MenuActionState> {
  const actor = await requirePermission('manage_menu');
  const parsed = menuPriceUpdateSchema.safeParse({
    priceRuleId: formData.get('priceRuleId'),
    price: formData.get('price'),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: MenuActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(priceRules)
        .where(eq(priceRules.id, parsed.data.priceRuleId))
        .for('update')
        .limit(1);
      if (!before) return { error: 'Price not found.' };
      if (before.priceCentavos === parsed.data.price) return { success: 'No changes.' };

      await tx
        .update(priceRules)
        .set({ priceCentavos: parsed.data.price, updatedAt: new Date() })
        .where(eq(priceRules.id, before.id));
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'menu.price_changed',
        entityType: 'price_rules',
        entityId: before.id,
        beforeData: {
          category_id: before.categoryId,
          size: before.size,
          price_centavos: before.priceCentavos,
        },
        afterData: {
          category_id: before.categoryId,
          size: before.size,
          price_centavos: parsed.data.price,
        },
      });
      return { success: 'Price updated.' };
    });
  } catch {
    result = { error: 'Could not update the price. Try again.' };
  }

  if (result.success) revalidatePath('/menu');
  return result;
}

export async function createProduct(
  _prev: MenuActionState,
  formData: FormData,
): Promise<MenuActionState> {
  const actor = await requirePermission('manage_menu');
  const parsed = menuProductCreateSchema.safeParse({
    categoryId: formData.get('categoryId'),
    name: formData.get('name'),
    subGroup: formData.get('subGroup') ?? '',
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: MenuActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const [category] = await tx
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(eq(categories.id, parsed.data.categoryId))
        .limit(1);
      if (!category) return { error: 'Category not found.' };
      const subGroup = normalizeSubGroup(category.name, parsed.data.subGroup);
      if (subGroup === 'invalid') return { error: 'Select Coffee-Based or Cream-Based for Praf.' };

      const [created] = await tx
        .insert(products)
        .values({
          categoryId: category.id,
          name: parsed.data.name,
          subGroup,
          isActive: parsed.data.isActive,
        })
        .returning({ id: products.id });
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'menu.product_created',
        entityType: 'products',
        entityId: created.id,
        beforeData: null,
        afterData: {
          category_id: category.id,
          name: parsed.data.name,
          sub_group: subGroup,
          is_active: parsed.data.isActive,
        },
      });
      return { success: 'Flavor added.' };
    });
  } catch (error) {
    result = {
      error: isUniqueViolation(error)
        ? 'A flavor with that name already exists in this category.'
        : 'Could not add the flavor. Try again.',
    };
  }

  if (result.success) revalidatePath('/menu');
  return result;
}

export async function updateProduct(
  _prev: MenuActionState,
  formData: FormData,
): Promise<MenuActionState> {
  const actor = await requirePermission('manage_menu');
  const parsed = menuProductUpdateSchema.safeParse({
    productId: formData.get('productId'),
    name: formData.get('name'),
    subGroup: formData.get('subGroup') ?? '',
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: MenuActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(products)
        .where(eq(products.id, parsed.data.productId))
        .for('update')
        .limit(1);
      if (!before) return { error: 'Flavor not found.' };
      const [category] = await tx
        .select({ name: categories.name })
        .from(categories)
        .where(eq(categories.id, before.categoryId))
        .limit(1);
      if (!category) return { error: 'Category not found.' };
      const subGroup = normalizeSubGroup(category.name, parsed.data.subGroup);
      if (subGroup === 'invalid') return { error: 'Select Coffee-Based or Cream-Based for Praf.' };

      if (
        before.name === parsed.data.name &&
        before.subGroup === subGroup &&
        before.isActive === parsed.data.isActive
      ) {
        return { success: 'No changes.' };
      }

      await tx
        .update(products)
        .set({
          name: parsed.data.name,
          subGroup,
          isActive: parsed.data.isActive,
          updatedAt: new Date(),
        })
        .where(eq(products.id, before.id));
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'menu.product_updated',
        entityType: 'products',
        entityId: before.id,
        beforeData: {
          category_id: before.categoryId,
          name: before.name,
          sub_group: before.subGroup,
          is_active: before.isActive,
        },
        afterData: {
          category_id: before.categoryId,
          name: parsed.data.name,
          sub_group: subGroup,
          is_active: parsed.data.isActive,
        },
      });
      return { success: 'Flavor updated.' };
    });
  } catch (error) {
    result = {
      error: isUniqueViolation(error)
        ? 'A flavor with that name already exists in this category.'
        : 'Could not update the flavor. Try again.',
    };
  }

  if (result.success) revalidatePath('/menu');
  return result;
}

export async function createAddOn(
  _prev: MenuActionState,
  formData: FormData,
): Promise<MenuActionState> {
  const actor = await requirePermission('manage_menu');
  const parsed = menuAddOnCreateSchema.safeParse({
    name: formData.get('name'),
    price: formData.get('price'),
    isExtra: formData.get('isExtra') === 'on',
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: MenuActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const [created] = await tx
        .insert(addOns)
        .values({
          name: parsed.data.name,
          priceCentavos: parsed.data.price,
          isExtra: parsed.data.isExtra,
          isActive: parsed.data.isActive,
        })
        .returning({ id: addOns.id });
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'menu.addon_created',
        entityType: 'add_ons',
        entityId: created.id,
        beforeData: null,
        afterData: {
          name: parsed.data.name,
          price_centavos: parsed.data.price,
          is_extra: parsed.data.isExtra,
          is_active: parsed.data.isActive,
        },
      });
      return { success: 'Add-on added.' };
    });
  } catch (error) {
    result = {
      error: isUniqueViolation(error)
        ? 'An add-on with that name already exists.'
        : 'Could not add the add-on. Try again.',
    };
  }

  if (result.success) revalidatePath('/menu');
  return result;
}

export async function updateAddOn(
  _prev: MenuActionState,
  formData: FormData,
): Promise<MenuActionState> {
  const actor = await requirePermission('manage_menu');
  const parsed = menuAddOnUpdateSchema.safeParse({
    addOnId: formData.get('addOnId'),
    name: formData.get('name'),
    price: formData.get('price'),
    isExtra: formData.get('isExtra') === 'on',
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: MenuActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(addOns)
        .where(eq(addOns.id, parsed.data.addOnId))
        .for('update')
        .limit(1);
      if (!before) return { error: 'Add-on not found.' };
      if (
        before.name === parsed.data.name &&
        before.priceCentavos === parsed.data.price &&
        before.isExtra === parsed.data.isExtra &&
        before.isActive === parsed.data.isActive
      ) {
        return { success: 'No changes.' };
      }

      await tx
        .update(addOns)
        .set({
          name: parsed.data.name,
          priceCentavos: parsed.data.price,
          isExtra: parsed.data.isExtra,
          isActive: parsed.data.isActive,
          updatedAt: new Date(),
        })
        .where(eq(addOns.id, before.id));
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'menu.addon_updated',
        entityType: 'add_ons',
        entityId: before.id,
        beforeData: {
          name: before.name,
          price_centavos: before.priceCentavos,
          is_extra: before.isExtra,
          is_active: before.isActive,
        },
        afterData: {
          name: parsed.data.name,
          price_centavos: parsed.data.price,
          is_extra: parsed.data.isExtra,
          is_active: parsed.data.isActive,
        },
      });
      return { success: 'Add-on updated.' };
    });
  } catch (error) {
    result = {
      error: isUniqueViolation(error)
        ? 'An add-on with that name already exists.'
        : 'Could not update the add-on. Try again.',
    };
  }

  if (result.success) revalidatePath('/menu');
  return result;
}

export async function setIncludedAddOn(
  _prev: MenuActionState,
  formData: FormData,
): Promise<MenuActionState> {
  const actor = await requirePermission('manage_menu');
  const parsed = menuIncludedAddOnSchema.safeParse({
    categoryId: formData.get('categoryId'),
    addonId: formData.get('addonId'),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: MenuActionState;
  try {
    result = await getDb().transaction(async (tx) => {
      // Locking the category serializes included-add-on changes for the same category.
      const [category] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, parsed.data.categoryId))
        .for('update')
        .limit(1);
      if (!category) return { error: 'Category not found.' };
      const [addon] = await tx
        .select({ id: addOns.id, isActive: addOns.isActive })
        .from(addOns)
        .where(eq(addOns.id, parsed.data.addonId))
        .limit(1);
      const [current] = await tx
        .select({ addonId: includedAddOns.addonId })
        .from(includedAddOns)
        .where(eq(includedAddOns.categoryId, category.id))
        .for('update')
        .limit(1);
      if (current?.addonId === parsed.data.addonId) return { success: 'No changes.' };
      if (!addon || !addon.isActive) return { error: 'Select an active add-on.' };

      await tx
        .insert(includedAddOns)
        .values({ categoryId: category.id, addonId: addon.id })
        .onConflictDoUpdate({
          target: includedAddOns.categoryId,
          set: { addonId: addon.id },
        });
      await writeAudit(tx, {
        actorId: actor.id,
        action: 'menu.included_addon_changed',
        entityType: 'included_add_ons',
        entityId: category.id,
        beforeData: { addon_id: current?.addonId ?? null },
        afterData: { addon_id: addon.id },
      });
      return { success: 'Included add-on updated.' };
    });
  } catch {
    result = { error: 'Could not update the included add-on. Try again.' };
  }

  if (result.success) revalidatePath('/menu');
  return result;
}
