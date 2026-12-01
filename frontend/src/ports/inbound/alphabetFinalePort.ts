import type { FslSignItem } from '../../domain/content/catalog.types';

/** HIDDEN: no camera-scored letters in this build. LOCKED: an alphabet Boss Fight is not won yet. OPEN: playable. */
export type FinaleAvailability = 'HIDDEN' | 'LOCKED' | 'OPEN';

/** One Alphabet Finale run (prototype letter targets, not a verified FSL result). */
export interface FinaleRun {
  /** The letter to sign now; null once finished. */
  letter: FslSignItem | null;
  /** 1-based position of `letter` (total + 1 once finished). */
  position: number;
  total: number;
  /** Every letter of the run, in order (the A–Z strip on screen). */
  letters: readonly FslSignItem[];
  /** Letters signed and skipped so far, in order. */
  signed: readonly FslSignItem[];
  skipped: readonly FslSignItem[];
  /** Reference photo and target hand shown; false = "No cue cards". */
  cueCards: boolean;
  finished: boolean;
  /** Once finished. */
  result: {
    timeMs: number;
    /** At most 3 skips: the finale counts as cleared. */
    cleared: boolean;
    /** This run cleared the finale for the first time on this device (the one-time bonus). */
    firstClear: boolean;
    /** This run set a new best time (no cue cards, no skips). */
    newBest: boolean;
  } | null;
}

/** Driving port for the Alphabet Finale. Time is read from the clock the composition root injects. */
export interface AlphabetFinalePort {
  availability(): FinaleAvailability;
  /** Cleared at least once on this device, and the best no-cue-card time in ms (0 before any). */
  record(): { done: boolean; bestMs: number };
  /** A new run from the first letter; undefined unless OPEN. */
  start(options: { cueCards: boolean }): FinaleRun | undefined;
  /** The camera held `letterId`: counts only when it is the letter asked now. Throws NO_ACTIVE_FINALE before a start. */
  letterMatched(letterId: string): FinaleRun;
  /** Moves past the letter asked now. */
  skipLetter(): FinaleRun;
}
