import { createClient } from '@supabase/supabase-js';

// Server-only. Uses the Supabase secret key to manage staff Auth accounts.
// Never import this module from a Client Component.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error('Supabase admin environment variables are not configured');
  return createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
