import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  emptyProgress,
  parseProgress,
  recordActivity,
  recordLessonDone,
  recordModuleCleared,
  recordSignAttempt,
  recordSpeedrun,
  REVIEW_INTERVAL_DAYS,
  type ProgressState,
} from './progress';

const frozen = <T>(value: T): T => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
};

describe('local dates', () => {
  it('counts calendar days across month, year and leap-day ends', () => {
    expect(daysBetween('2026-11-23', '2026-11-24')).toBe(1);
    expect(daysBetween('2026-11-30', '2026-12-01')).toBe(1);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2026-11-24', '2026-11-23')).toBe(-1);
    expect(addDays('2026-12-30', 4)).toBe('2027-01-03');
  });
});

describe('recordActivity (streak)', () => {
  const day = (last: string | null, current: number, best = current): ProgressState => frozen({ ...emptyProgress(), streak: { current, best, last } });

  it('starts at 1, keeps the same day, grows on the next day and keeps the best', () => {
    let s = recordActivity(emptyProgress(), 'LESSON', '2026-11-23');
    expect(s.streak).toEqual({ current: 1, best: 1, last: '2026-11-23' });
    s = recordActivity(s, 'QUIZ', '2026-11-23');
    expect(s.streak).toEqual({ current: 1, best: 1, last: '2026-11-23' });
    s = recordActivity(s, 'REVIEW', '2026-11-24');
    expect(s.streak).toEqual({ current: 2, best: 2, last: '2026-11-24' });
  });

  it('grows across a year end and restarts at 1 after a missed day, keeping the best', () => {
    expect(recordActivity(day('2026-12-31', 3), 'SPEEDRUN', '2027-01-01').streak).toEqual({ current: 4, best: 4, last: '2027-01-01' });
    expect(recordActivity(day('2026-11-20', 3, 9), 'BOSS_FIGHT', '2026-11-23').streak).toEqual({ current: 1, best: 9, last: '2026-11-23' });
  });

  it('ignores a device clock set back before the last active day', () => {
    const s = day('2026-11-23', 3);
    expect(recordActivity(s, 'LESSON', '2026-11-20')).toBe(s);
  });
});

describe('recordSignAttempt (mastery and next review)', () => {
  const at = (m: number) => frozen({ ...emptyProgress(), signs: { 'alphabet-a': { m, seen: '2026-11-20', due: '2026-11-22' } } });
  const sign = (s: ProgressState) => s.signs['alphabet-a'];

  it('uses the 0/1/2/4/7/14 day table', () => {
    expect(REVIEW_INTERVAL_DAYS).toEqual([0, 1, 2, 4, 7, 14]);
  });

  it('raises mastery by 1 on a right camera or card answer and sets the next review', () => {
    expect(sign(recordSignAttempt(at(2), { signId: 'alphabet-a', evidence: 'CAMERA', correct: true }, '2026-11-23'))).toEqual({ m: 3, seen: '2026-11-23', due: '2026-11-27' });
    expect(sign(recordSignAttempt(at(5), { signId: 'alphabet-a', evidence: 'CARD', correct: true }, '2026-11-23'))).toEqual({ m: 5, seen: '2026-11-23', due: '2026-12-07' });
  });

  it('lowers mastery by 1 on a wrong answer, never below 0', () => {
    expect(sign(recordSignAttempt(at(2), { signId: 'alphabet-a', evidence: 'CARD', correct: false }, '2026-11-23'))).toEqual({ m: 1, seen: '2026-11-23', due: '2026-11-24' });
    expect(sign(recordSignAttempt(at(0), { signId: 'alphabet-a', evidence: 'CAMERA', correct: false }, '2026-11-23'))).toEqual({ m: 0, seen: '2026-11-23', due: '2026-11-23' });
  });

  it('lets a self-check raise mastery only up to 2 and never lower it', () => {
    expect(sign(recordSignAttempt(at(1), { signId: 'alphabet-a', evidence: 'SELF_CHECK', correct: true }, '2026-11-23')).m).toBe(2);
    expect(sign(recordSignAttempt(at(2), { signId: 'alphabet-a', evidence: 'SELF_CHECK', correct: true }, '2026-11-23')).m).toBe(2);
    expect(sign(recordSignAttempt(at(4), { signId: 'alphabet-a', evidence: 'SELF_CHECK', correct: false }, '2026-11-23'))).toEqual({ m: 4, seen: '2026-11-23', due: '2026-11-30' });
  });

  it('starts an unseen sign at 0', () => {
    expect(recordSignAttempt(emptyProgress(), { signId: 'greeting-hello', evidence: 'CARD', correct: true }, '2026-11-23').signs['greeting-hello']).toEqual({
      m: 1,
      seen: '2026-11-23',
      due: '2026-11-24',
    });
  });
});

describe('lessons, clears and Speedrun bests', () => {
  it('records each lesson and clear once, and keeps the best Speedrun per mode', () => {
    let s = frozen(emptyProgress());
    s = recordLessonDone(recordLessonDone(recordLessonDone(s, 'alphabet-a-m', 2), 'alphabet-a-m', 1), 'alphabet-a-m', 2);
    expect(s.lessons).toEqual({ 'alphabet-a-m': [1, 2] });
    s = recordModuleCleared(recordModuleCleared(s, 'alphabet-a-m'), 'alphabet-a-m');
    expect(s.cleared).toEqual(['alphabet-a-m']);
    s = recordSpeedrun(recordSpeedrun(recordSpeedrun(s, 12, false), 8, false), 30, true);
    expect(s.speedrunBest).toEqual({ timed: 12, relaxed: 30 });
  });
});

describe('parseProgress', () => {
  const valid = {
    v: 1,
    lessons: { 'alphabet-a-m': [1, 2] },
    cleared: ['alphabet-a-m'],
    signs: { 'alphabet-a': { m: 3, seen: '2026-11-22', due: '2026-11-26' } },
    streak: { current: 2, best: 5, last: '2026-11-22' },
    speedrunBest: { timed: 14, relaxed: 20 },
    barya: 35,
    items: { BROWNOUT_PASS: 1, KAPE: 0, PANDESAL: 2, PAMATO: 0 },
    daily: { day: '2026-11-22', barya: 12, reviewed: true },
  };

  it('round-trips a valid record', () => {
    expect(parseProgress(JSON.parse(JSON.stringify(valid)))).toEqual(valid);
  });

  it.each([null, undefined, 'garbage', 42, [], { v: 2 }, { ...valid, v: '1' }, { ...valid, streak: 'x' }])('starts fresh for %j', (raw) => {
    expect(parseProgress(raw)).toEqual(emptyProgress());
  });

  it('drops unknown fields and invalid entries instead of keeping them', () => {
    const parsed = parseProgress({
      ...valid,
      name: 'Juan',
      lessons: { 'alphabet-a-m': [1, 'two', -3, 1.5], 'Bad Slug!': [1] },
      cleared: ['alphabet-a-m', 7, 'x'.repeat(200)],
      signs: { 'alphabet-a': { m: 9, seen: '2026-11-22', due: '2026-11-26' }, 'alphabet-b': { m: 2, seen: 'yesterday', due: '2026-11-26', note: 'hi' } },
      streak: { current: -1, best: 5, last: '2026-13-45' },
      speedrunBest: { timed: 'lots' },
    });
    expect(parsed).toEqual({
      ...emptyProgress(),
      barya: valid.barya,
      items: valid.items,
      daily: valid.daily,
      lessons: { 'alphabet-a-m': [1] },
      cleared: ['alphabet-a-m'],
      streak: { current: 0, best: 5, last: null },
    });
    expect(parsed).not.toHaveProperty('name');
  });

  it('caps huge records', () => {
    const signs = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`sign-${i}`, { m: 1, seen: '2026-11-22', due: '2026-11-23' }]));
    const parsed = parseProgress({ ...valid, signs, lessons: { 'alphabet-a-m': Array.from({ length: 5000 }, (_, i) => i + 1) } });
    expect(Object.keys(parsed.signs).length).toBeLessThanOrEqual(500);
    expect(parsed.lessons['alphabet-a-m'].length).toBeLessThanOrEqual(100);
  });
});
