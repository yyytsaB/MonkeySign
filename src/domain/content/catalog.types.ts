export type SignCategory = 'ALPHABET' | 'GREETINGS' | 'COMMON_PHRASES';
export type HandednessMode = 'RIGHT' | 'LEFT';

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export interface RawLandmarkFrame {
  landmarks: readonly Landmark[];
  width: number;
  height: number;
}

export interface TargetPoseSpec {
  frame: RawLandmarkFrame;
  handedness: HandednessMode;
}

/** Keyframe + trajectory spec. Displacement is in canonical RIGHT-hand palm units. */
export interface MotionTrajectorySpec {
  startPose: TargetPoseSpec;
  endPose: TargetPoseSpec;
  trackedPointIndex: number;
  expectedDisplacement: { dx: number; dy: number; dz: number };
  minDisplacementPalmUnits: number;
  directionToleranceCosine: number;
  minDurationMs: number;
  maxDurationMs: number;
}

export type SourceCredit = { title: string } & (
  | { verificationStatus: 'PROTOTYPE_SEED'; url: string | null; reviewedBy: null; reviewedOn: null }
  | { verificationStatus: 'REVIEWED'; url: string; reviewedBy: string; reviewedOn: string }
);

export type ReferenceMedia =
  | { type: 'ILLUSTRATION'; src: string; description: string }
  | { type: 'VIDEO'; src: string; description: string; captions: { src: string; language: 'fil' | 'en' } };

interface SignBase {
  id: string;
  slug: string;
  category: SignCategory;
  fslGloss: string;
  filipinoMeaning: string;
  englishMeaning: string;
  fslUsageNote: string;
  creditSource: SourceCredit;
  referenceMedia: readonly ReferenceMedia[];
}

export type FslSignItem = SignBase &
  (
    | { scoringMode: 'STATIC_POSE'; targetPose: TargetPoseSpec; targetMotion?: never }
    // targetPose is the mandatory static fallback; targetMotion may be null until calibrated (prototype only).
    | { scoringMode: 'MOTION_SEQUENCE'; targetPose: TargetPoseSpec; targetMotion?: MotionTrajectorySpec | null }
    | { scoringMode: 'SELF_CHECK_VIDEO'; targetPose?: never; targetMotion?: never }
  );

export interface LessonModule {
  slug: string;
  titleFilipino: string;
  titleEnglish: string;
  notes: readonly string[];
  signs: readonly FslSignItem[];
}

export interface FslCatalog {
  schemaVersion: 1;
  modules: readonly LessonModule[];
}

export interface ValidationIssue {
  path: string;
  code: string;
}

export type ValidationResult = { valid: true; errors: [] } | { valid: false; errors: ValidationIssue[] };
