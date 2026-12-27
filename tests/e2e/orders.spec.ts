import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { expect, test, type Page } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { createDb } from '../../src/db/client';
import {
  addOns,
  auditLogs,
  categories,
  discounts,
  includedAddOns,
  itemAddOns,
  orderItems,
  orders,
  payments,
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
const guestName = 'Eve Guest';
const letterRunId = runId.replace(/[0-9]/g, (digit) => 'abcdefghij'[Number(digit)]);
const queueGuestName = `Queue ${letterRunId}`;
const categoryName = `E2E Order Category ${runId}`;
const flavorName = `E2E Order Flavor ${runId}`;
const includedAddonName = `E2E Included ${runId}`;
const extraAddonName = `E2E Extra ${runId}`;
const discountCategoryName = `E2E Discount Category ${runId}`;
const discountFlavorName = `E2E Discount Flavor ${runId}`;
let cashierId = '';
let baristaId = '';
let categoryId = '';
let discountCategoryId = '';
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

      // A ₱71.00 Medio drink for the Senior/PWD discount → ₱56.80 exact → ₱56.00 payable.
      const [discountCategory] = await db
        .insert(categories)
        .values({ name: discountCategoryName, displayOrder: 921 })
        .returning({ id: categories.id });
      discountCategoryId = discountCategory.id;
      await db.insert(priceRules).values([
        { categoryId: discountCategoryId, size: 'medio', priceCentavos: 7100 },
        { categoryId: discountCategoryId, size: 'grande', priceCentavos: 8100 },
      ]);
      await db
        .insert(products)
        .values({ categoryId: discountCategoryId, name: discountFlavorName, isActive: true });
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
        await db.delete(payments).where(inArray(payments.orderId, orderIds));
        await db.delete(discounts).where(inArray(discounts.orderId, orderIds));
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
      if (discountCategoryId) {
        await db.delete(priceRules).where(eq(priceRules.categoryId, discountCategoryId));
        await db.delete(products).where(eq(products.categoryId, discountCategoryId));
        await db.delete(categories).where(eq(categories.id, discountCategoryId));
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

    // Invalid first names are rejected clearly, block confirmation, and are not silently changed.
    await page.getByLabel('Customer first name').fill('A');
    await expect(page.getByText('First name must contain at least 2 letters.')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm order' }).click();
    await expect(page).toHaveURL(/\/orders\/new$/);
    await page.getByLabel('Customer first name').fill('Juan123');
    await expect(page.locator('#customer-first-name-error')).toContainText('no numbers');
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

    // Barista can open the queue, which shows no prices.
    await expect(page.getByRole('link', { name: 'Queue' }).first()).toBeVisible();
    await page.goto('/queue');
    await expect(page).toHaveURL(/\/queue$/);
    await expect(page.getByRole('heading', { name: 'Barista Queue' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('₱');
  });

  async function signInCashier(page: Page) {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(cashierEmail);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/home$/);
  }

  async function signInBarista(page: Page) {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(baristaEmail);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/home$/);
  }

  async function signOut(page: Page) {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
  }

  async function createDiscountOrder(page: Page, firstName: string) {
    await page.getByRole('link', { name: 'New order' }).first().click();
    await expect(page).toHaveURL(/\/orders\/new$/);
    await page.getByLabel('Customer first name').fill(firstName);
    await page.getByRole('button', { name: discountCategoryName, exact: true }).click();
    await page.getByRole('button', { name: discountFlavorName, exact: true }).click();
    await page.getByRole('button', { name: 'Medio (₱71.00)', exact: true }).click();
    await page.getByRole('button', { name: '50%', exact: true }).click();
    await expect(page.getByText('Per drink: ₱71.00 · Line total: ₱71.00')).toBeVisible();
    await page.getByRole('button', { name: 'Add drink' }).click();
    await expect(page.getByText('Subtotal: ₱71.00')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm order' }).click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+$/);
    const orderId = page.url().split('/').pop()!;
    await expect(page.getByText('Placed · Unpaid')).toBeVisible();
    return orderId;
  }

  test('Cashier applies Senior/PWD discount with ID fields and marks GCash paid', async ({ page }) => {
    await signInCashier(page);
    const orderId = await createDiscountOrder(page, 'Discount Guest');
    const totals = page.locator('dl');
    await expect(totals).toContainText('Exact total');
    await expect(totals).toContainText('₱71.00');

    await page.getByRole('button', { name: 'Apply Senior/PWD discount' }).click();
    await expect(
      page.getByRole('heading', { name: 'Check the physical Senior/PWD ID first' }),
    ).toBeVisible();
    await page.getByLabel('ID type (optional)').selectOption('senior');
    const idInput = page.getByLabel('ID number (optional)');
    await expect(page.getByText(/Format: RR-PPMM-BBB-NNNNNNN/)).toBeVisible();
    // Invalid ID keeps the value, shows a clear error without echoing it, and does not apply the discount.
    await idInput.fill('asdasd');
    await expect(page.locator('#discount-id-number-error')).toContainText(
      'Enter the ID number in the format',
    );
    await expect(page.locator('#discount-id-number-error')).not.toContainText('asdasd');
    await page.getByRole('button', { name: 'Confirm discount' }).click();
    await expect(idInput).toHaveValue('asdasd');
    await expect(totals).toContainText('₱71.00');
    await expect(totals).not.toContainText('Senior/PWD 20%');
    await idInput.fill('12-3456-789-0123456');
    await page.getByRole('button', { name: 'Confirm discount' }).click();

    await expect(totals).toContainText('Senior/PWD 20%');
    await expect(totals).toContainText('−₱14.20');
    await expect(totals).toContainText('₱56.80');
    await expect(totals).toContainText('−₱0.80');
    await expect(totals).toContainText('₱56.00');
    await expect(page.getByRole('button', { name: 'Discount applied' })).toBeDisabled();
    await expect(page.getByText('Applied by E2E Order Cashier')).toBeVisible();
    await expect(page.getByText('ID: Senior · 12-3456-789-0123456')).toBeVisible();

    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const [discount] = await db.select().from(discounts).where(eq(discounts.orderId, orderId));
      expect(discount).toMatchObject({
        type: 'senior_pwd',
        rateBps: 2000,
        amountCentavos: 1420,
        idType: 'senior',
        idNumber: '12-3456-789-0123456',
        appliedBy: cashierId,
      });
      const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
      expect(order).toMatchObject({
        subtotalCentavos: 7100,
        discountCentavos: 1420,
        exactTotalCentavos: 5680,
        payableCentavos: 5600,
        roundingAdjustmentCentavos: 80,
        fulfillmentStatus: 'placed',
      });
      const audits = await db.select().from(auditLogs).where(eq(auditLogs.entityId, orderId));
      const discountAudit = audits.find((row) => row.action === 'order.discount_applied');
      expect(discountAudit?.actorId).toBe(cashierId);
      expect(JSON.stringify(discountAudit)).not.toContain('12-3456-789-0123456');
      expect(JSON.stringify(discountAudit)).not.toContain('id_number');
    } finally {
      await client.end({ timeout: 2 });
    }

    await page.getByRole('button', { name: 'GCash ₱56.00', exact: true }).click();
    await expect(
      page.getByText('Check the GCash screenshot and amount. The system does not verify GCash.'),
    ).toBeVisible();
    await expect(
      page.getByText('Mark as paid: GCash ₱56.00 — manually checked by you'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Confirm payment' }).click();

    await expect(page.getByText('Paid · manually marked as paid by E2E Order Cashier')).toBeVisible();
    await expect(page.getByText(/^Manually marked as paid by E2E Order Cashier ·/)).toBeVisible();
    await expect(page.getByText('Order sent to barista queue.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'GCash ₱56.00' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/verified/i);

    const { client: verifyClient, db: verifyDb } = createDb(process.env.DATABASE_URL!);
    try {
      const rows = await verifyDb.select().from(payments).where(eq(payments.orderId, orderId));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        orderId,
        method: 'gcash',
        amountCentavos: 5600,
        status: 'manual_paid',
        markedBy: cashierId,
      });
      const [order] = await verifyDb.select().from(orders).where(eq(orders.id, orderId));
      expect(order.fulfillmentStatus).toBe('paid');
      const audits = await verifyDb.select().from(auditLogs).where(eq(auditLogs.entityId, orderId));
      const paymentAudits = audits.filter((row) => row.action === 'order.payment_marked');
      expect(paymentAudits).toHaveLength(1);
      expect(JSON.stringify(paymentAudits[0])).not.toMatch(/verified/i);
    } finally {
      await verifyClient.end({ timeout: 2 });
    }
  });

  test('Cashier applies discount with blank ID fields and marks Cash paid', async ({ page }) => {
    await signInCashier(page);
    const orderId = await createDiscountOrder(page, 'Cash Guest');

    await page.getByRole('button', { name: 'Apply Senior/PWD discount' }).click();
    await expect(page.getByLabel('ID type (optional)')).toHaveValue('');
    await expect(page.getByLabel('ID number (optional)')).toHaveValue('');
    await page.getByRole('button', { name: 'Confirm discount' }).click();
    await expect(page.getByRole('button', { name: 'Discount applied' })).toBeDisabled();
    await expect(page.getByText('Applied by E2E Order Cashier')).toBeVisible();
    await expect(page.getByText(/^ID:/)).toHaveCount(0);

    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const [discount] = await db.select().from(discounts).where(eq(discounts.orderId, orderId));
      expect(discount).toMatchObject({
        amountCentavos: 1420,
        idType: null,
        idNumber: null,
        appliedBy: cashierId,
      });
    } finally {
      await client.end({ timeout: 2 });
    }

    await page.getByRole('button', { name: 'Cash ₱56.00', exact: true }).click();
    await expect(page.getByText('Mark as paid: Cash ₱56.00 — manually checked by you')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm payment' }).click();
    await expect(page.getByText('Paid · manually marked as paid by E2E Order Cashier')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/verified/i);

    const { client: verifyClient, db: verifyDb } = createDb(process.env.DATABASE_URL!);
    try {
      const rows = await verifyDb.select().from(payments).where(eq(payments.orderId, orderId));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        method: 'cash',
        amountCentavos: 5600,
        status: 'manual_paid',
        markedBy: cashierId,
      });
      const [order] = await verifyDb.select().from(orders).where(eq(orders.id, orderId));
      expect(order.fulfillmentStatus).toBe('paid');
      expect(order.payableCentavos).toBe(5600);
    } finally {
      await verifyClient.end({ timeout: 2 });
    }
  });

  test('Barista marks a paid order Preparing then Ready; Cashier marks it Claimed from the queue', async ({
    page,
  }) => {
    await signInCashier(page);
    const orderId = await createDiscountOrder(page, queueGuestName);
    await page.getByRole('button', { name: 'Cash ₱71.00', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm payment' }).click();
    await expect(page.getByText('Paid · manually marked as paid by E2E Order Cashier')).toBeVisible();

    // Cashier can view the queue, sees no price on the card, and cannot start preparing.
    await page.getByRole('link', { name: 'Queue' }).first().click();
    await expect(page).toHaveURL(/\/queue$/);
    const cardFor = (name: string) =>
      page.locator('article', { has: page.getByRole('heading', { name }) });
    const cashierCard = cardFor(queueGuestName);
    await expect(cashierCard).toBeVisible();
    await expect(cashierCard).toContainText('1 drink');
    await expect(cashierCard).toContainText(discountFlavorName);
    await expect(cashierCard).toContainText('Medio');
    await expect(cashierCard).toContainText('Sugar 50%');
    await expect(cashierCard.getByRole('button', { name: 'Start preparing' })).toHaveCount(0);
    await expect(cashierCard).not.toContainText('₱');
    await signOut(page);

    // Barista queue is minimized (no prices, discounts, or payment details) and can start/ready.
    await signInBarista(page);
    await page.getByRole('link', { name: 'Queue' }).first().click();
    await expect(page).toHaveURL(/\/queue$/);
    await expect(page.locator('body')).not.toContainText('₱');
    const baristaCard = cardFor(queueGuestName);
    await expect(baristaCard).toBeVisible();
    await expect(baristaCard).not.toContainText(/₱|Payable|GCash|Cash|Senior\/PWD|Manually marked/);
    await baristaCard.getByRole('button', { name: 'Start preparing' }).click();
    await expect(baristaCard.getByRole('button', { name: 'Mark ready' })).toBeVisible();
    await expect(
      page.locator('section', { has: page.getByRole('heading', { name: /^Preparing \(/ }) }).locator('article', {
        has: page.getByRole('heading', { name: queueGuestName }),
      }),
    ).toBeVisible();
    await baristaCard.getByRole('button', { name: 'Mark ready' }).click();
    await expect(
      page.locator('section', { has: page.getByRole('heading', { name: /^Ready \(/ }) }).locator('article', {
        has: page.getByRole('heading', { name: queueGuestName }),
      }),
    ).toBeVisible();
    await expect(baristaCard.getByRole('button', { name: 'Mark claimed' })).toHaveCount(0);
    await signOut(page);

    // Cashier sees the Ready order and marks it Claimed; it leaves the queue.
    await signInCashier(page);
    await page.getByRole('link', { name: 'Queue' }).first().click();
    await expect(page).toHaveURL(/\/queue$/);
    const readyCard = cardFor(queueGuestName);
    await expect(readyCard).toBeVisible();
    await readyCard.getByRole('button', { name: 'Mark claimed' }).click();
    await expect(cardFor(queueGuestName)).toHaveCount(0);

    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
      expect(order.fulfillmentStatus).toBe('claimed');
      const audits = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, orderId))).filter(
        (row) => row.action === 'order.status_changed',
      );
      expect(audits.map((row) => [row.actorId, row.afterData])).toEqual(
        expect.arrayContaining([
          [baristaId, { fulfillment_status: 'preparing' }],
          [baristaId, { fulfillment_status: 'ready' }],
          [cashierId, { fulfillment_status: 'claimed' }],
        ]),
      );
    } finally {
      await client.end({ timeout: 2 });
    }
  });
});
