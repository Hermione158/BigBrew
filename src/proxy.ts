import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { IDLE_COOKIE, IDLE_TIMEOUT_MS, idleCookieOptions, isIdleValid, signIdle } from '@/lib/auth/idle';

// Refreshes Supabase Auth cookies and enforces the 8-hour idle timeout.
// This is not the authorization guard: pages and actions re-verify with getUser() and the users row.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookieOptions: { secure: process.env.NODE_ENV === 'production' },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const isSignInPage = request.nextUrl.pathname === '/sign-in';

  if (!userId) {
    if (isSignInPage) return response;
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/sign-in';
    redirectUrl.search = '';
    return NextResponse.redirect(redirectUrl);
  }

  if (isSignInPage) return response;

  const secret = process.env.SUPABASE_SECRET_KEY ?? '';
  const now = Date.now();
  if (!isIdleValid(request.cookies.get(IDLE_COOKIE)?.value, secret, now)) {
    await supabase.auth.signOut();
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/sign-in';
    redirectUrl.search = 'timeout=1';
    const redirectResponse = NextResponse.redirect(redirectUrl);
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    redirectResponse.cookies.delete(IDLE_COOKIE);
    return redirectResponse;
  }

  response.cookies.set(IDLE_COOKIE, signIdle(now, secret), idleCookieOptions(IDLE_TIMEOUT_MS / 1000));
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
