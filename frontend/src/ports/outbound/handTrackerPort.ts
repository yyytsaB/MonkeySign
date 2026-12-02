import type { HandednessMode, RawLandmarkFrame } from '../../domain/content/catalog.types';
import type { FrameLuminance } from '../../domain/pose/environmentCheck';

/** One inference result. DOM-free: adapters own their video element. */
export interface PracticeObservation {
  /** Finite, nonnegative inference-start time. */
  timestampMs: number;
  /** Finite, nonnegative measured inference duration. */
  inferenceMs: number;
  frame: RawLandmarkFrame | null;
  /** The learner's actual hand (adapters already swap detector labels). */
  handedness: HandednessMode | null;
  luminance: FrameLuminance;
  /**
   * Every detected hand (at most two) while the tracker looks for two (setMaxHands(2)); absent otherwise. `frame` and
   * `handedness` above stay the first detected hand, so one-hand consumers are unchanged.
   */
  hands?: readonly { frame: RawLandmarkFrame; handedness: HandednessMode | null }[];
}

export type { TrackerStartFailure } from '../../domain/practice/trackerStartFailure';

/** Driven port: a source of hand observations (MediaPipe camera or test fixture). */
export interface HandTrackerPort {
  /** Resolves with the actual source size; rejects with Error(<TrackerStartFailure>). */
  start(): Promise<{ width: number; height: number }>;
  /**
   * Null when no new decoded frame is available yet, or `intervalMs` has not passed since the last detection start.
   * Throws Error('TRACK_ENDED') once the camera track has ended (unplugged or revoked); any other throw is a model failure.
   */
  sampleFrame(nowMs: number, intervalMs: number): PracticeObservation | null;
  /**
   * How many hands to look for: 1 (the default, fastest) or 2 while a two-hand sign is open. Takes effect within a few
   * samples; optional for trackers that only ever see one hand.
   */
  setMaxHands?(count: 1 | 2): void;
  /** Idempotent: stops tracks and closes the model. */
  dispose(): void;
}
