import { redirect } from 'next/navigation';
import { getActor } from '@/lib/auth/current-user';

export default async function IndexPage() {
  const actor = await getActor();
  if (!actor) redirect('/sign-in');
  if (actor.mustChangePassword) redirect('/set-password');
  redirect('/home');
}
