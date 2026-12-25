import { describe, expect, it } from 'vitest';
import { IDLE_TIMEOUT_MS, signIdle, isIdleValid } from '@/lib/auth/idle';

const secret = 'test-signing-secret';
const now = 1_800_000_000_000;

describe('idle timeout cookie', () => {
  it('accepts a fresh signed timestamp', () => {
    expect(isIdleValid(signIdle(now, secret), secret, now)).toBe(true);
    expect(isIdleValid(signIdle(now - IDLE_TIMEOUT_MS, secret), secret, now)).toBe(true);
  });

  it('rejects once 8 hours have passed', () => {
    expect(isIdleValid(signIdle(now - IDLE_TIMEOUT_MS - 1, secret), secret, now)).toBe(false);
  });

  it('rejects tampered values and wrong secrets', () => {
    const cookie = signIdle(now, secret);
    expect(isIdleValid(`${now + 1}.${cookie.split('.')[1]}`, secret, now)).toBe(false);
    expect(isIdleValid(cookie, 'other-secret', now)).toBe(false);
    expect(isIdleValid('', secret, now)).toBe(false);
    expect(isIdleValid(undefined, secret, now)).toBe(false);
  });

  it('rejects far-future timestamps', () => {
    expect(isIdleValid(signIdle(now + 10 * 60 * 1000, secret), secret, now)).toBe(false);
  });
});
