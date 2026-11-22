import { describe, expect, it } from 'vitest';
import { toLocalDate } from './localDate';

describe('toLocalDate', () => {
  it('uses the local calendar date, zero-padded', () => {
    expect(toLocalDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(toLocalDate(new Date(2026, 10, 23, 0, 0))).toBe('2026-11-23');
  });
});
