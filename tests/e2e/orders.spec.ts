import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { expect, test } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { createDb } from '../../src/db/client';
import {
  addOns,
  auditLogs,
  categories,
  includedAddOns,
  itemAddOns,
  orderItems,
  orders,
  priceRules,
  products,
  users,
} from '../../src/db/schema';
import { createAdminClient } from '../../src/lib/supabase/admin';

try {
  loadEnvFile('.env.local');
} catch {
  // Fall back to shell environment variables.
}

// Runs against the development app and development database only.
// Creates fake Cashier/Barista accounts and a disposable menu category, then removes them in afterAll.
const hasEnv = Boolean(
  process.env.DATABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY,
);
const runId = randomUUID().slice(0, 8);
const cashierEmail = `e2e-cashier-${runId}@example.invalid`;
const baristaEmail = `e2e-barista-${runId}@example.invalid`;
const password = `Order-${runId}-pw`;
const guestName = `Guest ${runId}`;
const categoryName = `E2E Order Category ${runId}`;
const flavorName = `E2E Order Flavor ${runId}`;
const includedAddonName = `E2E Included ${runId}`;
const extraAddonName = `E2E Extra ${runId}`;
let cashierId = '';
let baristaId = '';
let categoryId = '';
let includedAddonId = '';
let extraAddonId = '';

test.describe('order creation and cancellation', () => {
  test.skip(!hasEnv, 'Development database and Supabase admin env vars are not set');

  test.beforeAll(async () => {
    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const admin = createAdminClient();
      const cashierAuth = await admin.auth.admin.createUser({
        email: cashierEmail,
        password,
        email_confirm: true,
      });
      expect(cashierAuth.error).toBeNull();
      cashierId = cashierAuth.data.user!.id;
      const baristaAuth = await admin.auth.admin.createUser({
        email: baristaEmail,
        password,
        email_confirm: true,
      });
      expect(baristaAuth.error).toBeNull();
      baristaId = baristaAuth.data.user!.id;

      await db.insert(users).values([
        {
          id: cashierId,
          name: 'E2E Order Cashier',
          email: cashierEmail,
          role: 'cashier',
          isActive: true,
          mustChangePassword: false,
        },
        {
          id: baristaId,
          name: 'E2E Order Barista',
          email: baristaEmail,
          role: 'barista',
          isActive: true,
          mustChangePassword: false,
        },
      ]);

      const [category] = await db
        .insert(categories)
        .values({ name: categoryName, displayOrder: 920 })
        .returning({ id: categories.id });
      categoryId = category.id;
      await db.insert(priceRules).values([
        { categoryId, size: 'medio', priceCentavos: 3000 },
        { categoryId, size: 'grande', priceCentavos: 4000 },
      ]);
      await db
        .insert(products)
        .values({ categoryId, name: flavorName, isActive: true });
      const insertedAddons = await db
        .insert(addOns)
        .values([
          { name: includedAddonName, priceCentavos: 0, isExtra: false, isActive: true },
          { name: extraAddonName, priceCentavos: 500, isExtra: true, isActive: true },
        ])
        .returning({ id: addOns.id, name: addOns.name });
      includedAddonId = insertedAddons.find((row) => row.name === includedAddonName)!.id;
      extraAddonId = insertedAddons.find((row) => row.name === extraAddonName)!.id;
      await db.insert(includedAddOns).values({ categoryId, addonId: includedAddonId });
    } finally {
      await client.end({ timeout: 2 });
    }
  });

  test.afterAll(async () => {
    if (!hasEnv) return;
    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const actorIds = [cashierId, baristaId].filter(Boolean);
      const orderIds =
        actorIds.length > 0
          ? (await db.select({ id: orders.id }).from(orders).where(inArray(orders.createdBy, actorIds))).map(
              (row) => row.id,
            )
          : [];
      if (orderIds.length > 0) {
        const itemIds = (
          await db.select({ id: orderItems.id }).from(orderItems).where(inArray(orderItems.orderId, orderIds))
        ).map((row) => row.id);
        if (itemIds.length > 0) {
          await db.delete(itemAddOns).where(inArray(itemAddOns.orderItemId, itemIds));
        }
        await db.delete(orderItems).where(inArray(orderItems.orderId, orderIds));
        await db.delete(orders).where(inArray(orders.id, orderIds));
      }
      if (actorIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.actorId, actorIds));
      }
      if (categoryId) {
        await db.delete(includedAddOns).where(eq(includedAddOns.categoryId, categoryId));
        await db.delete(priceRules).where(eq(priceRules.categoryId, categoryId));
        await db.delete(products).where(eq(products.categoryId, categoryId));
        await db.delete(categories).where(eq(categories.id, categoryId));
      }
      if (extraAddonId) {
        await db.delete(addOns).where(eq(addOns.id, extraAddonId));
      }
      if (includedAddonId) {
        await db.delete(addOns).where(eq(addOns.id, includedAddonId));
      }
      if (actorIds.length > 0) {
        await db.delete(users).where(inArray(users.id, actorIds));
      }
      const admin = createAdminClient();
      for (const id of actorIds) await admin.auth.admin.deleteUser(id).catch(() => undefined);
    } finally {
      await client.end({ timeout: 2 });
    }
  });

  test('Cashier builds a phone order, sees Placed · Unpaid, and cancels it', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(cashierEmail);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/home$/);

    await page.getByRole('link', { name: 'New order' }).first().click();
    await expect(page).toHaveURL(/\/orders\/new$/);

    await page.getByLabel('Customer first name').fill(guestName);

    // Praf flavors are separated into two groups, Cream-Based first then Coffee-Based.
    await page.getByRole('button', { name: 'Praf', exact: true }).click();
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Cream-Based', 'Coffee-Based']);
    const creamGroup = page.getByRole('group', { name: 'Cream-Based' });
    const coffeeGroup = page.getByRole('group', { name: 'Coffee-Based' });
    await expect(creamGroup.getByRole('button', { name: 'Cheesecake', exact: true })).toBeVisible();
    await expect(creamGroup.getByRole('button', { name: 'Cookies & Cream', exact: true })).toBeVisible();
    await expect(creamGroup.getByRole('button', { name: 'Mocha', exact: true })).toHaveCount(0);
    await expect(coffeeGroup.getByRole('button', { name: 'Mocha', exact: true })).toBeVisible();
    await expect(coffeeGroup.getByRole('button', { name: 'Vanilla Coffee', exact: true })).toBeVisible();
    await expect(coffeeGroup.getByRole('button', { name: 'Cheesecake', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: categoryName, exact: true }).click();
    await page.getByRole('button', { name: flavorName, exact: true }).click();
    await page.getByRole('button', { name: 'Grande (₱40.00)', exact: true }).click();
    await page.getByRole('button', { name: '50%', exact: true }).click();
    await expect(
      page.getByText(`Included free: ${includedAddonName}`, { exact: true }).first(),
    ).toBeVisible();
    await page.getByLabel(`${extraAddonName} (+₱5.00)`).check();
    await page.getByLabel('Note for this drink (optional)').fill('less ice');
    await page.getByLabel('Quantity').fill('2');
    await expect(page.getByText('Per drink: ₱45.00 · Line total: ₱90.00')).toBeVisible();
    await page.getByRole('button', { name: 'Add drink' }).click();

    await expect(page.getByText(`2× ${flavorName} · ${categoryName}`)).toBeVisible();
    await expect(page.getByText('Subtotal: ₱90.00')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm order' }).click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+$/);

    await expect(page.getByRole('heading', { name: guestName })).toBeVisible();
    await expect(page.getByText('Placed · Unpaid')).toBeVisible();
    await expect(page.getByText(`Included free: ${includedAddonName}`)).toBeVisible();
    await expect(page.getByText(`Extra: ${extraAddonName} (+₱5.00)`)).toBeVisible();
    await expect(page.getByText('Note: less ice')).toBeVisible();
    const totals = page.locator('dl');
    await expect(totals).toContainText('Subtotal');
    await expect(totals).toContainText('₱90.00');
    await expect(totals).toContainText('Payable');

    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const [order] = await db.select().from(orders).where(eq(orders.createdBy, cashierId));
      expect(order).toBeDefined();
      expect(order.customerFirstName).toBe(guestName);
      expect(order.fulfillmentStatus).toBe('placed');
      expect(order.subtotalCentavos).toBe(9000);
      expect(order.payableCentavos).toBe(9000);
      expect(order.roundingAdjustmentCentavos).toBe(0);
      const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        productId: expect.any(String),
        categoryId,
        size: 'grande',
        sugarPercent: 50,
        note: 'less ice',
        quantity: 2,
        basePriceCentavos: 4000,
        unitPriceCentavos: 4500,
        lineTotalCentavos: 9000,
      });
      const addons = await db.select().from(itemAddOns).where(eq(itemAddOns.orderItemId, items[0].id));
      expect(addons).toHaveLength(2);
      expect(addons.find((row) => row.isIncluded)?.priceCentavos).toBe(0);
      expect(addons.find((row) => row.isIncluded)?.addonId).toBe(includedAddonId);
      expect(addons.find((row) => !row.isIncluded)?.priceCentavos).toBe(500);
      expect(addons.find((row) => !row.isIncluded)?.addonId).toBe(extraAddonId);
      const createdAudit = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.entityId, order.id));
      expect(createdAudit.find((row) => row.action === 'order.created')?.actorId).toBe(cashierId);
    } finally {
      await client.end({ timeout: 2 });
    }

    await page.getByRole('button', { name: 'Cancel order' }).click();
    await expect(page.getByText('Cancelled · Unpaid')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);

    const { client: verifyClient, db: verifyDb } = createDb(process.env.DATABASE_URL!);
    try {
      const [order] = await verifyDb.select().from(orders).where(eq(orders.createdBy, cashierId));
      expect(order.fulfillmentStatus).toBe('cancelled');
      const audits = await verifyDb.select().from(auditLogs).where(eq(auditLogs.entityId, order.id));
      expect(audits.find((row) => row.action === 'order.cancelled')?.actorId).toBe(cashierId);
    } finally {
      await verifyClient.end({ timeout: 2 });
    }
  });

  test('Barista is denied the new-order screen and order detail', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(baristaEmail);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('link', { name: 'New order' })).toHaveCount(0);

    await page.goto('/orders/new');
    await expect(page).toHaveURL(/\/home\?denied=1$/);
    await expect(page.getByText('You do not have permission to do that.')).toBeVisible();

    await page.goto(`/orders/${randomUUID()}`);
    await expect(page).toHaveURL(/\/home\?denied=1$/);
  });
});
