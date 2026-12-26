import type { MenuActionState } from './actions';

export function MenuFeedback({ state }: { state: MenuActionState }) {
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
