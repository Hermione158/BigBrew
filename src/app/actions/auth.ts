'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { IDLE_COOKIE } from '@/lib/auth/idle';
import { createClient } from '@/lib/supabase/server';

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const cookieStore = await cookies();
  cookieStore.delete(IDLE_COOKIE);
  redirect('/sign-in');
}
