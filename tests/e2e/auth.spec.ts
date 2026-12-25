import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { expect, test } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { createDb } from '../../src/db/client';
import { auditLogs, users } from '../../src/db/schema';
import { createAdminClient } from '../../src/lib/supabase/admin';

try {
  loadEnvFile('.env.local');
} catch {
  // Fall back to shell environment variables.
}

// Runs against the development app and development database only, with a freshly seeded Owner.
// Provide OWNER_EMAIL and OWNER_TEMP_PASSWORD in the shell (never commit them).
// The suite restores the Owner's temporary password and removes the staff account it creates.
const ownerEmail = process.env.OWNER_EMAIL;
const ownerTempPassword = process.env.OWNER_TEMP_PASSWORD;
const ownerNewPassword = `Owner-${randomUUID().slice(0, 8)}-pw`;
const runId = randomUUID().slice(0, 8);
const staffEmail = `e2e-staff-${runId}@example.invalid`;
const staffInitialTemp = `Staff-${runId}-init`;
const staffResetTemp = `Staff-${runId}-rst`;
const staffNewPassword = `Staff-${runId}-new`;

let ownerChanged = false;
let staffId: string | undefined;

test.describe('staff authentication and Owner user management', () => {
  test.skip(!ownerEmail || !ownerTempPassword, 'OWNER_EMAIL and OWNER_TEMP_PASSWORD are not set');
  test.describe.configure({ mode: 'serial' });

  test.afterAll(async () => {
    if (!ownerEmail || !ownerTempPassword || !process.env.DATABASE_URL) return;
    const { client, db } = createDb(process.env.DATABASE_URL);
    const admin = createAdminClient();
    try {
      const [staff] = await db.select().from(users).where(eq(users.email, staffEmail)).limit(1);
      const id = staff?.id ?? staffId;
      if (id) {
        await db.delete(auditLogs).where(eq(auditLogs.entityId, id));
        await db.delete(users).where(eq(users.id, id));
        await admin.auth.admin.deleteUser(id).catch(() => undefined);
      }
      if (ownerChanged) {
        const [owner] = await db.select().from(users).where(eq(users.email, ownerEmail)).limit(1);
        if (owner) {
          await db
            .delete(auditLogs)
            .where(and(eq(auditLogs.actorId, owner.id), eq(auditLogs.action, 'user.password_changed')));
          await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, owner.id));
          await admin.auth.admin.updateUserById(owner.id, {
            password: ownerTempPassword,
            ban_duration: 'none',
          });
        }
      }
    } finally {
      await client.end({ timeout: 2 });
    }
  });

  async function findStaff() {
    const { client, db } = createDb(process.env.DATABASE_URL!);
    try {
      const [row] = await db.select().from(users).where(eq(users.email, staffEmail)).limit(1);
      staffId = row?.id;
      return row;
    } finally {
      await client.end({ timeout: 2 });
    }
  }

  test('unauthenticated visitor goes to sign-in and wrong credentials show a generic error', async ({ page }) => {
    await page.goto('/home');
    await expect(page).toHaveURL(/\/sign-in$/);

    for (const email of ['nobody@example.invalid', ownerEmail!]) {
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill('wrong-password');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.locator('main').getByRole('alert')).toHaveText('Incorrect email or password.');
    }
  });

  test('Owner signs in, must set a first password, and manages a staff account', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(ownerEmail!);
    await page.getByLabel('Password').fill(ownerTempPassword!);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/set-password$/);
    await page.goto('/home');
    await expect(page).toHaveURL(/\/set-password$/);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

    await page.getByLabel('New password', { exact: true }).fill(ownerNewPassword);
    await page.getByLabel('Confirm new password').fill(`${ownerNewPassword}-different`);
    await page.getByRole('button', { name: 'Set password' }).click();
    await expect(page.locator('main').getByRole('alert')).toHaveText('Passwords do not match.');

    await page.getByLabel('New password', { exact: true }).fill(ownerNewPassword);
    await page.getByLabel('Confirm new password').fill(ownerNewPassword);
    ownerChanged = true;
    await page.getByRole('button', { name: 'Set password' }).click();

    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { name: 'Owner home' })).toBeVisible();
    await page.getByRole('link', { name: 'Users', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Staff accounts' })).toBeVisible();

    await page.locator('#new-name').fill('E2E Barista');
    await page.locator('#new-email').fill(staffEmail);
    await page.locator('#new-role').selectOption('cashier');
    await page.locator('#new-temp-password').fill(staffInitialTemp);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/Staff account created/)).toBeVisible();

    const created = await findStaff();
    expect(created?.role).toBe('cashier');
    expect(created?.mustChangePassword).toBe(true);
    const id = created!.id;

    const card = page.locator('li').filter({ hasText: staffEmail });
    await expect(card).toBeVisible();

    await card.locator(`#name-${id}`).fill('E2E Updated Barista');
    await card.locator(`#role-${id}`).selectOption('barista');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card.getByText('Staff account updated.')).toBeVisible();

    await card.locator(`#temp-${id}`).fill(staffResetTemp);
    await card.getByRole('button', { name: 'Reset password' }).click();
    await expect(card.getByText(/Temporary password set/)).toBeVisible();

    await card.getByRole('button', { name: 'Deactivate account' }).click();
    await expect(card.getByText('Account deactivated.')).toBeVisible();
    await expect(card.getByText('Deactivated', { exact: true })).toBeVisible();

    await card.getByRole('button', { name: 'Reactivate account' }).click();
    await expect(card.getByText('Account reactivated.')).toBeVisible();
    await expect(card.getByText('Active', { exact: true })).toBeVisible();

    await page.locator('header').getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto('/home');
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('New staff must set a password, is denied Owner screens, signs out, and idle expiry signs them out', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(staffEmail);
    await page.getByLabel('Password').fill(staffResetTemp);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/set-password$/);
    await page.getByLabel('New password', { exact: true }).fill(staffNewPassword);
    await page.getByLabel('Confirm new password').fill(staffNewPassword);
    await page.getByRole('button', { name: 'Set password' }).click();

    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { name: 'Barista home' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);

    await page.goto('/users');
    await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();

    await page.locator('header').getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);

    await page.getByLabel('Email').fill(staffEmail);
    await page.getByLabel('Password').fill(staffNewPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Barista home' })).toBeVisible();

    // Removing the signed idle cookie simulates an expired 8-hour idle window.
    await page.context().clearCookies({ name: 'bb_idle' });
    await page.goto('/home');
    await expect(page).toHaveURL(/\/sign-in\?timeout=1$/);
    await expect(page.getByText('You were signed out after 8 hours without activity.')).toBeVisible();
    await page.goto('/home');
    await expect(page).toHaveURL(/\/sign-in$/);
  });
});
