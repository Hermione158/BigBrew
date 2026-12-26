import { describe, expect, it } from 'vitest';
import {
  createStaffSchema,
  nameSchema,
  passwordSchema,
  setPasswordSchema,
  signInSchema,
  updateStaffSchema,
} from '@/lib/validation';

describe('password rules', () => {
  it('accepts exactly 8 characters and rejects 7', () => {
    expect(passwordSchema.safeParse('12345678').success).toBe(true);
    expect(passwordSchema.safeParse('1234567').success).toBe(false);
  });

  it('rejects passwords longer than 72 characters', () => {
    expect(passwordSchema.safeParse('a'.repeat(72)).success).toBe(true);
    expect(passwordSchema.safeParse('a'.repeat(73)).success).toBe(false);
  });

  it('requires matching confirmation on set-password', () => {
    expect(setPasswordSchema.safeParse({ password: 'secret123', confirmPassword: 'secret123' }).success).toBe(true);
    const mismatch = setPasswordSchema.safeParse({ password: 'secret123', confirmPassword: 'secret124' });
    expect(mismatch.success).toBe(false);
  });

  it('normalizes sign-in email and requires a password', () => {
    const parsed = signInSchema.parse({ email: '  Staff@Example.com ', password: 'x' });
    expect(parsed.email).toBe('staff@example.com');
    expect(signInSchema.safeParse({ email: 'staff@example.com', password: '' }).success).toBe(false);
  });
});

describe('staff account input', () => {
  it('validates role and temporary password', () => {
    const ok = createStaffSchema.safeParse({
      name: '  Test Barista ',
      email: 'barista@example.invalid',
      role: 'barista',
      temporaryPassword: 'temporary1',
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.name).toBe('Test Barista');

    expect(
      createStaffSchema.safeParse({
        name: 'Bad Role',
        email: 'x@example.invalid',
        role: 'admin',
        temporaryPassword: 'temporary1',
      }).success,
    ).toBe(false);

    expect(
      createStaffSchema.safeParse({
        name: 'Short Pass',
        email: 'x@example.invalid',
        role: 'cashier',
        temporaryPassword: '1234567',
      }).success,
    ).toBe(false);
  });
});

describe('staff name validation', () => {
  it('accepts real names with at least 2 letters (including short nicknames)', () => {
    for (const name of ['MJ', 'ED', 'RJ', 'CJ', 'Ed', 'Jo', 'Li', 'M.J.', 'Joy', 'Juan Dela Cruz', 'Ma. Teresa', 'Ñico']) {
      expect(nameSchema.safeParse(name).success, name).toBe(true);
    }
    expect(nameSchema.parse('  MJ  ')).toBe('MJ');
  });

  it('rejects names with fewer than 2 letters, digits, or symbols', () => {
    for (const name of ['J', 'O', 'J.', '21312312', '3213', 'Jo123', '<script>', '   ', '']) {
      expect(nameSchema.safeParse(name).success, name).toBe(false);
    }
  });

  it('applies the same name rule on create and update', () => {
    const base = { email: 'x@example.invalid', role: 'barista', temporaryPassword: 'temporary1' };
    expect(createStaffSchema.safeParse({ ...base, name: 'MJ' }).success).toBe(true);
    expect(createStaffSchema.safeParse({ ...base, name: '21312312' }).success).toBe(false);

    const userId = '00000000-0000-4000-8000-000000000000';
    expect(updateStaffSchema.safeParse({ userId, name: 'MJ', role: 'barista' }).success).toBe(true);
    expect(updateStaffSchema.safeParse({ userId, name: 'J', role: 'barista' }).success).toBe(false);
    expect(updateStaffSchema.safeParse({ userId, name: 'Jo123', role: 'barista' }).success).toBe(false);
  });
});
