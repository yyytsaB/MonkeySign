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

/** One stroke of a multi-stroke movement (for example the three strokes of a Z), in canonical RIGHT-hand palm units. */
export interface MotionSegmentSpec {
  expectedDisplacement: { dx: number; dy: number; dz: number };
  minDisplacementPalmUnits: number;
  directionToleranceCosine: number;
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
  /**
   * Optional ordered strokes (at least 2). When present, each stroke must be done in turn and the net
   * `expectedDisplacement` check is not used (it still drives the movement arrow). Without it: one movement, as before.
   */
  segments?: readonly MotionSegmentSpec[];
  /**
   * Other real captures of the start and of the end keyframe (more takes): matching any one counts, because real hands
   * vary (a part fold of YES; a webcam fist beside the video signer's). Optional; without them, only the two poses.
   */
  alternateStartPoses?: readonly TargetPoseSpec[];
  alternateEndPoses?: readonly TargetPoseSpec[];
  /**
   * A compound sign's two words (GOOD, MORNING): the start keyframe is the first word's handshape and the end keyframe
   * the second's. Each is held still in turn, and the first, once held, is kept while the second is made; no movement
   * is checked between them (the displacement, direction and duration fields are not used). Not with `segments`.
   */
  parts?: readonly [string, string];
  /**
   * A sign made by moving the hand to and fro without going anywhere (a wave, a rub in circles): after the still start,
   * the tracked point travels at least `pathPalmUnits` (steps under landmark jitter not counted), ends no further from
   * where it set off than half of that, and its travel is mostly across (SIDE_TO_SIDE) or both across and up and down
   * (CIRCLES); it completes on the end keyframe. The displacement and direction fields are not used. Not with `segments`
   * or `parts`.
   */
  toAndFro?: { pathPalmUnits: number; pattern: 'SIDE_TO_SIDE' | 'CIRCLES' };
  /**
   * A sign brought in toward the signer's body (HELP ME to the chest): the camera cannot see depth, but it sees the hand
   * get smaller. After the still start, the hand's palm shrinks to at most `shrinkTo` of its size at the start, and it
   * completes on the end keyframe. A two-hand sign's other hand is needed only to start (at the body it may hide behind
   * the main hand). The displacement and direction fields are not used. Not with `segments`, `parts` or `toAndFro`.
   */
  towardBody?: { shrinkTo: number };
}

/**
 * The other hand of a two-hand sign (for example THANK YOU), in canonical terms: the main hand is the RIGHT hand and
 * this one the LEFT (a LEFT main hand mirrors both). Offsets are its wrist from the main wrist, in main-hand palm units.
 */
export interface OtherHandSpec {
  startPose: TargetPoseSpec;
  /** Also the other hand's half of the held-pose fallback. */
  endPose: TargetPoseSpec;
  startOffset: { dx: number; dy: number };
  endOffset: { dx: number; dy: number };
  offsetTolerancePalmUnits: number;
}

export type SourceCredit = { title: string } & (
  | { verificationStatus: 'PROTOTYPE_SEED'; url: string | null; reviewedBy: null; reviewedOn: null }
  // A reviewed sign's source may be the team's own recording or capture, with no public link (url null).
  | { verificationStatus: 'REVIEWED'; url: string | null; reviewedBy: string; reviewedOn: string }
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
    | { scoringMode: 'STATIC_POSE'; targetPose: TargetPoseSpec; targetMotion?: never; otherHand?: OtherHandSpec }
    // targetPose is the mandatory static fallback; targetMotion may be null until calibrated (prototype only).
    | { scoringMode: 'MOTION_SEQUENCE'; targetPose: TargetPoseSpec; targetMotion?: MotionTrajectorySpec | null; otherHand?: OtherHandSpec }
    | { scoringMode: 'SELF_CHECK_VIDEO'; targetPose?: never; targetMotion?: never; otherHand?: never }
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
