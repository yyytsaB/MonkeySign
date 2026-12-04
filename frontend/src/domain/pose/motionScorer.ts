import type { HandednessMode, Landmark, MotionSegmentSpec, MotionTrajectorySpec, RawLandmarkFrame } from '../content/catalog.types';
import { isUsableFrame, isValidPose, normalizeLandmarks, palmLength, scorePoseSimilarity, toCommonUnits, type NormalizedPose } from './poseMath';

export type MotionPhase = 'IDLE' | 'ALIGNING_START' | 'TRACKING_MOTION' | 'COMPLETED';

export interface MotionConfig {
  posePassThreshold?: number;
  minimumFingerAgreement?: number;
  /** Consecutive hand loss tolerated while tracking (blur, dropped frames). Default 150ms. */
  lossGraceMs?: number;
  /** A compound sign (`spec.parts`): how long each part's handshape is held. Default 400ms. */
  partHoldMs?: number;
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
  /** To-and-fro signs only (`spec.toAndFro`), once moving: how far the tracked point has travelled, and where it last was. */
  travel?: TravelProgress;
}

export interface TravelProgress {
  /** Palm units travelled in all, across (x) and up and down (y). */
  path: number;
  across: number;
  upDown: number;
  /** The tracked point (common units) when travel was last counted. */
  last: Landmark;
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
    partHoldMs: config.partHoldMs ?? 400,
  };
  const graceOk = isNum(resolved.lossGraceMs) && resolved.lossGraceMs >= 0;
  const partHoldOk = isNum(resolved.partHoldMs) && resolved.partHoldMs > 0;
  if (!inUnit(resolved.passThreshold) || !inUnit(resolved.minimumFingerAgreement) || !graceOk || !partHoldOk) {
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
  const parts = spec.parts;
  const partsOk = parts === undefined || (Array.isArray(parts) && parts.length === 2 && parts.every((p) => typeof p === 'string' && p.trim() !== '') && segments === undefined);
  if (!partsOk) throw invalid();
  const toAndFro = spec.toAndFro;
  const toAndFroOk =
    toAndFro === undefined ||
    (typeof toAndFro === 'object' &&
      toAndFro !== null &&
      isNum(toAndFro.pathPalmUnits) &&
      toAndFro.pathPalmUnits > 0 &&
      (toAndFro.pattern === 'SIDE_TO_SIDE' || toAndFro.pattern === 'CIRCLES') &&
      segments === undefined &&
      parts === undefined);
  if (!toAndFroOk) throw invalid();
  const towardBody = spec.towardBody;
  const towardBodyOk =
    towardBody === undefined ||
    (typeof towardBody === 'object' &&
      towardBody !== null &&
      isNum(towardBody.shrinkTo) &&
      towardBody.shrinkTo > 0 &&
      towardBody.shrinkTo < 1 &&
      segments === undefined &&
      parts === undefined &&
      toAndFro === undefined);
  if (!towardBodyOk) throw invalid();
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
  const t = s.travel;
  const travelOk =
    t === undefined ||
    ((s.phase === 'TRACKING_MOTION' || s.phase === 'COMPLETED') &&
      typeof t === 'object' && t !== null &&
      [t.path, t.across, t.upDown].every((n) => isNum(n) && n >= 0) &&
      [t.last?.x, t.last?.y, t.last?.z].every(isNum));
  if (!travelOk) throw invalid();
}

/** Movement of the tracked point (palm units) that counts as setting off from the start pose. */
const MOVEMENT_ONSET_PALM_UNITS = 0.15;
/** How long the hand rests in the start pose before a try can start (so getting into position is never a try). */
const SETTLE_MS = 250;
/**
 * A sign brought in toward the body has set off once its palm has grown or shrunk this much (a share of its size). The
 * tracker's palm size wobbles by up to about 15% while a hand is held still, so less is not a movement.
 */
const SHRINK_ONSET = 0.2;
/** How much of each held frame's palm size goes into the start size's running average. */
const SIZE_AVERAGING = 0.3;
/** A to-and-fro step smaller than this (palm units) is landmark jitter, not travel. */
const JITTER_PALM_UNITS = 0.05;
/** Circles move both ways: the smaller of the across and up-and-down travel is at least this share of the larger. */
const CIRCLE_SHARE = 0.35;

/** Travel counted from the last counted point (2D: depth is too noisy), skipping steps under the jitter. */
function advanceTravel(previous: TravelProgress | undefined, origin: Landmark, point: Landmark, scale: number): TravelProgress {
  const from = previous ?? { path: 0, across: 0, upDown: 0, last: origin };
  const across = Math.abs(point.x - from.last.x) / scale;
  const upDown = Math.abs(point.y - from.last.y) / scale;
  const step = Math.hypot(across, upDown);
  if (step < JITTER_PALM_UNITS) return from;
  return { path: from.path + step, across: from.across + across, upDown: from.upDown + upDown, last: point };
}

/** Tracked point (common units) and 3D palm length of a live frame. */
function measure(frame: RawLandmarkFrame, index: number) {
  const q = toCommonUnits(frame);
  return { point: q[index], palm: palmLength(q) };
}

/** No try in progress and no start keyframe: what every "start again" state shares. */
const NO_TRY = { elapsedMotionMs: 0, startOriginCommonUnits: null, startPalmScale: null, lostMs: 0, restMs: 0, travel: undefined } as const;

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
/**
 * A compound sign (`spec.parts`, e.g. GOOD + MORNING; user request after the HCI demo, Dec 4): each part's handshape
 * held still in turn, like a letter, with no movement checked between. ALIGNING_START holds the first part,
 * TRACKING_MOTION the second (`restMs`: time held so far). Once held, the first part is kept, whatever happens before
 * the second (no time limit, no failed tries). A miss inside the loss grace only pauses the part being held; past it,
 * that part starts over.
 */
function advanceParts(
  state: MotionMachineState,
  rawFrame: RawLandmarkFrame | null,
  deltaMs: number,
  trackedPointIndex: number,
  inStart: () => boolean,
  inEnd: () => boolean,
  partHoldMs: number,
  lossGraceMs: number,
): MotionMachineState {
  const second = state.phase === 'TRACKING_MOTION';
  if (rawFrame && (second ? inEnd() : inStart())) {
    const restMs = state.restMs + deltaMs;
    if (restMs < partHoldMs) return { ...state, phase: second ? 'TRACKING_MOTION' : 'ALIGNING_START', restMs, lostMs: 0 };
    if (second) return { ...state, phase: 'COMPLETED', restMs: partHoldMs, lostMs: 0 };
    // The first part is done: kept (as the start keyframe) while the second is made.
    const start = measure(rawFrame, trackedPointIndex);
    return { ...NO_TRY, failedAttempts: state.failedAttempts, phase: 'TRACKING_MOTION', startOriginCommonUnits: start.point, startPalmScale: start.palm };
  }
  const waiting = second ? 'TRACKING_MOTION' : rawFrame ? 'ALIGNING_START' : 'IDLE';
  const lostMs = state.lostMs + deltaMs;
  if (state.restMs > 0 && lostMs <= lossGraceMs) return { ...state, phase: waiting, lostMs };
  return { ...state, phase: waiting, restMs: 0, lostMs: 0 };
}

/**
 * A sign brought in toward the body (HELP ME to the chest), once its start pose is found: the camera's view of depth is
 * the hand getting smaller. While the hand rests in the start pose its size is averaged (the tracker's palm size wobbles
 * by up to about 15% while held), so the start size is fair; drifting across the picture does not matter. It sets off
 * once the palm is SHRINK_ONSET smaller than that, and completes at `shrinkTo` of it on the end handshape, within
 * maxDurationMs (else one failed try). Once Ready the start size only rises with the average, so a slow bring-in counts.
 */
function advanceTowardBody(
  state: MotionMachineState,
  palm: number,
  deltaMs: number,
  spec: MotionTrajectorySpec,
  shrinkTo: number,
  inStart: () => boolean,
  inEnd: () => boolean,
): MotionMachineState {
  const size = state.startPalmScale!;
  const shrink = palm / size;
  const averaged = size * (1 - SIZE_AVERAGING) + palm * SIZE_AVERAGING;
  if (state.elapsedMotionMs === 0) {
    if (state.restMs < SETTLE_MS) {
      if (!inStart()) return { ...state, ...NO_TRY, phase: 'ALIGNING_START' };
      return { ...state, startPalmScale: averaged, lostMs: 0, restMs: state.restMs + deltaMs };
    }
    // Ready: held, the start size only rises with the average (a slow, steady bring-in must not drag it down with it);
    // only getting smaller sets off.
    if (shrink > 1 - SHRINK_ONSET) return { ...state, startPalmScale: shrink < 1 + SHRINK_ONSET ? Math.max(size, averaged) : size, lostMs: 0 };
  }
  const elapsed = state.elapsedMotionMs + deltaMs;
  if (elapsed > spec.maxDurationMs) return { ...NO_TRY, phase: 'ALIGNING_START', failedAttempts: state.failedAttempts + 1 };
  const done = shrink <= shrinkTo && elapsed >= spec.minDurationMs && inEnd();
  return { ...state, phase: done ? 'COMPLETED' : state.phase, elapsedMotionMs: elapsed, lostMs: 0 };
}

/**
 * Whether a two-hand sign still needs its other hand: always, except a sign brought in toward the body once it has
 * settled in its start pose (the other hand then may hide behind the main hand at the body).
 */
export const otherHandNeeded = (spec: Pick<MotionTrajectorySpec, 'towardBody'>, s: MotionMachineState): boolean =>
  !(spec.towardBody && (s.phase === 'COMPLETED' || (s.phase === 'TRACKING_MOTION' && (s.elapsedMotionMs > 0 || s.restMs >= SETTLE_MS))));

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
  const { lossGraceMs, partHoldMs, ...scoring } = readConfig(config);
  checkSpec(spec);
  checkState(state);
  if (!isNum(deltaMs) || deltaMs < 0) throw invalid();
  if (livePose !== null && !isValidPose(livePose)) throw invalid();
  const startReferences = [spec.startPose, ...(spec.alternateStartPoses ?? [])].map(referencePose);
  const endReferences = [spec.endPose, ...(spec.alternateEndPoses ?? [])].map(referencePose);
  if (state.phase === 'COMPLETED') return state;
  if (!otherHandNeeded(spec, state)) otherHand = undefined;

  const failedAttempt = (phase: MotionPhase): MotionMachineState => {
    const failedAttempts = state.failedAttempts + 1;
    return { ...NO_TRY, phase, failedAttempts };
  };

  // A compound sign holds each part in turn; losing the hand is a miss of the part being held (never a strike).
  if (spec.parts && (livePose === null || rawFrame === null || handedness === null || otherHand === null)) {
    return advanceParts(state, null, deltaMs, spec.trackedPointIndex, () => false, () => false, partHoldMs, lossGraceMs);
  }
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
  if (spec.parts) return advanceParts(state, rawFrame, deltaMs, spec.trackedPointIndex, inStart, inEnd, partHoldMs, lossGraceMs);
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
  if (spec.towardBody) return advanceTowardBody(state, palm, deltaMs, spec, spec.towardBody.shrinkTo, inStart, inEnd);
  const mirror = handedness === 'LEFT' ? -1 : 1;
  const d = { x: (mirror * (point.x - origin.x)) / scale, y: (point.y - origin.y) / scale, z: (point.z - origin.z) / scale };
  const magnitude = Math.hypot(d.x, d.y, d.z);

  const setOff = magnitude >= MOVEMENT_ONSET_PALM_UNITS;
  if (state.elapsedMotionMs === 0) {
    // Getting into position: until the hand has rested in the start pose for SETTLE_MS, follow it (a new origin
    // whenever it moves on) and never count a try; a hand that leaves the start shape just waits for it again.
    if (state.restMs < SETTLE_MS) {
      if (!inStart()) {
        return { ...state, ...NO_TRY, phase: 'ALIGNING_START' };
      }
      if (setOff) return { ...state, startOriginCommonUnits: point, startPalmScale: palm, lostMs: 0, restMs: 0 };
      return { ...state, lostMs: 0, restMs: state.restMs + deltaMs };
    }
    // Settled: the clock starts when the hand sets off; resting (with small jitter) is never a failed try.
    if (!setOff) return { ...state, lostMs: 0 };
  }
  const elapsed = state.elapsedMotionMs + deltaMs;
  if (elapsed > spec.maxDurationMs) return failedAttempt('ALIGNING_START');
  if (spec.toAndFro) {
    // To and fro (a wave, circles): the travel replaces the net-movement check; the hand must come back.
    const travel = advanceTravel(state.travel, origin, point, scale);
    const { pathPalmUnits, pattern } = spec.toAndFro;
    const shaped =
      pattern === 'SIDE_TO_SIDE'
        ? travel.across >= 2 * travel.upDown
        : Math.min(travel.across, travel.upDown) >= CIRCLE_SHARE * Math.max(travel.across, travel.upDown);
    const done = travel.path >= pathPalmUnits && magnitude <= travel.path / 2 && shaped && elapsed >= spec.minDurationMs && inEnd();
    return { ...state, phase: done ? 'COMPLETED' : state.phase, elapsedMotionMs: elapsed, lostMs: 0, travel };
  }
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
