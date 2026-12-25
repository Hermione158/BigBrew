import { redirect } from 'next/navigation';
import { getActor } from '@/lib/auth/current-user';
import { signOut } from '../actions/auth';
import { SetPasswordForm } from './set-password-form';

export default async function SetPasswordPage() {
  const actor = await getActor();
  if (!actor) redirect('/sign-in');
  if (!actor.mustChangePassword) redirect('/home');

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-10">
      <h1 className="text-2xl font-bold">Set your password</h1>
      <p className="mt-1 mb-6 text-sm text-stone-600">Signed in as {actor.email}</p>
      <SetPasswordForm />
      <form action={signOut} className="mt-6 text-center">
        <button
          type="submit"
          className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium"
        >
          Sign out
        </button>
      </form>
    </main>
  );
}
