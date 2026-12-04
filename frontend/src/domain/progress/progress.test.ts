import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  emptyProgress,
  endLostStreak,
  lessonStage,
  recordStageDone,
  parseProgress,
  recordActivity,
  recordAlphabetFinale,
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

describe('lesson stages (Learn, Practice, Master)', () => {
  const learned = frozen({ ...emptyProgress(), lessons: { m: [1] } });

  it('a learned lesson is at stage 1; Practice (2) and Master (3) move it on and never back', () => {
    expect(lessonStage(emptyProgress(), 'm', 1)).toBe(0);
    expect(lessonStage(learned, 'm', 1)).toBe(1);
    const practised = recordStageDone(learned, 'm', 1, 2);
    expect(lessonStage(practised, 'm', 1)).toBe(2);
    const mastered = recordStageDone(practised, 'm', 1, 3);
    expect(lessonStage(mastered, 'm', 1)).toBe(3);
    expect(recordStageDone(mastered, 'm', 1, 2)).toBe(mastered); // a replay never lowers it
    expect(mastered.stages).toEqual({ m: { 1: 3 } });
  });

  it('a stage needs the lesson learned first', () => {
    expect(recordStageDone(frozen(emptyProgress()), 'm', 1, 2)).toEqual(emptyProgress());
  });
});

describe('endLostStreak (the streak-lost scene was shown)', () => {
  const at = (current: number, last: string | null, passes = 0): ProgressState =>
    frozen({ ...emptyProgress(), streak: { current, best: 7, last }, items: { ...emptyProgress().items, BROWNOUT_PASS: passes } });

  it('ends a streak whose missed days no pass covers: the count goes, the last day (Mon stays bored) and the best stay', () => {
    expect(endLostStreak(at(5, '2026-11-20'), '2026-11-23').streak).toEqual({ current: 0, best: 7, last: '2026-11-20' });
  });

  it('leaves a living streak, one passes can still cover, and an already ended one as they are', () => {
    expect(endLostStreak(at(5, '2026-11-22'), '2026-11-23').streak.current).toBe(5); // active yesterday
    expect(endLostStreak(at(5, '2026-11-21', 1), '2026-11-23').streak.current).toBe(5); // a pass covers 22 Nov
    const ended = at(0, '2026-11-20');
    expect(endLostStreak(ended, '2026-11-23')).toBe(ended);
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

describe('recordAlphabetFinale', () => {
  const run = (cleared: boolean, timeMs: number, bestTimeCounts: boolean) => ({ cleared, timeMs, bestTimeCounts });

  it('starts not done, with no best time', () => {
    expect(emptyProgress().alphabetRun).toEqual({ done: false, bestMs: 0 });
  });

  it('marks the finale done on a cleared run and never undoes it', () => {
    const s = recordAlphabetFinale(frozen(emptyProgress()), run(false, 90_000, false));
    expect(s.alphabetRun.done).toBe(false);
    const done = recordAlphabetFinale(s, run(true, 90_000, false));
    expect(done.alphabetRun).toEqual({ done: true, bestMs: 0 });
    expect(recordAlphabetFinale(frozen(done), run(false, 50_000, false)).alphabetRun.done).toBe(true);
  });

  it('keeps the fastest time of runs that count for the best time', () => {
    let s = recordAlphabetFinale(frozen(emptyProgress()), run(true, 80_000, true));
    expect(s.alphabetRun.bestMs).toBe(80_000);
    s = recordAlphabetFinale(s, run(true, 95_000, true));
    expect(s.alphabetRun.bestMs).toBe(80_000);
    s = recordAlphabetFinale(s, run(true, 40_000, false)); // cue cards or skips: not a best time
    expect(s.alphabetRun.bestMs).toBe(80_000);
    s = recordAlphabetFinale(s, run(true, 70_000, true));
    expect(s.alphabetRun.bestMs).toBe(70_000);
  });
});

describe('parseProgress: lesson stages', () => {
  it('keeps stage 2 or 3 of learned lessons only; a record saved before stages has none', () => {
    const raw = { ...emptyProgress(), lessons: { m: [1, 2] }, stages: { m: { 1: 3, 2: 2, 3: 2, x: 2 }, n: { 1: 4 } } };
    expect(parseProgress(raw).stages).toEqual({ m: { 1: 3, 2: 2 } });
    const old: Record<string, unknown> = { ...emptyProgress() };
    delete old.stages;
    expect(parseProgress(old).stages).toEqual({});
  });
});

describe('parseProgress', () => {
  const valid = {
    v: 1,
    lessons: { 'alphabet-a-m': [1, 2] },
    stages: { 'alphabet-a-m': { 1: 3, 2: 2 } },
    cleared: ['alphabet-a-m'],
    signs: { 'alphabet-a': { m: 3, seen: '2026-11-22', due: '2026-11-26' } },
    streak: { current: 2, best: 5, last: '2026-11-22' },
    speedrunBest: { timed: 14, relaxed: 20 },
    barya: 35,
    xp: 250,
    achievements: { powerupsUsed: 3, bossFlawlessWins: 1, bossLossStreak: 0, maxBossLossStreak: 2 },
    items: { BROWNOUT_PASS: 1, KAPE: 0, PANDESAL: 2, PAMATO: 0 },
    daily: { day: '2026-11-22', barya: 12, reviewed: true },
    alphabetRun: { done: true, bestMs: 81_500 },
    nickname: 'ANNA',
  };

  it('round-trips a valid record', () => {
    expect(parseProgress(JSON.parse(JSON.stringify(valid)))).toEqual(valid);
  });

  it.each([null, undefined, 'garbage', 42, [], { v: 2 }, { ...valid, v: '1' }, { ...valid, streak: 'x' }])('starts fresh for %j', (raw) => {
    expect(parseProgress(raw)).toEqual(emptyProgress());
  });

  it('keeps a valid nickname and drops anything else (hand-edited storage, damaged backups)', () => {
    const older: Partial<typeof valid> = { ...valid };
    delete older.nickname;
    expect(parseProgress(older).nickname).toBeNull();
    expect(emptyProgress().nickname).toBeNull();
    for (const bad of ['anna', 'A', 'ABCDEFGHIJKLM', 'AN NA', 7, null, { n: 'ANNA' }]) expect(parseProgress({ ...valid, nickname: bad }).nickname).toBeNull();
  });

  it('reads a record saved before the Alphabet Finale existed', () => {
    const older: Partial<typeof valid> = { ...valid };
    delete older.alphabetRun;
    expect(parseProgress(older).alphabetRun).toEqual({ done: false, bestMs: 0 });
  });

  it.each([
    [{ done: 'yes', bestMs: 81_500 }, { done: false, bestMs: 81_500 }],
    [{ done: true, bestMs: -5 }, { done: true, bestMs: 0 }],
    [{ done: true, bestMs: 1.5 }, { done: true, bestMs: 0 }],
    [{ done: true, bestMs: 7 * 86_400_000 }, { done: true, bestMs: 0 }],
    [{ done: true, bestMs: 80_000, name: 'Juan' }, { done: true, bestMs: 80_000 }],
    ['x', { done: false, bestMs: 0 }],
  ])('keeps only valid Alphabet Finale values from %j', (alphabetRun, expected) => {
    expect(parseProgress({ ...valid, alphabetRun }).alphabetRun).toEqual(expected);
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
      xp: valid.xp,
      achievements: valid.achievements,
      items: valid.items,
      daily: valid.daily,
      alphabetRun: valid.alphabetRun,
      nickname: valid.nickname, // a valid nickname stays; the unknown `name` field does not
      lessons: { 'alphabet-a-m': [1] },
      stages: { 'alphabet-a-m': { 1: 3 } }, // lesson 2's stage goes with lesson 2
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

  it('drops prototype-shadowing keys from crafted records and backups', () => {
    const crafted = JSON.parse(
      JSON.stringify({
        ...valid,
        lessons: { constructor: [1], prototype: [1], 'alphabet-a-m': [1] },
        stages: { constructor: { 1: 2 }, prototype: { 1: 3 } },
        signs: { constructor: { m: 1, seen: '2026-11-22', due: '2026-11-23' }, prototype: { m: 1, seen: '2026-11-22', due: '2026-11-23' } },
        cleared: ['constructor', 'prototype', 'alphabet-a-m'],
      }),
    );
    const parsed = parseProgress(crafted);
    expect(Object.keys(parsed.lessons)).toEqual(['alphabet-a-m']);
    expect(Object.keys(parsed.stages)).toEqual([]);
    expect(Object.keys(parsed.signs)).toEqual([]);
    expect(parsed.cleared).toEqual(['alphabet-a-m']);
  });
});
