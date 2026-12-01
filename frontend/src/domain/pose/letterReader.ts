import { advanceHoldState, INITIAL_HOLD_STATE, type HoldConfig, type HoldMachineState } from './poseHoldMachine';
import { scorePoseSimilarity, type NormalizedPose, type PoseScoreResult } from './poseMath';

/**
 * Reading whichever letter the learner signs (the nickname, user decision Dec 1, 2026): every letter's target is
 * scored, a letter held for the whole hold is read, and letters too close to call are read together so the learner
 * can say which one they meant. Pure: the caller supplies the scored samples and their times.
 */

/** A letter the reader can name: its id and its normalized target pose. */
export interface LetterTarget {
  id: string;
  pose: NormalizedPose;
}

/**
 * Passing letters within this of the best score are too close to call. Calibrated on the shipped alphabet targets
 * (Dec 1, 2026): M/N score 0.965 against each other and R/U/V 0.97 (asked about), A/S 0.933 (A alone).
 */
export const TOO_CLOSE = 0.04;
/** At most this many letters are offered when a read is too close to call. */
export const MAX_CHOICES = 4;
/** The hand out of view (or showing no letter) this long lets the letter just read count again: a double letter. */
export const RELEASE_MS = 300;

export interface LetterMatch {
  /** The best-scoring letter's result, passing or not: it drives the hold. */
  best: PoseScoreResult;
  /** The passing letters too close to call, best first (one to MAX_CHOICES); empty when the best does not pass. */
  close: readonly string[];
}

/** Scores a live hand against every letter. Null without letters. */
export function matchLetters(live: NormalizedPose, letters: readonly LetterTarget[]): LetterMatch | null {
  const ranked = letters.map((t) => ({ id: t.id, result: scorePoseSimilarity(live, t.pose) })).sort((a, b) => b.result.score - a.result.score);
  if (ranked.length === 0) return null;
  const best = ranked[0].result;
  const close = best.passes ? ranked.filter((r) => r.result.passes && best.score - r.result.score <= TOO_CLOSE).slice(0, MAX_CHOICES) : [];
  return { best, close: close.map((r) => r.id) };
}

export interface LetterReaderState {
  hold: HoldMachineState;
  /** The letters the hold is on (the latest passing sample's), best first. */
  leading: readonly string[];
  /** A finished read, kept until continueLetterReader: one letter, or two to four too close to call. */
  read: readonly string[] | null;
  /** The last read's letters: held again, they count only after the hand drops for RELEASE_MS. */
  blocked: readonly string[];
  /** When the current drop (no passing letter) began, or null. */
  droppedAtMs: number | null;
}

export const INITIAL_LETTER_READER: LetterReaderState = Object.freeze({
  hold: INITIAL_HOLD_STATE,
  leading: [],
  read: null,
  blocked: [],
  droppedAtMs: null,
});

const overlaps = (a: readonly string[], b: readonly string[]) => a.some((id) => b.includes(id));

/**
 * One camera sample: `match` is null when no hand could be scored. `deltaMs` is the continuous time since the last
 * scored sample (0 after a gap); `timestampMs` times the drop that releases a letter just read.
 */
export function advanceLetterReader(
  state: LetterReaderState,
  match: LetterMatch | null,
  deltaMs: number,
  timestampMs: number,
  config: HoldConfig,
): LetterReaderState {
  const showing = match !== null && match.close.length > 0;
  let { blocked, droppedAtMs } = state;
  if (showing) droppedAtMs = null;
  else if (Number.isFinite(timestampMs)) {
    droppedAtMs ??= timestampMs;
    if (timestampMs - droppedAtMs >= RELEASE_MS) blocked = [];
  }
  if (state.read) return { ...state, blocked, droppedAtMs };

  // The letter just read, still held: no new hold until the hand drops or another letter leads.
  if (showing && blocked.includes(match.close[0])) return { ...state, hold: INITIAL_HOLD_STATE, leading: [], blocked, droppedAtMs };
  if (!showing) {
    const hold = advanceHoldState(state.hold, match?.best ?? null, deltaMs, config);
    return { ...state, hold, leading: hold.matchingMs > 0 ? state.leading : [], blocked, droppedAtMs };
  }
  // Another letter took over: its hold starts from nothing.
  const from = state.leading.length > 0 && !overlaps(state.leading, match.close) ? INITIAL_HOLD_STATE : state.hold;
  const hold = advanceHoldState(from, match.best, deltaMs, config);
  const read = hold.phase === 'COMPLETED' ? match.close : null;
  return { hold, leading: match.close, read, blocked: read ?? blocked, droppedAtMs };
}

/** The read was used (added, chosen or dismissed): the next letter can be read. */
export const continueLetterReader = (state: LetterReaderState): LetterReaderState => ({
  ...state,
  hold: INITIAL_HOLD_STATE,
  leading: [],
  read: null,
});
