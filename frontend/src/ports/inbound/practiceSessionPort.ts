import type { HandednessMode, RawLandmarkFrame } from '../../domain/content/catalog.types';
import type { GhostHandState } from '../../domain/pose/poseHoldMachine';
import type { EnvironmentStatus } from '../../domain/pose/environmentCheck';
import type { MotionPhase } from '../../domain/pose/motionScorer';
import type { TrackerStartFailure } from '../../domain/practice/trackerStartFailure';

export type ActiveVerificationMode = 'MOTION' | 'STATIC_FALLBACK' | 'SELF_CHECK';
/** Why Static Pose Fallback is active. Never automatic for a calibrated motion sign: the learner chooses it (Nov 22, 2026). */
export type FallbackReason = 'NONE' | 'UNCALIBRATED_MOTION' | 'MANUAL_TOGGLE';
export type CameraStatus = 'NOTICE' | 'STARTING' | 'RUNNING' | 'FAILED' | 'STOPPED';
export type SelfRating = 'PRACTICED' | 'NEEDS_PRACTICE';

/** Everything the UI needs to render one practice attempt. Plain data; never persisted. */
export interface PracticeSnapshot {
  signId: string;
  mode: ActiveVerificationMode;
  fallbackReason: FallbackReason;
  camera: CameraStatus;
  /** Why the camera is FAILED; null otherwise. */
  cameraFailure: TrackerStartFailure | null;
  /** True when the sign can be practiced with a camera at all (not SELF_CHECK_VIDEO). */
  cameraEligible: boolean;
  /** Hold phase in static modes, motion phase in MOTION. */
  phase: GhostHandState | MotionPhase;
  practiceHand: HandednessMode;
  /** Latest frame-quality advice; null before the first sample. */
  advice: EnvironmentStatus | null;
  /** The hand in view in the latest observation (null when none). */
  detectedHand: HandednessMode | null;
  /** A hand was seen, but not the selected one. */
  handMismatch: boolean;
  failedMotionAttempts: number;
  /** Motion check: the hand has settled in the start pose, so the movement can start now. */
  readyToMove: boolean;
  selfRating: SelfRating | null;
  completed: boolean;
  /** Actual camera size once running (the browser may not honour the ideal request). */
  sourceSize: { width: number; height: number } | null;
  /** For the guide canvas only; never persisted. */
  latestFrame: RawLandmarkFrame | null;
  /** Two-hand signs only: the other hand in the latest observation (null when not in view), for the guide canvas. */
  latestOtherFrame?: RawLandmarkFrame | null;
  /** The cadence watchdog found this device slow for the current attempt. */
  slowDevice: boolean;
  /** Start-to-start inference spacing for the current attempt. */
  intervalMs: 80 | 125;
  /** 0..1 of the static hold; 0 in MOTION. */
  holdProgress: number;
  /** Reading whichever letter is signed (readLetters, the nickname); null while checking one sign. */
  reading: LetterReading | null;
}

export interface LetterReading {
  /** A finished read, kept until continueReading(): one sign id, or two to four letters too close to call. */
  read: readonly string[] | null;
}

/** Driving port: what the practice screen may ask of the application. */
export interface PracticeSessionPort {
  /** Starts a fresh attempt; undefined when the sign is unknown or filtered out (reviewed-only). */
  open(signId: string): PracticeSnapshot | undefined;
  /**
   * A camera offer (the privacy notice) is showing: get the hand tracker ready in the background. Never asks for the
   * camera, never throws, may do nothing (Data Saver, already ready).
   */
  prepareCamera(): void;
  /** Explicit learner click only; starts the hand tracker. */
  enableCamera(): Promise<PracticeSnapshot>;
  /** Called by the UI loop: pulls at most one new observation from the tracker and scores it. */
  sampleFrame(nowMs: number): PracticeSnapshot;
  /** Changes the intended hand and resets the attempt; the hand is remembered for the next screens too. */
  setPracticeHand(hand: HandednessMode): PracticeSnapshot;
  /** The hand the learner signs with (remembered on this device): every new attempt starts with it. */
  preferredHand(): HandednessMode;
  /** Remembers the signing hand (the camera notice's question); an open attempt switches to it and starts over. */
  preferHand(hand: HandednessMode): void;
  /** MANUAL_TOGGLE: static pose fallback with the camera kept running. */
  useStaticFallback(): PracticeSnapshot;
  switchToSelfCheck(): PracticeSnapshot;
  rateSelfCheck(rating: SelfRating): PracticeSnapshot;
  retry(): PracticeSnapshot;
  /**
   * Hidden page, pagehide or an ended camera track: stops the camera (camera STOPPED) and resets an unfinished
   * attempt, keeping a completed result latched. Only an explicit enableCamera() resumes, from delta 0.
   */
  interrupt(): PracticeSnapshot;
  /**
   * Moves on to another sign with a fresh attempt, keeping a running camera, its size and the practice hand
   * (e.g. the next letter of an alphabet run). Undefined, with the current attempt kept, for an unknown sign.
   * A camera-free (self-check) sign stops the camera, unless `keepCamera`: a lesson keeps it running, unused, for
   * its next camera sign (the learner turned it on for the whole lesson).
   */
  continueWith(signId: string, options?: { keepCamera?: boolean }): PracticeSnapshot | undefined;
  /**
   * Reads whichever of these letters the learner holds (the nickname), keeping a running camera: each letter held for
   * the hold is read once (snapshot.reading), and the letter just read counts again only after the hand drops.
   * Letters without a target pose are skipped. Starts afresh, with no letter waiting for a drop.
   */
  readLetters(signIds: readonly string[]): PracticeSnapshot;
  /** The read was used (added, chosen or dismissed): reads the next letter. Throws NOT_READING outside readLetters. */
  continueReading(): PracticeSnapshot;
  close(): void;
}
