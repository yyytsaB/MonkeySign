import { addDays, dailyOf, daysBetween, MAX_MASTERY, type LocalDate, type ProgressState } from './progress';

export const DAILY_REVIEW_SIZE = 10;
/** After this many days without an activity the mascot line turns bored. */
export const BORED_AFTER_DAYS = 2;

export interface ProgressSummary {
  /** The streak still alive (last active today or yesterday, or missed days all coverable by Brownout Passes), else 0. */
  streak: number;
  bestStreak: number;
  activeToday: boolean;
  /** Away for 2+ days (and active at least once before). */
  bored: boolean;
  /** Signs at mastery 5, out of the catalog's signs. */
  mastered: number;
  total: number;
  /** Seen signs whose review day is today or earlier. */
  due: number;
  /** Signs answered at least once. */
  seen: number;
  barya: number;
  /** Barya earned today (towards the daily cap). */
  baryaToday: number;
  brownoutPasses: number;
  /** Monday to Sunday of this week: true on the days of the live streak. */
  week: boolean[];
  /** A streak that ended (days missed, no passes to cover them) and is not settled yet: its length, else 0. */
  lostStreak: number;
}

/**
 * The Daily Review: seen signs that are due (oldest due first), then the weakest seen signs, up to `max`.
 * Only signs in `signIds` (the catalog shown now) are asked; signs never seen in a lesson are not reviewed.
 */
export function getDailyReviewQueue(state: ProgressState, signIds: readonly string[], today: LocalDate, max = DAILY_REVIEW_SIZE): string[] {
  const seen = signIds.filter((id) => state.signs[id] !== undefined);
  const order = new Map(seen.map((id, i) => [id, i]));
  const sign = (id: string) => state.signs[id];
  const isDue = (id: string) => daysBetween(sign(id).due, today) >= 0;
  const byDue = (a: string, b: string) => daysBetween(sign(b).due, sign(a).due) || order.get(a)! - order.get(b)!;
  const byWeakest = (a: string, b: string) => sign(a).m - sign(b).m || byDue(a, b);
  const due = seen.filter(isDue).sort(byDue);
  const rest = seen.filter((id) => !isDue(id)).sort(byWeakest);
  return [...due, ...rest].slice(0, Math.max(0, max));
}

export function getProgressSummary(state: ProgressState, signIds: readonly string[], today: LocalDate): ProgressSummary {
  const { current, best, last } = state.streak;
  const away = last === null ? null : daysBetween(last, today);
  const streak = away !== null && (away <= 1 || away - 1 <= state.items.BROWNOUT_PASS) ? current : 0;
  const signs = signIds.map((id) => state.signs[id]).filter((s) => s !== undefined);
  return {
    streak,
    bestStreak: best,
    activeToday: away !== null && away <= 0,
    bored: away !== null && away >= BORED_AFTER_DAYS,
    mastered: signs.filter((s) => s.m === MAX_MASTERY).length,
    total: signIds.length,
    due: signs.filter((s) => daysBetween(s.due, today) >= 0).length,
    seen: signs.length,
    barya: state.barya,
    baryaToday: dailyOf(state, today).barya,
    brownoutPasses: state.items.BROWNOUT_PASS,
    week: streakWeek(streak, last, today),
    lostStreak: streak === 0 && last !== null ? current : 0,
  };
}

/** The streak's days (ending on its last active day) that fall in today's Monday-to-Sunday week. */
function streakWeek(streak: number, last: LocalDate | null, today: LocalDate): boolean[] {
  const monday = addDays(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    return last !== null && streak > 0 && daysBetween(day, last) >= 0 && daysBetween(day, last) < streak;
  });
}
