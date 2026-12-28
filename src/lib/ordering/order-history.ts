const MANILA_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_FIRST_NAME_LENGTH = 100;

export type OrderHistorySearchParams = {
  from?: string | string[];
  to?: string | string[];
  firstName?: string | string[];
};

export type OrderHistoryFilter = {
  from: string;
  to: string;
  firstName: string;
  error: string | null;
  range: { startUtc: Date; endExclusiveUtc: Date } | null;
};

function single(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

// Philippines has no DST; Manila days are fixed UTC+8 windows.
export function isValidManilaDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function todayInManila(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + MANILA_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function manilaDayStartUtc(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) - MANILA_UTC_OFFSET_MS);
}

export function isSameManilaDay(instant: Date, now: Date = new Date()): boolean {
  return todayInManila(instant) === todayInManila(now);
}

export function resolveOrderHistoryFilter(
  params: OrderHistorySearchParams,
  now: Date = new Date(),
): OrderHistoryFilter {
  const today = todayInManila(now);
  const from = single(params.from).trim() || today;
  const to = single(params.to).trim() || today;
  const firstName = single(params.firstName).trim().slice(0, MAX_FIRST_NAME_LENGTH);

  if (!isValidManilaDate(from) || !isValidManilaDate(to)) {
    return { from, to, firstName, error: 'Enter valid dates in YYYY-MM-DD format.', range: null };
  }
  if (to < from) {
    return { from, to, firstName, error: '"To" date must be on or after "From" date.', range: null };
  }

  const startUtc = manilaDayStartUtc(from);
  const endExclusiveUtc = new Date(manilaDayStartUtc(to).getTime() + DAY_MS);
  return { from, to, firstName, error: null, range: { startUtc, endExclusiveUtc } };
}
