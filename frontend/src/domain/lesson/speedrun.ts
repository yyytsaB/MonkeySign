/**
 * The 60-second fingerspelling Speedrun: words from a bank are spelled letter by letter against an injected clock
 * (no real time is read here). The clock pauses while the learner's camera is not ready.
 */
export interface SpeedrunState {
  words: readonly string[];
  wordIndex: number;
  /** Letters of the current word already signed. */
  letterIndex: number;
  lettersSigned: number;
  wordsDone: number;
  mistakes: number;
  durationMs: number;
  /** Run time counted so far (paused time excluded). */
  elapsedMs: number;
  /** The last time the clock was read (ms, injected). */
  lastMs: number;
  paused: boolean;
  finished: boolean;
}

export type SpeedrunInput = { letter: string } | { tick: true } | { paused: boolean };

/** Capital letters only, never the same letter twice in a row: the hold check cannot split "NN" into two letters. */
export const isSpeedrunWord = (word: string): boolean => /^[A-Z]+$/.test(word) && ![...word].some((l, i) => l === word[i - 1]);

const invalid = () => new RangeError('INVALID_SPEEDRUN');

export function startSpeedrun(words: readonly string[], nowMs: number, durationMs = 60_000): SpeedrunState {
  const valid = words.length > 0 && words.every(isSpeedrunWord) && Number.isFinite(nowMs) && Number.isFinite(durationMs) && durationMs > 0;
  if (!valid) throw invalid();
  return {
    words,
    wordIndex: 0,
    letterIndex: 0,
    lettersSigned: 0,
    wordsDone: 0,
    mistakes: 0,
    durationMs,
    elapsedMs: 0,
    lastMs: nowMs,
    paused: false,
    finished: false,
  };
}

/** Counts the time since the clock was last read (never backwards, never while paused); time-up finishes the run. */
function readClock(s: SpeedrunState, nowMs: number): SpeedrunState {
  const passed = s.paused ? 0 : Math.max(0, nowMs - s.lastMs);
  const elapsedMs = Math.min(s.durationMs, s.elapsedMs + passed);
  return { ...s, elapsedMs, lastMs: Math.max(s.lastMs, nowMs), finished: elapsedMs >= s.durationMs };
}

export function advanceSpeedrun(state: SpeedrunState, input: SpeedrunInput, nowMs: number): SpeedrunState {
  if (state.finished) return state;
  const s = readClock(state, nowMs);
  if (s.finished) return s;
  if ('paused' in input) return { ...s, paused: input.paused };
  if (!('letter' in input)) return s;

  const word = s.words[s.wordIndex];
  if (input.letter !== word[s.letterIndex]) return { ...s, mistakes: s.mistakes + 1 };
  const letterIndex = s.letterIndex + 1;
  const lettersSigned = s.lettersSigned + 1;
  if (letterIndex < word.length) return { ...s, letterIndex, lettersSigned };
  return { ...s, lettersSigned, letterIndex: 0, wordsDone: s.wordsDone + 1, wordIndex: (s.wordIndex + 1) % s.words.length };
}

export const currentWord = (s: SpeedrunState) => {
  const word = s.words[s.wordIndex];
  return { word, nextLetter: word[s.letterIndex], signed: word.slice(0, s.letterIndex) };
};

export const remainingMs = (s: SpeedrunState): number => s.durationMs - s.elapsedMs;

/** Draft rank ladder (spec Appendix C), by letters signed in the run; to tune after play-testing. */
const RANKS: readonly [number, string][] = [
  [40, 'May Bitaw'],
  [30, 'Petmalu'],
  [20, 'Kaya Na'],
  [10, 'Medyo Marunong'],
  [0, 'Baguhan'],
];
export const speedrunRank = (lettersSigned: number): string => RANKS.find(([min]) => lettersSigned >= min)?.[1] ?? 'Baguhan';
