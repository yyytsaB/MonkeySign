import { describe, expect, it } from 'vitest';
import { emptyProgress, parseProgress, recordActivity, type ProgressState } from './progress';
import { getProgressSummary } from './review';
import { BARYA, buyItem, DAILY_BARYA_CAP, earnBarya, finaleBarya, recordReviewReward, shelvesOpen, speedrunBarya, STORE_ITEMS, useItem } from './store';

const withBarya = (barya: number, items: Partial<ProgressState['items']> = {}): ProgressState => ({
  ...emptyProgress(),
  barya,
  items: { ...emptyProgress().items, ...items },
});

describe('Barya', () => {
  it('uses the spec amounts, and half for a relaxed Speedrun', () => {
    expect(BARYA).toEqual({
      LESSON: 10,
      LESSON_REPLAY: 2,
      PRACTICE: 5,
      MASTER: 10,
      STAGE_REPLAY: 2,
      QUIZ_RIGHT_ANSWER: 1,
      REVIEW: 5,
      BOSS_WIN: 30,
      BOSS_REWIN: 10,
      NEW_DAY: 5,
      FINALE_FIRST_CLEAR: 20,
    });
    expect(DAILY_BARYA_CAP).toBe(50);
    expect(speedrunBarya(13, false)).toBe(13);
    expect(speedrunBarya(13, true)).toBe(6);
  });

  it('pays the Alphabet Finale 1 per 2 letters with cue cards, 1 per letter without, plus 20 once on the first clear', () => {
    expect(finaleBarya(25, true, false)).toBe(12);
    expect(finaleBarya(25, false, false)).toBe(25);
    expect(finaleBarya(23, true, true)).toBe(31);
    expect(finaleBarya(0, false, false)).toBe(0);
  });

  it('adds whole, non-negative amounts only', () => {
    expect(earnBarya(withBarya(5), 10, '2026-11-23').barya).toBe(15);
    const s = withBarya(5);
    expect(earnBarya(s, 0, '2026-11-23')).toBe(s);
    expect(earnBarya(s, -3, '2026-11-23')).toBe(s);
  });

  it('earns at most 50 a day, counted again from 0 the next day', () => {
    let s = earnBarya(withBarya(0), 45, '2026-11-23');
    s = earnBarya(s, 20, '2026-11-23');
    expect(s).toMatchObject({ barya: 50, daily: { day: '2026-11-23', barya: 50 } });
    expect(earnBarya(s, 10, '2026-11-23')).toBe(s);
    s = earnBarya(s, 10, '2026-11-24');
    expect(s).toMatchObject({ barya: 60, daily: { day: '2026-11-24', barya: 10, reviewed: false } });
  });

  it('pays for the first finished Daily Review of a day only', () => {
    let s = recordReviewReward(withBarya(0), '2026-11-23');
    expect(s).toMatchObject({ barya: 5, daily: { reviewed: true } });
    expect(recordReviewReward(s, '2026-11-23')).toBe(s);
    s = recordReviewReward(s, '2026-11-24');
    expect(s.barya).toBe(10);
  });

  it('gives the new-day bonus once per day', () => {
    const day1 = recordActivity(emptyProgress(), 'LESSON', '2026-11-23');
    expect(day1.barya).toBe(5);
    expect(recordActivity(day1, 'QUIZ', '2026-11-23').barya).toBe(5);
    expect(recordActivity(day1, 'QUIZ', '2026-11-24').barya).toBe(10);
  });
});

describe('Sari-Sari Store', () => {
  it('stocks four single-use items on three shelves', () => {
    expect(STORE_ITEMS.map((i) => [i.id, i.shelf, i.price])).toEqual([
      ['BROWNOUT_PASS', 1, 50],
      ['KAPE', 2, 40],
      ['PANDESAL', 2, 40],
      ['PAMATO', 3, 60],
    ]);
  });

  it('opens a shelf per module cleared, the last only when every module is cleared', () => {
    expect([0, 1, 2, 3, 4].map((n) => shelvesOpen(n, 4))).toEqual([0, 1, 2, 2, 3]);
    expect(shelvesOpen(2, 2)).toBe(3);
  });

  it('buys an item on an open shelf with enough Barya', () => {
    const s = buyItem(withBarya(60), 'PANDESAL', 2);
    expect(s).toMatchObject({ barya: 20, items: { PANDESAL: 1 } });
    expect(() => buyItem(withBarya(500), 'PAMATO', 2)).toThrow('SHELF_LOCKED');
    expect(() => buyItem(withBarya(39), 'KAPE', 2)).toThrow('NOT_ENOUGH_BARYA');
  });

  it('uses an owned item once', () => {
    const s = useItem(withBarya(0, { KAPE: 1 }), 'KAPE');
    expect(s.items.KAPE).toBe(0);
    expect(() => useItem(s, 'KAPE')).toThrow('NOT_OWNED');
  });
});

describe('Brownout Pass', () => {
  const away = (last: string, passes: number): ProgressState => ({
    ...withBarya(0, { BROWNOUT_PASS: passes }),
    streak: { current: 5, best: 5, last },
  });

  it('covers each missed day, one pass per day, keeping the streak going', () => {
    const s = recordActivity(away('2026-11-20', 2), 'LESSON', '2026-11-23'); // missed 21 and 22
    expect(s.streak).toEqual({ current: 6, best: 6, last: '2026-11-23' });
    expect(s.items.BROWNOUT_PASS).toBe(0);
  });

  it('uses none when there are not enough passes for every missed day', () => {
    const s = recordActivity(away('2026-11-19', 2), 'LESSON', '2026-11-23'); // missed 3 days
    expect(s.streak.current).toBe(1);
    expect(s.items.BROWNOUT_PASS).toBe(2);
  });

  it('keeps the shown streak alive while enough passes are owned (the mascot is still bored)', () => {
    const summary = getProgressSummary(away('2026-11-20', 2), [], '2026-11-23');
    expect(summary).toMatchObject({ streak: 5, bored: true, brownoutPasses: 2 });
    expect(getProgressSummary(away('2026-11-20', 1), [], '2026-11-23').streak).toBe(0);
  });
});

describe('parseProgress (store fields)', () => {
  it('reads Barya and item counts, and defaults them to 0 when missing or invalid', () => {
    const base = { v: 1, lessons: {}, cleared: [], signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 } };
    expect(parseProgress(base)).toMatchObject({ barya: 0, items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 } });
    expect(parseProgress({ ...base, barya: 70, items: { KAPE: 2, PAMATO: -1, GOLD: 9 } })).toMatchObject({
      barya: 70,
      items: { BROWNOUT_PASS: 0, KAPE: 2, PANDESAL: 0, PAMATO: 0 },
    });
    expect(parseProgress({ ...base, barya: 70, items: { GOLD: 9 } }).items).not.toHaveProperty('GOLD');
  });
});
