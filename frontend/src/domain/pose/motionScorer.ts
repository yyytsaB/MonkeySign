import type { HandednessMode, Landmark, MotionSegmentSpec, MotionTrajectorySpec, RawLandmarkFrame } from '../content/catalog.types';
import { isUsableFrame, isValidPose, normalizeLandmarks, palmLength, scorePoseSimilarity, toCommonUnits, type NormalizedPose } from './poseMath';

export type MotionPhase = 'IDLE' | 'ALIGNING_START' | 'TRACKING_MOTION' | 'COMPLETED';

export interface MotionConfig {
  posePassThreshold?: number;
  minimumFingerAgreement?: number;
  /** Consecutive hand loss tolerated while tracking (blur, dropped frames). Default 150ms. */
  lossGraceMs?: number;
}

export interface MotionMachineState {
  phase: MotionPhase;
  elapsedMotionMs: number;
  startOriginCommonUnits: Landmark | null;
  startPalmScale: number | null;
  lostMs: number;
  failedAttempts: number;
  /** Time the hand has rested in the start pose; a try can start only once it has settled (SETTLE_MS). */
  restMs: number;
  /**
   * Multi-stroke signs only (`spec.segments`), once moving: the stroke being traced and where it began, in canonical
   * palm units from the start keyframe. Absent for one-movement signs and between tries.
   */
  segment?: SegmentProgress;
}

export interface SegmentProgress {
  index: number;
  origin: Landmark;
}

/**
 * Two-hand signs only: whether the other hand is in its start place and in its end place (shape and position) this
 * frame, or null when it is not in view. One-hand signs pass undefined and are scored exactly as before.
 */
export interface OtherHandGate {
  atStart: boolean;
  atEnd: boolean;
}

export const INITIAL_MOTION_STATE: MotionMachineState = Object.freeze({
  phase: 'IDLE',
  elapsedMotionMs: 0,
  startOriginCommonUnits: null,
  startPalmScale: null,
  lostMs: 0,
  failedAttempts: 0,
  restMs: 0,
});

const invalid = () => new RangeError('INVALID_MOTION_INPUT');
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const inUnit = (n: unknown) => isNum(n) && n >= 0 && n <= 1;

function readConfig(config: MotionConfig) {
  if (typeof config !== 'object' || config === null) throw invalid();
  const resolved = {
    passThreshold: config.posePassThreshold ?? 0.85,
    minimumFingerAgreement: config.minimumFingerAgreement ?? 0.75,
    lossGraceMs: config.lossGraceMs ?? 150,
  };
  const graceOk = isNum(resolved.lossGraceMs) && resolved.lossGraceMs >= 0;
  if (!inUnit(resolved.passThreshold) || !inUnit(resolved.minimumFingerAgreement) || !graceOk) {
    throw invalid();
  }
  return resolved;
}

const isSegment = (s: MotionSegmentSpec) => {
  const e = s?.expectedDisplacement;
  return (
    [e?.dx, e?.dy, e?.dz].every(isNum) &&
    Math.hypot(e.dx, e.dy, e.dz) > 1e-8 &&
    isNum(s.minDisplacementPalmUnits) &&
    s.minDisplacementPalmUnits > 0 &&
    isNum(s.directionToleranceCosine) &&
    s.directionToleranceCosine > 0 &&
    s.directionToleranceCosine <= 1
  );
};

function checkSpec(spec: MotionTrajectorySpec) {
  if (typeof spec !== 'object' || spec === null) throw invalid();
  const segments = spec.segments;
  if (segments !== undefined && !(Array.isArray(segments) && segments.length >= 2 && segments.every(isSegment))) {
    throw invalid();
  }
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
    isNum(s.lostMs) && s.lostMs >= 0 &&
    isNum(s.restMs) && s.restMs >= 0 &&
    Number.isInteger(s.failedAttempts) && s.failedAttempts >= 0 &&
    // Tracking needs its start keyframe measurements; other phases carry none.
    (s.phase === 'TRACKING_MOTION'
      ? s.startOriginCommonUnits !== null && isNum(s.startPalmScale) && s.startPalmScale > 0
      : s.phase === 'COMPLETED' || (s.startOriginCommonUnits === null && s.startPalmScale === null));
  if (!ok) throw invalid();
  // Stroke progress exists only during or after a multi-stroke try.
  const p = s.segment;
  const segmentOk =
    p === undefined ||
    ((s.phase === 'TRACKING_MOTION' || s.phase === 'COMPLETED') &&
      typeof p === 'object' && p !== null &&
      Number.isInteger(p.index) && p.index >= 0 &&
      [p.origin?.x, p.origin?.y, p.origin?.z].every(isNum));
  if (!segmentOk) throw invalid();
}

/** Movement of the tracked point (palm units) that counts as setting off from the start pose. */
const MOVEMENT_ONSET_PALM_UNITS = 0.15;
/** How long the hand rests in the start pose before a try can start (so getting into position is never a try). */
const SETTLE_MS = 250;

/** Tracked point (common units) and 3D palm length of a live frame. */
function measure(frame: RawLandmarkFrame, index: number) {
  const q = toCommonUnits(frame);
  return { point: q[index], palm: palmLength(q) };
}

/** No try in progress and no start keyframe: what every "start again" state shares. */
const NO_TRY = { elapsedMotionMs: 0, startOriginCommonUnits: null, startPalmScale: null, lostMs: 0, restMs: 0 } as const;

const FIRST_STROKE: SegmentProgress = { index: 0, origin: { x: 0, y: 0, z: 0 } };
const dot = (a: Landmark, e: MotionSegmentSpec['expectedDisplacement']) => a.x * e.dx + a.y * e.dy + a.z * e.dz;

/**
 * Moves stroke progress on by one frame (`d`: canonical palm units from the start keyframe). Returns null for a
 * decisive move against the current stroke. While the hand still moves the previous stroke's way, the current stroke's
 * origin follows it (the real corner), so the end of a long stroke never counts against the next one.
 */
function advanceSegments(segments: readonly MotionSegmentSpec[], progress: SegmentProgress, d: Landmark): SegmentProgress | null {
  const { index } = progress;
  if (index >= segments.length) return progress;
  const from = (o: Landmark) => ({ x: d.x - o.x, y: d.y - o.y, z: d.z - o.z });
  const stillPrevious = index > 0 && dot(from(progress.origin), segments[index - 1].expectedDisplacement) > 0;
  const origin = stillPrevious ? d : progress.origin;
  const r = from(origin);
  const stroke = segments[index];
  const e = stroke.expectedDisplacement;
  const magnitude = Math.hypot(r.x, r.y, r.z);
  const cosine = magnitude === 0 ? 0 : dot(r, e) / (magnitude * Math.hypot(e.dx, e.dy, e.dz));
  if (magnitude < stroke.minDisplacementPalmUnits) return { index, origin };
  if (cosine >= stroke.directionToleranceCosine) return { index: index + 1, origin: d };
  return cosine < 0 ? null : { index, origin };
}

/** Settled in the start pose and not moving yet: the movement can start now. */
export const isReadyToMove = (s: MotionMachineState): boolean =>
  s.phase === 'TRACKING_MOTION' && s.elapsedMotionMs === 0 && s.restMs >= SETTLE_MS;

export function advanceMotionState(
  state: MotionMachineState,
  livePose: NormalizedPose | null,
  rawFrame: RawLandmarkFrame | null,
  handedness: HandednessMode | null,
  deltaMs: number,
  spec: MotionTrajectorySpec,
  config: MotionConfig = {},
  otherHand?: OtherHandGate | null,
): MotionMachineState {
  const { lossGraceMs, ...scoring } = readConfig(config);
  checkSpec(spec);
  checkState(state);
  if (!isNum(deltaMs) || deltaMs < 0) throw invalid();
  if (livePose !== null && !isValidPose(livePose)) throw invalid();
  const startReferences = [spec.startPose, ...(spec.alternateStartPoses ?? [])].map(referencePose);
  const endReferences = [spec.endPose, ...(spec.alternateEndPoses ?? [])].map(referencePose);
  if (state.phase === 'COMPLETED') return state;

  const failedAttempt = (phase: MotionPhase): MotionMachineState => {
    const failedAttempts = state.failedAttempts + 1;
    return { ...NO_TRY, phase, failedAttempts };
  };

  // Lost hand: tolerated briefly mid-motion; only a real loss of an attempt in motion is a strike. Before the hand
  // sets off there is no try yet, so losing it then just waits for the start pose again.
  // The other hand of a two-hand sign out of view counts like losing the hand.
  if (livePose === null || rawFrame === null || handedness === null || otherHand === null) {
    if (state.phase !== 'TRACKING_MOTION' || state.elapsedMotionMs === 0) {
      return { ...state, ...NO_TRY, phase: 'IDLE' };
    }
    const elapsedWhileLost = state.elapsedMotionMs + deltaMs;
    const lostMs = state.lostMs + deltaMs;
    if (elapsedWhileLost > spec.maxDurationMs) return failedAttempt('ALIGNING_START');
    if (lostMs > lossGraceMs) return failedAttempt('IDLE');
    return { ...state, elapsedMotionMs: elapsedWhileLost, lostMs };
  }
  if ((handedness !== 'RIGHT' && handedness !== 'LEFT') || !isUsableFrame(rawFrame)) throw invalid();

  // Any capture of a keyframe counts (alternate takes): real hands vary.
  const matchesAny = (references: readonly NormalizedPose[]) => references.some((r) => scorePoseSimilarity(livePose, r, scoring).passes);
  const inStart = () => matchesAny(startReferences) && (otherHand?.atStart ?? true);
  const inEnd = () => matchesAny(endReferences) && (otherHand?.atEnd ?? true);
  if (state.phase !== 'TRACKING_MOTION' || !state.startOriginCommonUnits || !state.startPalmScale) {
    if (!inStart()) {
      return { ...state, ...NO_TRY, phase: 'ALIGNING_START' };
    }
    const start = measure(rawFrame, spec.trackedPointIndex);
    return { ...state, ...NO_TRY, phase: 'TRACKING_MOTION', startOriginCommonUnits: start.point, startPalmScale: start.palm };
  }

  // Palm-scaled displacement since the start keyframe, mirrored into canonical right-hand space.
  const origin = state.startOriginCommonUnits;
  const { point, palm } = measure(rawFrame, spec.trackedPointIndex);
  const scale = state.startPalmScale;
  const mirror = handedness === 'LEFT' ? -1 : 1;
  const d = { x: (mirror * (point.x - origin.x)) / scale, y: (point.y - origin.y) / scale, z: (point.z - origin.z) / scale };
  const magnitude = Math.hypot(d.x, d.y, d.z);

  if (state.elapsedMotionMs === 0) {
    // Getting into position: until the hand has rested in the start pose for SETTLE_MS, follow it (a new origin
    // whenever it moves on) and never count a try; a hand that leaves the start shape just waits for it again.
    if (state.restMs < SETTLE_MS) {
      if (!inStart()) {
        return { ...state, ...NO_TRY, phase: 'ALIGNING_START' };
      }
      if (magnitude >= MOVEMENT_ONSET_PALM_UNITS) return { ...state, startOriginCommonUnits: point, startPalmScale: palm, lostMs: 0, restMs: 0 };
      return { ...state, lostMs: 0, restMs: state.restMs + deltaMs };
    }
    // Settled: the clock starts when the hand sets off; resting (with small jitter) is never a failed try.
    if (magnitude < MOVEMENT_ONSET_PALM_UNITS) return { ...state, lostMs: 0 };
  }
  const elapsed = state.elapsedMotionMs + deltaMs;
  if (elapsed > spec.maxDurationMs) return failedAttempt('ALIGNING_START');
  if (spec.segments) {
    // Multi-stroke sign: every stroke in order replaces the net-movement check.
    const segment = advanceSegments(spec.segments, state.segment ?? FIRST_STROKE, d);
    if (segment === null) return failedAttempt('ALIGNING_START');
    const done =
      segment.index >= spec.segments.length &&
      elapsed >= spec.minDurationMs &&
      inEnd();
    return { ...state, phase: done ? 'COMPLETED' : state.phase, elapsedMotionMs: elapsed, lostMs: 0, segment };
  }
  const e = spec.expectedDisplacement;
  const eLength = Math.hypot(e.dx, e.dy, e.dz);
  const cosine = magnitude === 0 ? 0 : (d.x * e.dx + d.y * e.dy + d.z * e.dz) / (magnitude * eLength);

  const farEnough = magnitude >= spec.minDisplacementPalmUnits;
  if (
    farEnough &&
    cosine >= spec.directionToleranceCosine &&
    elapsed >= spec.minDurationMs &&
    inEnd()
  ) {
    return { ...state, phase: 'COMPLETED', elapsedMotionMs: elapsed, lostMs: 0 };
  }
  if (farEnough && cosine < 0) return failedAttempt('ALIGNING_START');
  return { ...state, elapsedMotionMs: elapsed, lostMs: 0 };
}
