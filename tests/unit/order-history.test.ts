import { describe, expect, it } from 'vitest';
import {
  isSameManilaDay,
  isValidManilaDate,
  manilaDayStartUtc,
  resolveOrderHistoryFilter,
  todayInManila,
} from '@/lib/ordering/order-history';

describe('order history Manila date helpers', () => {
  it('maps a Manila day to a UTC window (UTC+8, no DST)', () => {
    expect(manilaDayStartUtc('2026-12-28').toISOString()).toBe('2026-12-27T16:00:00.000Z');
    // 2026-12-27 15:59:59 UTC is still Dec 27 in Manila; 16:00:00 UTC is Dec 28.
    expect(manilaDayStartUtc('2026-12-27').toISOString()).toBe('2026-12-26T16:00:00.000Z');
  });

  it('rejects impossible or malformed calendar dates', () => {
    expect(isValidManilaDate('2026-12-28')).toBe(true);
    expect(isValidManilaDate('2026-02-29')).toBe(false);
    expect(isValidManilaDate('2024-02-29')).toBe(true);
    expect(isValidManilaDate('2026-13-01')).toBe(false);
    expect(isValidManilaDate('2026-2-3')).toBe(false);
    expect(isValidManilaDate('not-a-date')).toBe(false);
  });

  it('computes today in Manila across the UTC date boundary', () => {
    expect(todayInManila(new Date('2026-12-28T15:59:59.000Z'))).toBe('2026-12-28');
    expect(todayInManila(new Date('2026-12-28T16:00:00.000Z'))).toBe('2026-12-29');
  });

  it('treats two instants as the same day only within one Manila calendar day', () => {
    expect(
      isSameManilaDay(new Date('2026-12-27T15:59:59.000Z'), new Date('2026-12-27T16:00:00.000Z')),
    ).toBe(false);
    expect(
      isSameManilaDay(new Date('2026-12-27T16:00:00.000Z'), new Date('2026-12-28T15:59:59.000Z')),
    ).toBe(true);
    expect(
      isSameManilaDay(new Date('2026-12-28T15:59:59.000Z'), new Date('2026-12-28T16:00:00.000Z')),
    ).toBe(false);
  });

  it('defaults to today in Manila when dates are omitted or blank', () => {
    const now = new Date('2026-12-28T16:30:00.000Z');
    const filter = resolveOrderHistoryFilter({ from: '', to: ' ', firstName: '  ' }, now);
    expect(filter.error).toBeNull();
    expect(filter.from).toBe('2026-12-29');
    expect(filter.to).toBe('2026-12-29');
    expect(filter.firstName).toBe('');
    expect(filter.range).toEqual({
      startUtc: new Date('2026-12-28T16:00:00.000Z'),
      endExclusiveUtc: new Date('2026-12-29T16:00:00.000Z'),
    });
  });

  it('builds an inclusive multi-day range and trims/changes search safely', () => {
    const filter = resolveOrderHistoryFilter({
      from: '2026-12-27',
      to: '2026-12-28',
      firstName: ['  Juan  ', 'ignored'],
    });
    expect(filter).toEqual({
      from: '2026-12-27',
      to: '2026-12-28',
      firstName: 'Juan',
      error: null,
      range: {
        startUtc: new Date('2026-12-26T16:00:00.000Z'),
        endExclusiveUtc: new Date('2026-12-28T16:00:00.000Z'),
      },
    });
  });

  it('caps the search term and reports invalid or inverted dates clearly', () => {
    expect(resolveOrderHistoryFilter({ firstName: 'a'.repeat(150) }).firstName).toHaveLength(100);
    expect(resolveOrderHistoryFilter({ from: '2026-02-30', to: '2026-03-01' })).toMatchObject({
      error: 'Enter valid dates in YYYY-MM-DD format.',
      range: null,
    });
    expect(resolveOrderHistoryFilter({ from: '2026-12-28', to: '2026-12-27' })).toMatchObject({
      error: '"To" date must be on or after "From" date.',
      range: null,
    });
  });
});
