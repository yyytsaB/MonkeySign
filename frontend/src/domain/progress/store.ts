import type { LocalDate, ProgressState, StoreItemId } from './progress';
import { addBarya, dailyOf, NEW_DAY_BARYA } from './progress';

export { DAILY_BARYA_CAP } from './progress';

/**
 * Barya earned (spec Section 2; tuned Nov 23 by the user's play-test: replays pay less, one paid review a day,
 * and at most DAILY_BARYA_CAP a day). Play coins only, never real money.
 */
export const BARYA = {
  LESSON: 10,
  LESSON_REPLAY: 2,
  /** A lesson's later stages (spec 010): the first time, then any replay. */
  PRACTICE: 5,
  MASTER: 10,
  STAGE_REPLAY: 2,
  QUIZ_RIGHT_ANSWER: 1,
  REVIEW: 5,
  BOSS_WIN: 30,
  BOSS_REWIN: 10,
  NEW_DAY: NEW_DAY_BARYA,
  /** Alphabet Finale, once, on top of the letter pay (user decision, Nov 25, 2026). */
  FINALE_FIRST_CLEAR: 20,
} as const;

/** 1 Barya per letter; Relaxed timing (twice the time) earns half, rounded down (decision 8). */
export const speedrunBarya = (letters: number, relaxed: boolean): number => (relaxed ? Math.floor(letters / 2) : letters);

/** Alphabet Finale: 1 per letter with no cue cards, half (rounded down) with them, plus the first-clear bonus once. */
export const finaleBarya = (letters: number, cueCards: boolean, firstClear: boolean): number =>
  (cueCards ? Math.floor(letters / 2) : letters) + (firstClear ? BARYA.FINALE_FIRST_CLEAR : 0);

export interface StoreItem {
  id: StoreItemId;
  name: string;
  /** What it does, once, in plain words. */
  effect: string;
  shelf: 1 | 2 | 3;
  price: number;
}

/** Sari-Sari Store items. Every item is used up once; nothing is random and nothing costs real money. */
export const STORE_ITEMS: readonly StoreItem[] = [
  { id: 'BROWNOUT_PASS', name: 'Brownout Pass', effect: 'Keeps your streak if you miss a day (used by itself).', shelf: 1, price: 50 },
  { id: 'KAPE', name: '3-in-1 Kape', effect: '+5 seconds on every prompt of one Boss Fight.', shelf: 2, price: 40 },
  { id: 'PANDESAL', name: 'Pandesal', effect: 'One extra life in one Boss Fight.', shelf: 2, price: 40 },
  { id: 'PAMATO', name: 'Pamato', effect: 'Double damage in one Boss Fight.', shelf: 3, price: 60 },
];

/** Shelf 1 opens with one module cleared, shelf 2 with two, shelf 3 only once every module is cleared. */
export function shelvesOpen(modulesCleared: number, moduleCount: number): number {
  if (moduleCount > 0 && modulesCleared >= moduleCount) return 3;
  return Math.min(2, Math.max(0, modulesCleared));
}

/** Adds Barya, within today's cap. */
export const earnBarya = (state: ProgressState, amount: number, today: LocalDate): ProgressState => addBarya(state, amount, today);

/** The Daily Review pays once a day (repeating it the same day earns nothing). */
export function recordReviewReward(state: ProgressState, today: LocalDate): ProgressState {
  const daily = dailyOf(state, today);
  if (daily.reviewed) return state;
  return addBarya({ ...state, daily: { ...daily, reviewed: true } }, BARYA.REVIEW, today);
}

/** Throws SHELF_LOCKED or NOT_ENOUGH_BARYA. */
export function buyItem(state: ProgressState, id: StoreItemId, open: number): ProgressState {
  const item = STORE_ITEMS.find((i) => i.id === id);
  if (!item || item.shelf > open) throw new Error('SHELF_LOCKED');
  if (state.barya < item.price) throw new Error('NOT_ENOUGH_BARYA');
  return { ...state, barya: state.barya - item.price, items: { ...state.items, [id]: state.items[id] + 1 } };
}

/** Throws NOT_OWNED. */
export function useItem(state: ProgressState, id: StoreItemId): ProgressState {
  if (state.items[id] < 1) throw new Error('NOT_OWNED');
  return { ...state, items: { ...state.items, [id]: state.items[id] - 1 } };
}
