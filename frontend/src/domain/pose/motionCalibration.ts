import type { MotionSegmentSpec, MotionTrajectorySpec, TargetPoseSpec } from '../content/catalog.types';
import { isUsableFrame, palmLength, toCommonUnits } from './poseMath';

export interface CalibrationOptions {
  trackedPointIndex: number;
  /** The least movement that counts, as a fraction of the captured movement (0 < f <= 1). */
  minDisplacementFraction: number;
  directionToleranceCosine: number;
  minDurationMs: number;
  maxDurationMs: number;
}

/** Captured movements shorter than this (palm units) are too small to tell from camera jitter. */
const MIN_CAPTURED_MOVEMENT = 0.2;

const invalid = () => new RangeError('INVALID_CALIBRATION');
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Checks the options and that every capture is a usable frame of the same hand; throws INVALID_CALIBRATION if not. */
function checkInput(captures: readonly TargetPoseSpec[], options: CalibrationOptions) {
  const { trackedPointIndex: index, minDisplacementFraction: fraction, directionToleranceCosine: cosine, minDurationMs, maxDurationMs } =
    options;
  const valid =
    Number.isInteger(index) &&
    index >= 0 &&
    index <= 20 &&
    isNum(fraction) &&
    fraction > 0 &&
    fraction <= 1 &&
    isNum(cosine) &&
    cosine > 0 &&
    cosine <= 1 &&
    isNum(minDurationMs) &&
    isNum(maxDurationMs) &&
    minDurationMs > 0 &&
    minDurationMs <= maxDurationMs &&
    captures.every((p) => (p.handedness === 'RIGHT' || p.handedness === 'LEFT') && isUsableFrame(p.frame)) &&
    captures.every((p) => p.handedness === captures[0].handedness);
  if (!valid) throw invalid();
}

/**
 * The tracked point's movement from capture `a` to capture `b` in palm units of `start` (as the scorer measures from
 * the start keyframe), mirrored once for a LEFT hand. Depth is left out (dz 0): one webcam's z is too noisy to require.
 */
function stroke(start: TargetPoseSpec, a: TargetPoseSpec, b: TargetPoseSpec, options: CalibrationOptions): MotionSegmentSpec {
  const index = options.trackedPointIndex;
  const palm = palmLength(toCommonUnits(start.frame));
  const p0 = toCommonUnits(a.frame)[index];
  const p1 = toCommonUnits(b.frame)[index];
  const mirror = start.handedness === 'LEFT' ? -1 : 1;
  const dx = (mirror * (p1.x - p0.x)) / palm;
  const dy = (p1.y - p0.y) / palm;
  const moved = Math.hypot(dx, dy);
  if (!isNum(moved) || moved < MIN_CAPTURED_MOVEMENT) throw invalid();
  return {
    expectedDisplacement: { dx, dy, dz: 0 },
    minDisplacementPalmUnits: moved * options.minDisplacementFraction,
    directionToleranceCosine: options.directionToleranceCosine,
  };
}

/**
 * A motion spec from a held start capture and a held end capture of one try (same camera, body still): the tracked
 * point's movement between them in start-palm units, in canonical right-hand space (a LEFT capture is mirrored once),
 * measured the way the motion scorer measures it. Depth is left out (dz 0): one webcam's z is too noisy to require.
 */
export function deriveMotionSpec(start: TargetPoseSpec, end: TargetPoseSpec, options: CalibrationOptions): MotionTrajectorySpec {
  checkInput([start, end], options);
  return {
    startPose: start,
    endPose: end,
    trackedPointIndex: options.trackedPointIndex,
    ...stroke(start, start, end, options),
    minDurationMs: options.minDurationMs,
    maxDurationMs: options.maxDurationMs,
  };
}

/**
 * A multi-stroke motion spec (for example Z) from ordered held captures of one try: the start, each corner, then the
 * end. One segment per pair of consecutive captures; the net start-to-end movement stays the top-level movement (it
 * drives the movement arrow). Every stroke is measured in the start capture's palm units, as the scorer measures it.
 */
export function deriveSegmentedMotionSpec(captures: readonly TargetPoseSpec[], options: CalibrationOptions): MotionTrajectorySpec {
  if (!Array.isArray(captures) || captures.length < 3) throw invalid();
  const start = captures[0];
  const net = deriveMotionSpec(start, captures[captures.length - 1], options);
  checkInput(captures, options);
  const segments = captures.slice(1).map((corner, i) => stroke(start, captures[i], corner, options));
  return { ...net, segments };
}
