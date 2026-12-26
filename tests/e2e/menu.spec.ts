import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { expect, test } from '@playwright/test';
import { eq, or } from 'drizzle-orm';
import { createDb } from '../../src/db/client';
import { auditLogs, categories, priceRules, users } from '../../src/db/schema';
import { createAdminClient } from '../../src/lib/supabase/admin';

try {
  loadEnvFile('.env.local');
} catch {
  // Fall back to shell environment variables.
}

// Runs against the development app and development database only.
// Creates a fake Manager and a disposable category, then removes both in afterAll.
const hasEnv = Boolean(
  process.env.DATABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY,
);
const runId = randomUUID().slice(0, 8);
const managerEmail = `e2e-manager-${runId}@example.invalid`;
const managerPassword = `Manager-${runId}-pw`;
const categoryName = `E2E Menu Category ${runId}`;
let managerId = '';
let categoryId = '';
let priceRuleId = '';

test.describe('menu price management', () => {
  test.skip(!hasEnv, 'Development database and Supabase admin env vars are not set');

  test.afterAll(async () => {
    if (!hasEnv) return;
    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      if (managerId || categoryId || priceRuleId) {
        await db
          .delete(auditLogs)
          .where(or(eq(auditLogs.actorId, managerId), eq(auditLogs.entityId, priceRuleId), eq(auditLogs.entityId, categoryId)));
      }
      if (categoryId) {
        await db.delete(priceRules).where(eq(priceRules.categoryId, categoryId));
        await db.delete(categories).where(eq(categories.id, categoryId));
      }
      if (managerId) {
        await db.delete(users).where(eq(users.id, managerId));
        await createAdminClient().auth.admin.deleteUser(managerId).catch(() => undefined);
      }
    } finally {
      await client.end({ timeout: 2 });
    }
  });

  test('Manager edits a price and the change is audited', async ({ page }) => {
    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const admin = createAdminClient();
      const auth = await admin.auth.admin.createUser({
        email: managerEmail,
        password: managerPassword,
        email_confirm: true,
      });
      expect(auth.error).toBeNull();
      managerId = auth.data.user!.id;
      await db.insert(users).values({
        id: managerId,
        name: 'E2E Menu Manager',
        email: managerEmail,
        role: 'manager',
        isActive: true,
        mustChangePassword: false,
      });

      const [category] = await db
        .insert(categories)
        .values({ name: categoryName, displayOrder: 900 })
        .returning({ id: categories.id });
      categoryId = category.id;
      const [price] = await db
        .insert(priceRules)
        .values({ categoryId, size: 'medio', priceCentavos: 2900 })
        .returning({ id: priceRules.id });
      priceRuleId = price.id;
    } finally {
      await client.end({ timeout: 2 });
    }

    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(managerEmail);
    await page.getByLabel('Password').fill(managerPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await page.getByRole('link', { name: 'Menu', exact: true }).click();
    await expect(page).toHaveURL(/\/menu$/);

    const card = page.getByRole('region', { name: categoryName });
    await expect(card).toBeVisible();
    await card.locator(`#price-${priceRuleId}`).fill('31.50');
    await card.getByRole('button', { name: `Save ${categoryName} Medio price` }).click();
    await expect(card.getByRole('status')).toHaveText('Price updated.');

    const { client: verifyClient, db: verifyDb } = createDb(process.env.DATABASE_URL!);
    try {
      const [savedPrice] = await verifyDb.select().from(priceRules).where(eq(priceRules.id, priceRuleId));
      expect(savedPrice.priceCentavos).toBe(3150);
      const [audit] = await verifyDb
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.entityId, priceRuleId))
        .limit(1);
      expect(audit?.action).toBe('menu.price_changed');
      expect(audit?.actorId).toBe(managerId);
      expect(audit?.beforeData).toMatchObject({ price_centavos: 2900 });
      expect(audit?.afterData).toMatchObject({ price_centavos: 3150 });
    } finally {
      await verifyClient.end({ timeout: 2 });
    }
  });
});
