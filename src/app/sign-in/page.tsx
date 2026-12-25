import { redirect } from 'next/navigation';
import { getActor } from '@/lib/auth/current-user';
import { SignInForm } from './sign-in-form';

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ timeout?: string }>;
}) {
  const actor = await getActor();
  if (actor) redirect(actor.mustChangePassword ? '/set-password' : '/home');

  const { timeout } = await searchParams;

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-10">
      <h1 className="text-2xl font-bold">BigBrew POS</h1>
      <p className="mt-1 mb-6 text-sm text-stone-600">Staff sign in</p>
      {timeout ? (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          You were signed out after 8 hours without activity. Sign in again to continue.
        </p>
      ) : null}
      <SignInForm />
    </main>
  );
}
