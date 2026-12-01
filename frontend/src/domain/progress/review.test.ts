import { describe, expect, it } from 'vitest';
import { emptyProgress, type ProgressState, type SignProgress } from './progress';
import { getDailyReviewQueue, getProgressSummary } from './review';

const TODAY = '2026-11-23';
const withSigns = (signs: Record<string, SignProgress>, extra: Partial<ProgressState> = {}): ProgressState => ({ ...emptyProgress(), signs, ...extra });
const s = (m: number, due: string, seen = '2026-11-01'): SignProgress => ({ m, seen, due });

describe('getDailyReviewQueue', () => {
  it('asks due signs first, oldest due first, then the weakest seen signs', () => {
    const state = withSigns({ a: s(4, '2026-11-30'), b: s(1, '2026-11-22'), c: s(2, '2026-11-10'), d: s(0, '2026-11-23'), e: s(1, '2026-11-25') });
    expect(getDailyReviewQueue(state, ['a', 'b', 'c', 'd', 'e'], TODAY)).toEqual(['c', 'b', 'd', 'e', 'a']);
  });

  it('caps at 10 (default) or the given max', () => {
    const signs = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`x${i}`, s(1, `2026-11-${String(i + 1).padStart(2, '0')}`)]));
    const ids = Object.keys(signs);
    expect(getDailyReviewQueue(withSigns(signs), ids, TODAY)).toEqual(ids.slice(0, 10));
    expect(getDailyReviewQueue(withSigns(signs), ids, TODAY, 3)).toEqual(ids.slice(0, 3));
  });

  it('only asks signs in the given catalog list, and never signs not seen yet', () => {
    const state = withSigns({ a: s(1, '2026-11-01'), gone: s(0, '2026-11-01') });
    expect(getDailyReviewQueue(state, ['a', 'never-seen'], TODAY)).toEqual(['a']);
    expect(getDailyReviewQueue(emptyProgress(), ['a', 'b'], TODAY)).toEqual([]);
  });

  it('breaks ties by catalog order', () => {
    const state = withSigns({ b: s(1, '2026-11-20'), a: s(1, '2026-11-20') });
    expect(getDailyReviewQueue(state, ['a', 'b'], TODAY)).toEqual(['a', 'b']);
  });
});

describe('getProgressSummary', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const signs = { a: s(5, '2026-12-01'), b: s(5, '2026-11-20'), c: s(2, '2026-11-23'), d: s(1, '2026-11-24'), gone: s(5, '2026-11-01') };

  it('counts mastered and due signs among the catalog ones', () => {
    const summary = getProgressSummary(withSigns(signs), ids, TODAY);
    expect(summary).toMatchObject({ mastered: 2, total: 4, due: 2, seen: 4 });
  });

  it('shows the streak while it is alive (today or yesterday) and 0 once a day is missed', () => {
    const streak = (last: string | null) => getProgressSummary(withSigns({}, { streak: { current: 3, best: 7, last } }), ids, TODAY);
    expect(streak(TODAY)).toMatchObject({ streak: 3, bestStreak: 7, activeToday: true, bored: false });
    expect(streak('2026-11-22')).toMatchObject({ streak: 3, activeToday: false, bored: false });
    expect(streak('2026-11-21')).toMatchObject({ streak: 0, bestStreak: 7, bored: true });
    expect(streak(null)).toMatchObject({ streak: 0, activeToday: false, bored: false });
  });

  it('reports a streak that ended and is not settled yet (the streak-lost scene), and none while alive or settled', () => {
    const lost = (streak: ProgressState['streak'], passes = 0) =>
      getProgressSummary(withSigns({}, { streak, items: { ...emptyProgress().items, BROWNOUT_PASS: passes } }), ids, TODAY).lostStreak;
    expect(lost({ current: 5, best: 7, last: '2026-11-20' })).toBe(5); // away 3 days, no passes
    expect(lost({ current: 5, best: 7, last: '2026-11-22' })).toBe(0); // alive: active yesterday
    expect(lost({ current: 5, best: 7, last: '2026-11-21' }, 1)).toBe(0); // a Brownout Pass covers the missed day
    expect(lost({ current: 0, best: 7, last: null })).toBe(0); // already settled
  });
});

describe('getProgressSummary week', () => {
  // 2026-11-23 is a Monday; 2026-11-26 a Thursday.
  const streak = (current: number, last: string | null) => ({ ...emptyProgress(), streak: { current, best: current, last } });

  it('marks the live streak days of this week, Monday first', () => {
    expect(getProgressSummary(streak(3, '2026-11-26'), [], '2026-11-26').week).toEqual([false, true, true, true, false, false, false]);
  });

  it('keeps yesterday’s streak and clips days before this Monday', () => {
    expect(getProgressSummary(streak(5, '2026-11-24'), [], '2026-11-25').week).toEqual([true, true, false, false, false, false, false]);
  });

  it('is empty with no streak or a broken one', () => {
    expect(getProgressSummary(emptyProgress(), [], TODAY).week).toEqual(Array(7).fill(false));
    expect(getProgressSummary(streak(4, '2026-11-20'), [], '2026-11-26').week).toEqual(Array(7).fill(false));
  });
});
