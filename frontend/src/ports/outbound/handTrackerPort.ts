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
}

export type TrackerStartFailure = 'PERMISSION_DENIED' | 'NO_CAMERA' | 'UNSUPPORTED' | 'PLAYBACK_FAILED' | 'MODEL_FAILED';

/** Driven port: a source of hand observations (MediaPipe camera or test fixture). */
export interface HandTrackerPort {
  /** Resolves with the actual source size; rejects with Error(<TrackerStartFailure>). */
  start(): Promise<{ width: number; height: number }>;
  /**
   * Null when no new decoded frame is available yet, or `intervalMs` has not passed since the last detection start.
   * Throws Error('TRACK_ENDED') once the camera track has ended (unplugged or revoked); any other throw is a model failure.
   */
  sampleFrame(nowMs: number, intervalMs: number): PracticeObservation | null;
  /** Idempotent: stops tracks and closes the model. */
  dispose(): void;
}
