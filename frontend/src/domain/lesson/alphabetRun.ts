/**
 * The Alphabet Finale: sign every letter in order with the camera, untimed, skipping any letter that will not match.
 * Times are injected (no real clock is read here); the run time counts from the start to the last letter.
 */
export interface AlphabetRunState {
  letters: readonly string[];
  index: number;
  signed: readonly string[];
  skipped: readonly string[];
  /** Reference photo and target hand shown; off = "No cue cards". */
  cueCards: boolean;
  startMs: number;
  endMs?: number;
  finished: boolean;
}

export type AlphabetRunInput = { matched: string } | { skip: true };

export interface AlphabetRunResult {
  total: number;
  signed: number;
  skipped: readonly string[];
  timeMs: number;
  cueCards: boolean;
  /** Counts as clearing the finale (user decision, Nov 25, 2026: at most FINALE_MAX_SKIPS skips). */
  cleared: boolean;
  /** Only a no-cue-card run with no skips can set the best time. */
  bestTimeCounts: boolean;
}

export const FINALE_MAX_SKIPS = 3;

const invalid = () => new RangeError('INVALID_ALPHABET_RUN');

export function startAlphabetRun(letters: readonly string[], nowMs: number, { cueCards }: { cueCards: boolean }): AlphabetRunState {
  const valid = letters.length > 0 && letters.every(Boolean) && new Set(letters).size === letters.length && Number.isFinite(nowMs);
  if (!valid) throw invalid();
  return { letters, index: 0, signed: [], skipped: [], cueCards, startMs: nowMs, finished: false };
}

export const currentLetter = (s: AlphabetRunState): string | undefined => (s.finished ? undefined : s.letters[s.index]);

export function advanceAlphabetRun(state: AlphabetRunState, input: AlphabetRunInput, nowMs: number): AlphabetRunState {
  const letter = currentLetter(state);
  // A match for another letter is a late one from the letter before: it never counts twice.
  if (letter === undefined || ('matched' in input && input.matched !== letter)) return state;
  const s =
    'matched' in input ? { ...state, signed: [...state.signed, letter] } : { ...state, skipped: [...state.skipped, letter] };
  const index = s.index + 1;
  if (index < s.letters.length) return { ...s, index };
  return { ...s, index, finished: true, endMs: Math.max(s.startMs, nowMs) };
}

export function alphabetRunResult(s: AlphabetRunState): AlphabetRunResult | undefined {
  if (!s.finished || s.endMs === undefined) return undefined;
  return {
    total: s.letters.length,
    signed: s.signed.length,
    skipped: s.skipped,
    timeMs: s.endMs - s.startMs,
    cueCards: s.cueCards,
    cleared: s.skipped.length <= FINALE_MAX_SKIPS,
    bestTimeCounts: !s.cueCards && s.skipped.length === 0,
  };
}
