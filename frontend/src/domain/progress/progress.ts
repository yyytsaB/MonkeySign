/**
 * Saved progress on this device (no PII): lesson unlocks, module clears, per-sign mastery with its next review day,
 * the daily streak and Speedrun bests. Pure rules; "today" is always passed in as the device's local date.
 */

/** A device-local calendar date, 'YYYY-MM-DD'. */
export type LocalDate = string;

export type ActivityKind = 'LESSON' | 'QUIZ' | 'REVIEW' | 'SPEEDRUN' | 'BOSS_FIGHT';
export type Evidence = 'CAMERA' | 'CARD' | 'SELF_CHECK';

export interface SignProgress {
  /** Mastery 0–5. */
  m: number;
  seen: LocalDate;
  due: LocalDate;
}

export interface ProgressState {
  v: 1;
  /** Completed lesson numbers per module slug. */
  lessons: Record<string, number[]>;
  /** Modules whose Boss Fight was won. */
  cleared: string[];
  signs: Record<string, SignProgress>;
  streak: { current: number; best: number; last: LocalDate | null };
  speedrunBest: { timed: number; relaxed: number };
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
  cleared: [],
  signs: {},
  streak: { current: 0, best: 0, last: null },
  speedrunBest: { timed: 0, relaxed: 0 },
});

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

/** A finished lesson, quiz, review or game: keeps or grows the streak (a missed day restarts it at 1). */
export function recordActivity(state: ProgressState, _kind: ActivityKind, today: LocalDate): ProgressState {
  const { last, current, best } = state.streak;
  const gap = last === null ? Infinity : daysBetween(last, today);
  if (gap <= 0) return state; // same day, or the device clock went back
  const next = gap === 1 ? current + 1 : 1;
  return { ...state, streak: { current: next, best: Math.max(best, next), last: today } };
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

export function recordModuleCleared(state: ProgressState, moduleSlug: string): ProgressState {
  return state.cleared.includes(moduleSlug) ? state : { ...state, cleared: [...state.cleared, moduleSlug] };
}

export function recordSpeedrun(state: ProgressState, lettersSigned: number, relaxed: boolean): ProgressState {
  const key = relaxed ? 'relaxed' : 'timed';
  return lettersSigned > state.speedrunBest[key] ? { ...state, speedrunBest: { ...state.speedrunBest, [key]: lettersSigned } } : state;
}

// --- Loading a stored record: only allow-listed fields and valid values survive. ---

const ID = /^[a-z0-9-]{1,64}$/;
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 1_000_000;
const entries = (x: Record<string, unknown>, max: number) => Object.entries(x).filter(([id]) => ID.test(id)).slice(0, max);

/** A stored record (versioned). Anything unreadable gives a fresh state; unknown fields and bad entries are dropped. */
export function parseProgress(raw: unknown): ProgressState {
  const fresh = emptyProgress();
  if (!isObject(raw) || raw.v !== 1) return fresh;
  const { lessons, cleared, signs, streak, speedrunBest } = raw;
  if (![lessons, signs, streak, speedrunBest].every(isObject) || !Array.isArray(cleared)) return fresh;

  const out = fresh;
  for (const [slug, numbers] of entries(lessons as Record<string, unknown>, MAX_MODULES)) {
    if (!Array.isArray(numbers)) continue;
    const valid = [...new Set(numbers.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= MAX_LESSONS))].sort((a, b) => a - b);
    if (valid.length > 0) out.lessons[slug] = valid.slice(0, MAX_LESSONS);
  }
  out.cleared = [...new Set(cleared.filter((s): s is string => typeof s === 'string' && ID.test(s)))].slice(0, MAX_MODULES);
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
  return out;
}
