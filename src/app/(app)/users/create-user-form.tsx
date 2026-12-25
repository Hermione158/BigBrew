'use client';

import { useActionState } from 'react';
import { createStaff, type UserActionState } from './actions';

const initialState: UserActionState = {};

export function CreateUserForm() {
  const [state, formAction, pending] = useActionState(createStaff, initialState);

  return (
    <form action={formAction} className="space-y-3 rounded-xl border border-stone-200 bg-white p-4" noValidate>
      <h2 className="font-semibold">Create staff account</h2>
      <div>
        <label htmlFor="new-name" className="block text-sm font-medium mb-1">
          Name
        </label>
        <input
          id="new-name"
          name="name"
          required
          maxLength={100}
          className="w-full min-h-11 rounded-lg border border-stone-300 px-3 py-2 text-base"
        />
      </div>
      <div>
        <label htmlFor="new-email" className="block text-sm font-medium mb-1">
          Email
        </label>
        <input
          id="new-email"
          name="email"
          type="email"
          required
          className="w-full min-h-11 rounded-lg border border-stone-300 px-3 py-2 text-base"
        />
      </div>
      <div>
        <label htmlFor="new-role" className="block text-sm font-medium mb-1">
          Role
        </label>
        <select
          id="new-role"
          name="role"
          defaultValue="cashier"
          className="w-full min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
        >
          <option value="owner">Owner</option>
          <option value="manager">Manager</option>
          <option value="cashier">Cashier</option>
          <option value="barista">Barista</option>
        </select>
      </div>
      <div>
        <label htmlFor="new-temp-password" className="block text-sm font-medium mb-1">
          Temporary password (min 8 characters)
        </label>
        <input
          id="new-temp-password"
          name="temporaryPassword"
          type="text"
          autoComplete="off"
          required
          minLength={8}
          maxLength={72}
          className="w-full min-h-11 rounded-lg border border-stone-300 px-3 py-2 text-base"
        />
      </div>
      {state.error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
          {state.success}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full min-h-12 rounded-lg bg-amber-700 px-4 py-3 font-semibold text-white disabled:opacity-60"
      >
        {pending ? 'Creating...' : 'Create account'}
      </button>
    </form>
  );
}
