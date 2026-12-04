/**
 * Saved progress on this device: lesson unlocks, module clears, per-sign mastery with its next review day, the daily
 * streak, Speedrun bests, the Alphabet Finale and the optional signed nickname (the one personal field, spec 008). Pure rules; "today" is always passed in as the device's local date.
 */

import { isNickname } from './nickname';

/** A device-local calendar date, 'YYYY-MM-DD'. */
export type LocalDate = string;

/** The Sari-Sari Store's single-use items (M4b). */
export type StoreItemId = 'BROWNOUT_PASS' | 'KAPE' | 'PANDESAL' | 'PAMATO';
export const STORE_ITEM_IDS: readonly StoreItemId[] = ['BROWNOUT_PASS', 'KAPE', 'PANDESAL', 'PAMATO'];
/** Barya for the first finished activity of a new streak day. */
export const NEW_DAY_BARYA = 5;
/** At most this many Barya are earned per local day, from every source (user, Nov 23: earning was too easy). */
export const DAILY_BARYA_CAP = 50;

export type ActivityKind = 'LESSON' | 'QUIZ' | 'REVIEW' | 'SPEEDRUN' | 'BOSS_FIGHT' | 'ALPHABET_FINALE';
export type Evidence = 'CAMERA' | 'CARD' | 'SELF_CHECK';

export interface SignProgress {
  /** Mastery 0–5. */
  m: number;
  seen: LocalDate;
  due: LocalDate;
}

export interface AchievementStats {
  /** Total Sari-Sari Store powerups consumed (Boss Fight boosters + Brownout Passes). */
  powerupsUsed: number;
  /** Boss Fights cleared with zero mistakes (0 misses). */
  bossFlawlessWins: number;
  /** Current consecutive Boss Fight losses (resets to 0 on win). */
  bossLossStreak: number;
  /** Longest consecutive Boss Fight loss streak ever reached on this device. */
  maxBossLossStreak: number;
}

export interface ProgressState {
  v: 1;
  /** Completed lesson numbers per module slug (stage 1, Learn). */
  lessons: Record<string, number[]>;
  /** Lessons taken further (spec 010): 2 = Practice done, 3 = Master done, per module slug and lesson number. */
  stages: Record<string, Record<number, 2 | 3>>;
  /** Modules whose Boss Fight was won. */
  cleared: string[];
  signs: Record<string, SignProgress>;
  streak: { current: number; best: number; last: LocalDate | null };
  speedrunBest: { timed: number; relaxed: number };
  /** Play coins (no real money). */
  barya: number;
  /** Lifetime experience points (uncapped, never spent — drives Banana Growth badges). */
  xp: number;
  /** Counters for special badges and achievements. */
  achievements: AchievementStats;
  /** Owned single-use items. */
  items: Record<StoreItemId, number>;
  /** Barya earned on `day` (for the daily cap) and whether that day's Daily Review was already paid. */
  daily: { day: LocalDate | null; barya: number; reviewed: boolean };
  /** Alphabet Finale cleared once (its bonus is paid once), and the fastest no-cue-card, no-skip run in ms (0 = none). */
  alphabetRun: { done: boolean; bestMs: number };
  /** The optional fingerspelled nickname, as signed ("ANNA"); null when none (see nickname.ts). */
  nickname: string | null;
}

/** Days until the next review, by mastery level 0–5. */
export const REVIEW_INTERVAL_DAYS: readonly number[] = [0, 1, 2, 4, 7, 14];
export const MAX_MASTERY = 5;
/** Without a checked answer (a self-check), mastery can rise only this far. */
export const SELF_CHECK_MAX_MASTERY = 2;

const MAX_SIGNS = 500;
const MAX_MODULES = 50;
const MAX_LESSONS = 100;

export const emptyProgress = (): ProgressState => ({
  v: 1,
  lessons: {},
  stages: {},
  cleared: [],
  signs: {},
  streak: { current: 0, best: 0, last: null },
  speedrunBest: { timed: 0, relaxed: 0 },
  barya: 0,
  xp: 0,
  achievements: { powerupsUsed: 0, bossFlawlessWins: 0, bossLossStreak: 0, maxBossLossStreak: 0 },
  items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
  daily: { day: null, barya: 0, reviewed: false },
  alphabetRun: { done: false, bestMs: 0 },
  nickname: null,
});

/** Adds lifetime XP (whole, positive amounts only; never spent and never capped). */
export function addXp(state: ProgressState, amount: number): ProgressState {
  if (!Number.isInteger(amount) || amount <= 0) return state;
  return { ...state, xp: Math.min(1_000_000, state.xp + amount) };
}

/** Increments the total Sari-Sari Store powerups used (boosters & Brownout Passes). */
export function recordPowerupUsed(state: ProgressState, count = 1): ProgressState {
  if (!Number.isInteger(count) || count <= 0) return state;
  return {
    ...state,
    achievements: {
      ...state.achievements,
      powerupsUsed: Math.min(1_000_000, state.achievements.powerupsUsed + count),
    },
  };
}

/** Updates boss-fight achievement counters (flawless wins & consecutive loss streak). */
export function recordBossOutcome(state: ProgressState, outcome: { cleared: boolean; misses: number }): ProgressState {
  const prev = state.achievements;
  if (outcome.cleared) {
    return {
      ...state,
      achievements: {
        ...prev,
        bossLossStreak: 0,
        bossFlawlessWins: prev.bossFlawlessWins + (outcome.misses === 0 ? 1 : 0),
      },
    };
  }
  const nextLossStreak = prev.bossLossStreak + 1;
  return {
    ...state,
    achievements: {
      ...prev,
      bossLossStreak: nextLossStreak,
      maxBossLossStreak: Math.max(prev.maxBossLossStreak, nextLossStreak),
    },
  };
}

/** Today's earning record (a new day starts from 0). */
export const dailyOf = (state: ProgressState, today: LocalDate): ProgressState['daily'] =>
  state.daily.day === today ? state.daily : { day: today, barya: 0, reviewed: false };

/** Adds Barya up to what is left of today's cap; whole, positive amounts only. */
export function addBarya(state: ProgressState, amount: number, today: LocalDate): ProgressState {
  const daily = dailyOf(state, today);
  const granted = Number.isInteger(amount) ? Math.min(amount, DAILY_BARYA_CAP - daily.barya) : 0;
  if (granted <= 0) return state;
  return { ...state, barya: state.barya + granted, daily: { ...daily, barya: daily.barya + granted } };
}

const DAY_MS = 86_400_000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const toUtc = (d: LocalDate) => {
  const [, y, m, day] = DATE.exec(d) ?? [];
  return Date.UTC(Number(y), Number(m) - 1, Number(day));
};

export const isLocalDate = (d: unknown): d is LocalDate => {
  if (typeof d !== 'string' || !DATE.test(d)) return false;
  return new Date(toUtc(d)).toISOString().slice(0, 10) === d; // rejects 2026-13-45, 2026-02-30
};
/** Calendar days from a to b (negative when b is earlier). */
export const daysBetween = (a: LocalDate, b: LocalDate): number => Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
export const addDays = (d: LocalDate, days: number): LocalDate => new Date(toUtc(d) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * A finished lesson, quiz, review or game: keeps or grows the streak. Missed days are covered by Brownout Passes,
 * one per day, when enough are owned; otherwise the streak restarts at 1. The first activity of a day earns Barya.
 */
export function recordActivity(state: ProgressState, _kind: ActivityKind, today: LocalDate): ProgressState {
  const { last, current, best } = state.streak;
  const gap = last === null ? Infinity : daysBetween(last, today);
  if (gap <= 0) return state; // same day, or the device clock went back
  const missed = gap - 1;
  const covered = missed > 0 && missed <= state.items.BROWNOUT_PASS;
  const next = gap === 1 || covered ? current + 1 : 1;
  const kept: ProgressState = {
    ...state,
    streak: { current: next, best: Math.max(best, next), last: today },
    items: covered ? { ...state.items, BROWNOUT_PASS: state.items.BROWNOUT_PASS - missed } : state.items,
    achievements: covered
      ? { ...state.achievements, powerupsUsed: Math.min(1_000_000, state.achievements.powerupsUsed + missed) }
      : state.achievements,
  };
  return addBarya(kept, NEW_DAY_BARYA, today);
}

/**
 * Settles days already missed before the store changes the passes: passes owned now cover them (the streak then
 * continues from yesterday); otherwise the streak is lost, so passes bought afterwards cannot rescue it.
 */
export function settleStreak(state: ProgressState, today: LocalDate): ProgressState {
  const { last, current, best } = state.streak;
  if (last === null || daysBetween(last, today) <= 1) return state;
  const missed = daysBetween(last, today) - 1;
  if (current > 0 && missed <= state.items.BROWNOUT_PASS) {
    return {
      ...state,
      streak: { current, best, last: addDays(today, -1) },
      items: { ...state.items, BROWNOUT_PASS: state.items.BROWNOUT_PASS - missed },
      achievements: { ...state.achievements, powerupsUsed: Math.min(1_000_000, state.achievements.powerupsUsed + missed) },
    };
  }
  return { ...state, streak: { current: 0, best, last: null } };
}

/**
 * The streak-lost scene was shown (user decision, Dec 1): a streak whose missed days no Brownout Pass covers goes to 0,
 * so the scene shows once. The last active day stays (Mon stays bored until the next activity), and so does the best.
 */
export function endLostStreak(state: ProgressState, today: LocalDate): ProgressState {
  const { last, current } = state.streak;
  if (last === null || current === 0) return state;
  const missed = daysBetween(last, today) - 1;
  if (missed <= 0 || missed <= state.items.BROWNOUT_PASS) return state;
  return { ...state, streak: { ...state.streak, current: 0 } };
}

/** A scored answer about a sign: right +1, wrong −1; a self-check counts as practice up to mastery 2. */
export function recordSignAttempt(
  state: ProgressState,
  attempt: { signId: string; evidence: Evidence; correct: boolean },
  today: LocalDate,
): ProgressState {
  const before = state.signs[attempt.signId]?.m ?? 0;
  const m =
    attempt.evidence === 'SELF_CHECK'
      ? Math.max(before, Math.min(before + 1, SELF_CHECK_MAX_MASTERY))
      : Math.min(MAX_MASTERY, Math.max(0, before + (attempt.correct ? 1 : -1)));
  return { ...state, signs: { ...state.signs, [attempt.signId]: { m, seen: today, due: addDays(today, REVIEW_INTERVAL_DAYS[m]) } } };
}

export function recordLessonDone(state: ProgressState, moduleSlug: string, lessonNumber: number): ProgressState {
  const done = state.lessons[moduleSlug] ?? [];
  if (done.includes(lessonNumber)) return state;
  return { ...state, lessons: { ...state.lessons, [moduleSlug]: [...done, lessonNumber].sort((a, b) => a - b) } };
}

/** A lesson's stage (spec 010): 0 new, 1 learned (Learn done), 2 practised, 3 mastered. */
export type LessonStage = 0 | 1 | 2 | 3;

export const lessonStage = (state: ProgressState, moduleSlug: string, lessonNumber: number): LessonStage =>
  state.stages[moduleSlug]?.[lessonNumber] ?? ((state.lessons[moduleSlug] ?? []).includes(lessonNumber) ? 1 : 0);

/** Practice (2) or Master (3) done: a learned lesson moves on, never back (a replay keeps the higher stage). */
export function recordStageDone(state: ProgressState, moduleSlug: string, lessonNumber: number, stage: 2 | 3): ProgressState {
  const now = lessonStage(state, moduleSlug, lessonNumber);
  if (now === 0 || now >= stage) return state;
  return { ...state, stages: { ...state.stages, [moduleSlug]: { ...state.stages[moduleSlug], [lessonNumber]: stage } } };
}

export function recordModuleCleared(state: ProgressState, moduleSlug: string): ProgressState {
  return state.cleared.includes(moduleSlug) ? state : { ...state, cleared: [...state.cleared, moduleSlug] };
}

export function recordSpeedrun(state: ProgressState, lettersSigned: number, relaxed: boolean): ProgressState {
  const key = relaxed ? 'relaxed' : 'timed';
  return lettersSigned > state.speedrunBest[key] ? { ...state, speedrunBest: { ...state.speedrunBest, [key]: lettersSigned } } : state;
}

/** A finished Alphabet Finale: a cleared run marks it done for good; a run that counts may set a faster best time. */
export function recordAlphabetFinale(
  state: ProgressState,
  run: { cleared: boolean; timeMs: number; bestTimeCounts: boolean },
): ProgressState {
  const { done, bestMs } = state.alphabetRun;
  const faster = run.bestTimeCounts && run.timeMs > 0 && (bestMs === 0 || run.timeMs < bestMs);
  if ((done || !run.cleared) && !faster) return state;
  return { ...state, alphabetRun: { done: done || run.cleared, bestMs: faster ? run.timeMs : bestMs } };
}

// --- Loading a stored record: only allow-listed fields and valid values survive. ---

const ID = /^[a-z0-9-]{1,64}$/;
const FORBIDDEN_KEYS = new Set(['constructor', 'prototype', '__proto__']);
const isSafeId = (id: unknown): id is string => typeof id === 'string' && ID.test(id) && !FORBIDDEN_KEYS.has(id);
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** Longest plausible run time kept (a day); anything else is dropped. */
const MAX_RUN_MS = 86_400_000;
const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 1_000_000;
const entries = (x: Record<string, unknown>, max: number) => Object.entries(x).filter(([id]) => isSafeId(id)).slice(0, max);

/** A stored record (versioned). Anything unreadable gives a fresh state; unknown fields and bad entries are dropped. */
export const parseProgress = (raw: unknown): ProgressState => readProgress(raw) ?? emptyProgress();

/** Like parseProgress, but null when `raw` is not a record at all (a backup file must not restore as empty). */
export function readProgress(raw: unknown): ProgressState | null {
  if (!isObject(raw) || raw.v !== 1) return null;
  const { lessons, cleared, signs, streak, speedrunBest } = raw;
  if (![lessons, signs, streak, speedrunBest].every(isObject) || !Array.isArray(cleared)) return null;

  const out = emptyProgress();
  for (const [slug, numbers] of entries(lessons as Record<string, unknown>, MAX_MODULES)) {
    if (!Array.isArray(numbers)) continue;
    const valid = [...new Set(numbers.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= MAX_LESSONS))].sort((a, b) => a - b);
    if (valid.length > 0) out.lessons[slug] = valid.slice(0, MAX_LESSONS);
  }
  // Optional (spec 010; records saved before stages have none): stage 2 or 3, of learned lessons only.
  const stages = isObject(raw.stages) ? raw.stages : {};
  for (const [slug, byLesson] of entries(stages as Record<string, unknown>, MAX_MODULES)) {
    if (!isObject(byLesson)) continue;
    for (const [key, stage] of entries(byLesson as Record<string, unknown>, MAX_LESSONS)) {
      const n = Number(key);
      if ((stage !== 2 && stage !== 3) || !Number.isInteger(n) || !(out.lessons[slug] ?? []).includes(n)) continue;
      (out.stages[slug] ??= {})[n] = stage;
    }
  }
  out.cleared = [...new Set(cleared.filter(isSafeId))].slice(0, MAX_MODULES);
  for (const [id, s] of entries(signs as Record<string, unknown>, MAX_SIGNS)) {
    if (isObject(s) && Number.isInteger(s.m) && (s.m as number) >= 0 && (s.m as number) <= MAX_MASTERY && isLocalDate(s.seen) && isLocalDate(s.due)) {
      out.signs[id] = { m: s.m as number, seen: s.seen, due: s.due };
    }
  }
  const st = streak as Record<string, unknown>;
  out.streak = {
    current: isCount(st.current) && isLocalDate(st.last) ? st.current : 0,
    best: isCount(st.best) ? st.best : 0,
    last: isLocalDate(st.last) ? st.last : null,
  };
  const sb = speedrunBest as Record<string, unknown>;
  out.speedrunBest = { timed: isCount(sb.timed) ? sb.timed : 0, relaxed: isCount(sb.relaxed) ? sb.relaxed : 0 };
  out.barya = isCount(raw.barya) ? raw.barya : 0;
  out.xp = isCount(raw.xp) ? raw.xp : 0;
  const ach = isObject(raw.achievements) ? raw.achievements : {};
  const lossStreak = isCount(ach.bossLossStreak) ? ach.bossLossStreak : 0;
  const maxLoss = isCount(ach.maxBossLossStreak) ? ach.maxBossLossStreak : 0;
  out.achievements = {
    powerupsUsed: isCount(ach.powerupsUsed) ? ach.powerupsUsed : 0,
    bossFlawlessWins: isCount(ach.bossFlawlessWins) ? ach.bossFlawlessWins : 0,
    bossLossStreak: lossStreak,
    maxBossLossStreak: Math.max(lossStreak, maxLoss),
  };
  const items = isObject(raw.items) ? raw.items : {};
  for (const id of STORE_ITEM_IDS) out.items[id] = isCount(items[id]) ? items[id] : 0;
  const daily = isObject(raw.daily) ? raw.daily : {};
  if (isLocalDate(daily.day) && isCount(daily.barya)) {
    out.daily = { day: daily.day, barya: Math.min(daily.barya, DAILY_BARYA_CAP), reviewed: daily.reviewed === true };
  }
  // Optional: records saved before the Alphabet Finale have no such field.
  const run = isObject(raw.alphabetRun) ? raw.alphabetRun : {};
  const bestMs = run.bestMs;
  out.alphabetRun = {
    done: run.done === true,
    bestMs: Number.isInteger(bestMs) && (bestMs as number) > 0 && (bestMs as number) <= MAX_RUN_MS ? (bestMs as number) : 0,
  };
  // Optional, and only ever 2–12 of A–Z: anything else (hand-edited storage, a damaged backup) is dropped.
  out.nickname = isNickname(raw.nickname) ? raw.nickname : null;
  return out;
}
