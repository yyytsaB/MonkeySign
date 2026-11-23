import { describe, expect, it } from 'vitest';
import { SUS_ITEM_COUNT, susItemScores, susScore } from './sus';

describe('System Usability Scale score', () => {
  it('is 50 when every answer is neutral (3)', () => {
    expect(susScore(Array(10).fill(3))).toBe(50);
  });

  it('is 100 for the best answers (5 on the odd statements, 1 on the even ones)', () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
  });

  it('is 0 for the worst answers (1 on the odd statements, 5 on the even ones)', () => {
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
  });

  it('follows ((sum of odd − 5) + (25 − sum of even)) × 2.5 for a mixed set', () => {
    // odd: 4+5+3+4+5 = 21 -> 16; even: 2+1+3+2+1 = 9 -> 16; (16 + 16) × 2.5 = 80
    expect(susScore([4, 2, 5, 1, 3, 3, 4, 2, 5, 1])).toBe(80);
    // odd: 3+4+2+5+3 = 17 -> 12; even: 3+2+4+1+2 = 12 -> 13; (12 + 13) × 2.5 = 62.5
    expect(susScore([3, 3, 4, 2, 2, 4, 5, 1, 3, 2])).toBe(62.5);
  });

  it('gives each statement 0 to 4 points, odd ones answer − 1 and even ones 5 − answer', () => {
    expect(SUS_ITEM_COUNT).toBe(10);
    expect(susItemScores([4, 2, 5, 1, 3, 3, 4, 2, 5, 1])).toEqual([3, 3, 4, 4, 2, 2, 3, 3, 4, 4]);
  });

  it('refuses anything but ten whole answers from 1 to 5', () => {
    expect(() => susScore([3, 3, 3])).toThrow('INVALID_SUS_ANSWERS');
    expect(() => susScore([...Array(9).fill(3), 6])).toThrow('INVALID_SUS_ANSWERS');
    expect(() => susScore([...Array(9).fill(3), 0])).toThrow('INVALID_SUS_ANSWERS');
    expect(() => susScore([...Array(9).fill(3), 2.5])).toThrow('INVALID_SUS_ANSWERS');
    expect(() => susScore([...Array(9).fill(3), Number.NaN])).toThrow('INVALID_SUS_ANSWERS');
  });
});
