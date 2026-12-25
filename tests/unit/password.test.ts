import { describe, expect, it } from 'vitest';
import { createStaffSchema, passwordSchema, setPasswordSchema, signInSchema } from '@/lib/validation';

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
