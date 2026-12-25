'use client';

import { useActionState } from 'react';
import { setPassword, type SetPasswordState } from './actions';

const initialState: SetPasswordState = {};

export function SetPasswordForm() {
  const [state, formAction, pending] = useActionState(setPassword, initialState);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <p className="text-sm text-stone-600">
        Set your own password before continuing. Use at least 8 characters.
      </p>
      <div>
        <label htmlFor="password" className="block text-sm font-medium mb-1">
          New password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="w-full min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
        />
      </div>
      <div>
        <label htmlFor="confirmPassword" className="block text-sm font-medium mb-1">
          Confirm new password
        </label>
        <input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="w-full min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
        />
      </div>
      {state.error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full min-h-12 rounded-lg bg-amber-700 px-4 py-3 font-semibold text-white disabled:opacity-60"
      >
        {pending ? 'Saving...' : 'Set password'}
      </button>
    </form>
  );
}
