import type { FslSignItem } from '../../domain/content/catalog.types';

/** The current state of a 60-second fingerspelling Speedrun (prototype letters; a draft word list). */
export interface SpeedrunRun {
  /** The word being spelled, the letters signed so far, and the next letter's sign (null once finished). */
  word: string;
  signed: string;
  nextLetter: FslSignItem | null;
  /** Picture tiles for this word: its letters plus a few others, shuffled. */
  tiles: readonly FslSignItem[];
  lettersSigned: number;
  wordsDone: number;
  mistakes: number;
  remainingMs: number;
  durationMs: number;
  /** Relaxed timing: the clock runs twice as long, and the result says so. */
  relaxed: boolean;
  paused: boolean;
  /** The last letter tried and whether it was the next letter; null before the first try. */
  lastTry: { letterId: string; correct: boolean } | null;
  finished: boolean;
  /** Once finished: the draft rank title for the letters signed. */
  rank: string | null;
  /** The best letters signed in one run of this timing mode on this device (this run included once finished). */
  best: number;
  /** This finished run beat the saved best. */
  newBest: boolean;
}

/** Driving port for the Speedrun. Time is read from the clock the composition root injects. */
export interface SpeedrunPort {
  /** False when the shown catalog lacks the letters any word needs (e.g. a reviewed-only build). */
  isSpeedrunAvailable(): boolean;
  /** A new run with a freshly shuffled word order; undefined when unavailable. */
  startSpeedrun(options: { relaxed: boolean }): SpeedrunRun | undefined;
  /** A letter picked from the tiles or signed to the camera, by its sign id. Throws NO_ACTIVE_SPEEDRUN before a start. */
  signLetter(letterId: string): SpeedrunRun;
  /** Reads the clock (the countdown display calls it a few times a second). */
  tick(): SpeedrunRun;
  /** Pauses the clock while a camera run is not ready, and resumes it. */
  setPaused(paused: boolean): SpeedrunRun;
}
