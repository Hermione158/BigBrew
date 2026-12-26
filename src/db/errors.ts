// Drizzle wraps driver errors in `.cause`; walk the chain to find PostgreSQL error codes.
export function isUniqueViolation(error: unknown): boolean {
  let current = error as { code?: string; cause?: unknown } | undefined;
  while (current && typeof current === 'object') {
    if (current.code === '23505') return true;
    current = current.cause as { code?: string; cause?: unknown } | undefined;
  }
  return false;
}
