import type { MotionTrajectorySpec, TargetPoseSpec } from '../content/catalog.types';
import { isUsableFrame, toCommonUnits } from './poseMath';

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

/**
 * A motion spec from a held start capture and a held end capture of one try (same camera, body still): the tracked
 * point's movement between them in start-palm units, in canonical right-hand space (a LEFT capture is mirrored once),
 * measured the way the motion scorer measures it. Depth is left out (dz 0): one webcam's z is too noisy to require.
 */
export function deriveMotionSpec(start: TargetPoseSpec, end: TargetPoseSpec, options: CalibrationOptions): MotionTrajectorySpec {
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
    [start, end].every((p) => (p.handedness === 'RIGHT' || p.handedness === 'LEFT') && isUsableFrame(p.frame)) &&
    start.handedness === end.handedness;
  if (!valid) throw invalid();

  const q0 = toCommonUnits(start.frame);
  const q1 = toCommonUnits(end.frame);
  const palm = Math.hypot(q0[9].x - q0[0].x, q0[9].y - q0[0].y, q0[9].z - q0[0].z);
  const mirror = start.handedness === 'LEFT' ? -1 : 1;
  const dx = (mirror * (q1[index].x - q0[index].x)) / palm;
  const dy = (q1[index].y - q0[index].y) / palm;
  const moved = Math.hypot(dx, dy);
  if (!isNum(moved) || moved < MIN_CAPTURED_MOVEMENT) throw invalid();

  return {
    startPose: start,
    endPose: end,
    trackedPointIndex: index,
    expectedDisplacement: { dx, dy, dz: 0 },
    minDisplacementPalmUnits: moved * fraction,
    directionToleranceCosine: cosine,
    minDurationMs,
    maxDurationMs,
  };
}
