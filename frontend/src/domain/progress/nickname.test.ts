import { describe, expect, it } from 'vitest';
import { displayNickname, isNickname, NICKNAME_MAX, NICKNAME_MIN } from './nickname';

describe('nickname rules', () => {
  it('accepts 2 to 12 capital letters A–Z, the way they are fingerspelled', () => {
    expect([NICKNAME_MIN, NICKNAME_MAX]).toEqual([2, 12]);
    for (const ok of ['AB', 'ANNA', 'JESSA', 'ABCDEFGHIJKL']) expect(isNickname(ok)).toBe(true);
  });

  it.each(['', 'A', 'ABCDEFGHIJKLM', 'anna', 'Anna', 'AN NA', 'ANNA-MAE', 'A1', 'ÑOÑO', 'NG', 42, null, undefined, ['ANNA']])(
    'refuses %j',
    (value) => {
      if (value === 'NG') return expect(isNickname(value)).toBe(true); // two letters N, G: fine (the NG letter form is not offered)
      expect(isNickname(value)).toBe(false);
    },
  );

  it('shows it with a capital first letter', () => {
    expect(displayNickname('ANNA')).toBe('Anna');
    expect(displayNickname('JO')).toBe('Jo');
  });
});
