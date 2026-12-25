'use server';

import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { IDLE_COOKIE, IDLE_TIMEOUT_MS, idleCookieOptions, signIdle } from '@/lib/auth/idle';
import { createClient } from '@/lib/supabase/server';
import { firstIssue, signInSchema } from '@/lib/validation';

export type SignInState = { error?: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = signInSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Generic message: never reveal whether the email exists.
  if (error) return { error: 'Incorrect email or password.' };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Incorrect email or password.' };

  const [row] = await getDb().select().from(users).where(eq(users.id, user.id)).limit(1);
  if (!row || !row.isActive) {
    await supabase.auth.signOut();
    return { error: 'This account is not active. Contact the Owner.' };
  }

  const cookieStore = await cookies();
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) return { error: 'Sign-in is not configured. Try again later.' };
  cookieStore.set(IDLE_COOKIE, signIdle(Date.now(), secret), idleCookieOptions(IDLE_TIMEOUT_MS / 1000));

  redirect(row.mustChangePassword ? '/set-password' : '/home');
}
