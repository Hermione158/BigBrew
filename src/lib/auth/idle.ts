import { createHmac, timingSafeEqual } from 'node:crypto';

export const IDLE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
export const IDLE_COOKIE = 'bb_idle';

function macFor(timestampMs: number, secret: string): string {
  return createHmac('sha256', secret).update(`bigbrew-idle:${timestampMs}`).digest('base64url');
}

export function signIdle(timestampMs: number, secret: string): string {
  return `${timestampMs}.${macFor(timestampMs, secret)}`;
}

// Missing, tampered, future-dated, or older than the 8-hour idle window is rejected.
export function isIdleValid(value: string | undefined, secret: string, nowMs: number): boolean {
  if (!value || !secret) return false;
  const dot = value.indexOf('.');
  if (dot < 1) return false;
  const timestampMs = Number(value.slice(0, dot));
  const givenMac = value.slice(dot + 1);
  if (!Number.isFinite(timestampMs) || !givenMac) return false;
  if (nowMs - timestampMs > IDLE_TIMEOUT_MS || timestampMs > nowMs + 5 * 60 * 1000) return false;
  const expected = Buffer.from(macFor(timestampMs, secret));
  const given = Buffer.from(givenMac);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function idleCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
  };
}
