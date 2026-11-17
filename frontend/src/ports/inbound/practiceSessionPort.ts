export type ActiveVerificationMode = 'MOTION' | 'STATIC_FALLBACK' | 'SELF_CHECK';
export type FallbackReason = 'NONE' | 'UNCALIBRATED_MOTION' | 'THREE_STRIKES' | 'SLOW_DEVICE' | 'MANUAL_TOGGLE';
export type CameraStatus = 'NOTICE' | 'STARTING' | 'RUNNING' | 'FAILED' | 'STOPPED';
export type SelfRating = 'PRACTICED' | 'NEEDS_PRACTICE';

/** Everything the UI needs to render one practice attempt. Plain data; never persisted. */
export interface PracticeSnapshot {
  signId: string;
  mode: ActiveVerificationMode;
  fallbackReason: FallbackReason;
  camera: CameraStatus;
  /** True when the sign can be practiced with a camera at all (not SELF_CHECK_VIDEO). */
  cameraEligible: boolean;
  selfRating: SelfRating | null;
  completed: boolean;
}

/** Driving port: what the practice screen may ask of the application. */
export interface PracticeSessionPort {
  /** Starts a fresh attempt; undefined when the sign is unknown or filtered out (reviewed-only). */
  open(signId: string): PracticeSnapshot | undefined;
  switchToSelfCheck(): PracticeSnapshot;
  rateSelfCheck(rating: SelfRating): PracticeSnapshot;
  retry(): PracticeSnapshot;
  close(): void;
}
