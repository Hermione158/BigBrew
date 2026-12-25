import { z } from 'zod';
import { ROLES } from './permissions';

// Supabase Auth uses bcrypt, which only considers the first 72 bytes.
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.');

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
  password: z.string().min(1, 'Enter your password.').max(72, 'Incorrect email or password.'),
});

export const setPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const createStaffSchema = z.object({
  name: z.string().trim().min(1, 'Enter the staff name.').max(100, 'Name is too long.'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
  role: z.enum(ROLES),
  temporaryPassword: passwordSchema,
});

export const updateStaffSchema = z.object({
  userId: z.uuid(),
  name: z.string().trim().min(1, 'Enter the staff name.').max(100, 'Name is too long.'),
  role: z.enum(ROLES),
});

export const resetPasswordSchema = z.object({
  userId: z.uuid(),
  temporaryPassword: passwordSchema,
});

export const userActionSchema = z.object({ userId: z.uuid() });

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Please check the form and try again.';
}
