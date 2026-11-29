import { describe, expect, it } from 'vitest';
import { Decimal, format, formatDuration, fromSaved, toSaved } from '../../src/core/bignum.ts';

describe('format', () => {
  it.each([
    [0, '0'],
    [7, '7'],
    [999, '999'],
    [12345, '12,345'],
    [999999, '999,999'],
    [1e6, '1M'],
    [1234567, '1.23M'],
    [999999999, '999M'],
    [4.56e10, '45.6B'],
    [1e33, '1Dc'],
    ['1.23e45', '1.23e45'],
    ['9.99e307', '9.99e307'],
    ['1e1000000', '1e1,000,000'],
  ])('%s → %s', (value, expected) => {
    expect(format(value)).toBe(expected);
  });

  it('never rounds up into the next tier', () => {
    expect(format(999_999_999)).toBe('999M');
    expect(format(999_950)).toBe('999,950');
  });

  it('is not fooled by float error in the mantissa', () => {
    expect(format(new Decimal('1.5e400'))).toBe('1.5e400');
    expect(format(new Decimal('1e45'))).toBe('1e45');
    expect(format(new Decimal('1e36'))).toBe('1e36');
    expect(format(new Decimal('1e33'))).toBe('1Dc');
    expect(format(Decimal.pow(10, 18))).toBe('1Qi');
  });

  it('shows fractions for small rates when asked', () => {
    expect(format(1.25, { fraction: true })).toBe('1.25');
    expect(format(12.34, { fraction: true })).toBe('12.3');
    expect(format(3, { fraction: true })).toBe('3');
  });

  it('formats towers past 1e(1e15)', () => {
    expect(format(new Decimal('ee10'))).toBe('e10B');
    expect(format(new Decimal('eee10'))).toMatch(/^ee/);
  });

  it('handles negatives', () => {
    expect(format(-1500)).toBe('-1,500');
  });
});

describe('save form', () => {
  it('round-trips exactly', () => {
    for (const v of ['0', '1', '123.456', '1e100', '1.23e308', '1e1000000', 'ee50']) {
      const d = new Decimal(v);
      expect(fromSaved(toSaved(d)).eq(d)).toBe(true);
    }
  });
  it('turns garbage into zero', () => {
    expect(fromSaved(undefined).eq(0)).toBe(true);
    expect(fromSaved('banana').eq(0)).toBe(true);
    expect(fromSaved({}).eq(0)).toBe(true);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [45, '45s'],
    [200, '3m 20s'],
    [7500, '2h 5m'],
    [3 * 86400 + 4 * 3600, '3d 4h'],
  ])('%s → %s', (s, expected) => expect(formatDuration(s)).toBe(expected));
});
