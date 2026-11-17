import type { HandednessMode, Landmark, MotionTrajectorySpec, RawLandmarkFrame } from '../content/catalog.types';
import { isUsableFrame, isValidPose, normalizeLandmarks, scorePoseSimilarity, toCommonUnits, type NormalizedPose } from './poseMath';

export type MotionPhase = 'IDLE' | 'ALIGNING_START' | 'TRACKING_MOTION' | 'COMPLETED';

export interface MotionConfig {
  posePassThreshold?: number;
  minimumFingerAgreement?: number;
  maxMotionAttempts?: number;
}

export interface MotionMachineState {
  phase: MotionPhase;
  elapsedMotionMs: number;
  startOriginCommonUnits: Landmark | null;
  startPalmScale: number | null;
  failedAttempts: number;
  fallbackToStatic: boolean;
}

export const INITIAL_MOTION_STATE: MotionMachineState = Object.freeze({
  phase: 'IDLE',
  elapsedMotionMs: 0,
  startOriginCommonUnits: null,
  startPalmScale: null,
  failedAttempts: 0,
  fallbackToStatic: false,
});

const invalid = () => new RangeError('INVALID_MOTION_INPUT');
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const inUnit = (n: unknown) => isNum(n) && n >= 0 && n <= 1;

function readConfig(config: MotionConfig) {
  if (typeof config !== 'object' || config === null) throw invalid();
  const resolved = {
    passThreshold: config.posePassThreshold ?? 0.85,
    minimumFingerAgreement: config.minimumFingerAgreement ?? 0.75,
    maxMotionAttempts: config.maxMotionAttempts ?? 3,
  };
  const attemptsOk = Number.isInteger(resolved.maxMotionAttempts) && resolved.maxMotionAttempts > 0;
  if (!inUnit(resolved.passThreshold) || !inUnit(resolved.minimumFingerAgreement) || !attemptsOk) throw invalid();
  return resolved;
}

function checkSpec(spec: MotionTrajectorySpec) {
  if (typeof spec !== 'object' || spec === null) throw invalid();
  const d = spec.expectedDisplacement;
  const ok =
    Number.isInteger(spec.trackedPointIndex) &&
    spec.trackedPointIndex >= 0 &&
    spec.trackedPointIndex <= 20 &&
    [d?.dx, d?.dy, d?.dz].every(isNum) &&
    Math.hypot(d.dx, d.dy, d.dz) > 1e-8 &&
    isNum(spec.minDisplacementPalmUnits) &&
    spec.minDisplacementPalmUnits > 0 &&
    isNum(spec.directionToleranceCosine) &&
    spec.directionToleranceCosine > 0 &&
    spec.directionToleranceCosine <= 1 &&
    isNum(spec.minDurationMs) &&
    isNum(spec.maxDurationMs) &&
    spec.minDurationMs > 0 &&
    spec.minDurationMs <= spec.maxDurationMs;
  if (!ok) throw invalid();
}

function referencePose(pose: MotionTrajectorySpec['startPose']): NormalizedPose {
  try {
    return normalizeLandmarks(pose.frame, pose.handedness);
  } catch {
    throw invalid();
  }
}

const PHASES: readonly MotionPhase[] = ['IDLE', 'ALIGNING_START', 'TRACKING_MOTION', 'COMPLETED'];

function checkState(s: MotionMachineState) {
  const ok =
    typeof s === 'object' && s !== null &&
    PHASES.includes(s.phase) &&
    isNum(s.elapsedMotionMs) && s.elapsedMotionMs >= 0 &&
    Number.isInteger(s.failedAttempts) && s.failedAttempts >= 0 &&
    typeof s.fallbackToStatic === 'boolean' &&
    // Tracking needs its start keyframe measurements; other phases carry none.
    (s.phase === 'TRACKING_MOTION'
      ? s.startOriginCommonUnits !== null && isNum(s.startPalmScale) && s.startPalmScale > 0
      : s.phase === 'COMPLETED' || (s.startOriginCommonUnits === null && s.startPalmScale === null));
  if (!ok) throw invalid();
}

/** Tracked point (common units) and 3D palm length of a live frame. */
function measure(frame: RawLandmarkFrame, index: number) {
  const q = toCommonUnits(frame);
  return { point: q[index], palm: Math.hypot(q[9].x - q[0].x, q[9].y - q[0].y, q[9].z - q[0].z) };
}

export function advanceMotionState(
  state: MotionMachineState,
  livePose: NormalizedPose | null,
  rawFrame: RawLandmarkFrame | null,
  handedness: HandednessMode | null,
  deltaMs: number,
  spec: MotionTrajectorySpec,
  config: MotionConfig = {},
): MotionMachineState {
  const { maxMotionAttempts, ...scoring } = readConfig(config);
  checkSpec(spec);
  checkState(state);
  if (!isNum(deltaMs) || deltaMs < 0) throw invalid();
  if (livePose !== null && !isValidPose(livePose)) throw invalid();
  const startReference = referencePose(spec.startPose);
  const endReference = referencePose(spec.endPose);
  if (state.phase === 'COMPLETED') return state;

  const failedAttempt = (phase: MotionPhase): MotionMachineState => {
    const failedAttempts = state.failedAttempts + 1;
    return {
      phase,
      elapsedMotionMs: 0,
      startOriginCommonUnits: null,
      startPalmScale: null,
      failedAttempts,
      fallbackToStatic: state.fallbackToStatic || failedAttempts >= maxMotionAttempts,
    };
  };

  // Lost hand: only an attempt already in motion counts as a failure.
  if (livePose === null || rawFrame === null || handedness === null) {
    if (state.phase === 'TRACKING_MOTION') return failedAttempt('IDLE');
    return { ...state, phase: 'IDLE', elapsedMotionMs: 0, startOriginCommonUnits: null, startPalmScale: null };
  }
  if ((handedness !== 'RIGHT' && handedness !== 'LEFT') || !isUsableFrame(rawFrame)) throw invalid();

  if (state.phase !== 'TRACKING_MOTION' || !state.startOriginCommonUnits || !state.startPalmScale) {
    if (!scorePoseSimilarity(livePose, startReference, scoring).passes) {
      return { ...state, phase: 'ALIGNING_START', elapsedMotionMs: 0, startOriginCommonUnits: null, startPalmScale: null };
    }
    const start = measure(rawFrame, spec.trackedPointIndex);
    return { ...state, phase: 'TRACKING_MOTION', elapsedMotionMs: 0, startOriginCommonUnits: start.point, startPalmScale: start.palm };
  }

  const elapsed = state.elapsedMotionMs + deltaMs;
  if (elapsed > spec.maxDurationMs) return failedAttempt('ALIGNING_START');

  // Palm-scaled displacement since the start keyframe, mirrored into canonical right-hand space.
  const origin = state.startOriginCommonUnits;
  const { point } = measure(rawFrame, spec.trackedPointIndex);
  const scale = state.startPalmScale;
  const mirror = handedness === 'LEFT' ? -1 : 1;
  const d = { x: (mirror * (point.x - origin.x)) / scale, y: (point.y - origin.y) / scale, z: (point.z - origin.z) / scale };
  const magnitude = Math.hypot(d.x, d.y, d.z);
  const e = spec.expectedDisplacement;
  const eLength = Math.hypot(e.dx, e.dy, e.dz);
  const cosine = magnitude === 0 ? 0 : (d.x * e.dx + d.y * e.dy + d.z * e.dz) / (magnitude * eLength);

  const farEnough = magnitude >= spec.minDisplacementPalmUnits;
  if (
    farEnough &&
    cosine >= spec.directionToleranceCosine &&
    elapsed >= spec.minDurationMs &&
    scorePoseSimilarity(livePose, endReference, scoring).passes
  ) {
    return { ...state, phase: 'COMPLETED', elapsedMotionMs: elapsed };
  }
  if (farEnough && cosine < 0) return failedAttempt('ALIGNING_START');
  return { ...state, elapsedMotionMs: elapsed };
}
