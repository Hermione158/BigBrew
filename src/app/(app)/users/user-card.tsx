'use client';

import { useActionState } from 'react';
import { resetStaffPassword, setStaffActive, updateStaff, type UserActionState } from './actions';

const initialState: UserActionState = {};

type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'manager' | 'cashier' | 'barista';
  isActive: boolean;
};

function Feedback({ state }: { state: UserActionState }) {
  if (state.error) {
    return (
      <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
        {state.error}
      </p>
    );
  }
  if (state.success) {
    return (
      <p role="status" className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
        {state.success}
      </p>
    );
  }
  return null;
}

export function UserCard({ user, isSelf }: { user: StaffUser; isSelf: boolean }) {
  const [updateState, updateAction, updatePending] = useActionState(updateStaff, initialState);
  const [resetState, resetAction, resetPending] = useActionState(resetStaffPassword, initialState);
  const [activeState, activeAction, activePending] = useActionState(setStaffActive, initialState);

  return (
    <li className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">
            {user.name} {isSelf ? <span className="text-xs font-normal text-stone-500">(you)</span> : null}
          </p>
          <p className="truncate text-sm text-stone-600">{user.email}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
            user.isActive ? 'bg-green-100 text-green-900' : 'bg-stone-200 text-stone-700'
          }`}
        >
          {user.isActive ? 'Active' : 'Deactivated'}
        </span>
      </div>

      <form action={updateAction} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <input type="hidden" name="userId" value={user.id} />
        <div>
          <label htmlFor={`name-${user.id}`} className="block text-xs font-medium mb-1">
            Name
          </label>
          <input
            id={`name-${user.id}`}
            name="name"
            defaultValue={user.name}
            required
            maxLength={100}
            className="w-full min-h-11 rounded-lg border border-stone-300 px-3 py-2 text-base"
          />
        </div>
        <div>
          <label htmlFor={`role-${user.id}`} className="block text-xs font-medium mb-1">
            Role
          </label>
          <select
            id={`role-${user.id}`}
            name="role"
            defaultValue={user.role}
            className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
          >
            <option value="owner">Owner</option>
            <option value="manager">Manager</option>
            <option value="cashier">Cashier</option>
            <option value="barista">Barista</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={updatePending}
          className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
        >
          {updatePending ? 'Saving...' : 'Save'}
        </button>
      </form>
      <Feedback state={updateState} />

      <form action={resetAction} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <input type="hidden" name="userId" value={user.id} />
        <div className="flex-1">
          <label htmlFor={`temp-${user.id}`} className="block text-xs font-medium mb-1">
            New temporary password
          </label>
          <input
            id={`temp-${user.id}`}
            name="temporaryPassword"
            type="text"
            autoComplete="off"
            required
            minLength={8}
            maxLength={72}
            className="w-full min-h-11 rounded-lg border border-stone-300 px-3 py-2 text-base"
          />
        </div>
        <button
          type="submit"
          disabled={resetPending}
          className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium disabled:opacity-60"
        >
          {resetPending ? 'Resetting...' : 'Reset password'}
        </button>
      </form>
      <Feedback state={resetState} />

      <form action={activeAction} className="mt-3">
        <input type="hidden" name="userId" value={user.id} />
        <input type="hidden" name="active" value={user.isActive ? 'false' : 'true'} />
        <button
          type="submit"
          disabled={activePending}
          className={`min-h-11 rounded-lg px-4 text-sm font-medium disabled:opacity-60 ${
            user.isActive
              ? 'border border-red-300 text-red-800'
              : 'border border-stone-300 text-stone-800'
          }`}
        >
          {activePending ? 'Updating...' : user.isActive ? 'Deactivate account' : 'Reactivate account'}
        </button>
      </form>
      <Feedback state={activeState} />
    </li>
  );
}
