import type { HandednessMode, Landmark, RawLandmarkFrame } from '../content/catalog.types';

export interface NormalizedPose {
  points: readonly Landmark[]; // 21; wrist origin, palm length 1
  bones: readonly Landmark[]; // 20 unit vectors, finger-major order
  angles: readonly number[]; // 15 radians in [0, PI], finger-major order
}

/** Five ordered chains: thumb, index, middle, ring, pinky. */
export const FINGER_CHAINS = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [0, 9, 10, 11, 12],
  [0, 13, 14, 15, 16],
  [0, 17, 18, 19, 20],
] as const;

const sub = (a: Landmark, b: Landmark): Landmark => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const length = (v: Landmark) => Math.hypot(v.x, v.y, v.z);
const dot = (a: Landmark, b: Landmark) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Angle between unit vectors, exact at the parallel / antiparallel endpoints. */
function angleBetween(a: Landmark, b: Landmark): number {
  const cos = Math.min(1, Math.max(-1, dot(a, b)));
  if (cos === 1) return 0;
  if (cos === -1) return Math.PI;
  return Math.acos(cos);
}

const EPSILON = 1e-8;
const isPositiveInteger = (n: number) => Number.isInteger(n) && n > 0;

/** Structural check on a raw frame: 21 finite points and positive integer dimensions. */
export const isUsableFrame = (raw: RawLandmarkFrame): boolean =>
  Array.isArray(raw?.landmarks) &&
  raw.landmarks.length === 21 &&
  isPositiveInteger(raw.width) &&
  isPositiveInteger(raw.height) &&
  raw.landmarks.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.z));

/** Image-normalized (x, y, z) to common width units: (x, y * height / width, z). */
export const toCommonUnits = (raw: RawLandmarkFrame): Landmark[] =>
  raw.landmarks.map((p) => ({ x: p.x, y: (p.y * raw.height) / raw.width, z: p.z }));

export function normalizeLandmarks(raw: RawLandmarkFrame, handedness: HandednessMode): NormalizedPose {
  if (handedness !== 'RIGHT' && handedness !== 'LEFT') throw new RangeError('INVALID_HANDEDNESS');
  if (!isUsableFrame(raw)) throw new RangeError('INVALID_FRAME');
  const q = toCommonUnits(raw);
  const wrist = q[0];
  const palm = length(sub(q[9], wrist));
  const collapsed = FINGER_CHAINS.some((chain) => chain.slice(1).some((end, i) => length(sub(q[end], q[chain[i]])) <= EPSILON));
  if (palm <= EPSILON || collapsed) throw new RangeError('INVALID_FRAME');
  // LEFT hands are mirrored once into canonical right-hand space; orientation is kept.
  const mirror = handedness === 'LEFT' ? -1 : 1;
  const points = q.map((p) => {
    const c = sub(p, wrist);
    return { x: (mirror * c.x) / palm, y: c.y / palm, z: c.z / palm };
  });

  const bones: Landmark[] = [];
  const angles: number[] = [];
  for (const chain of FINGER_CHAINS) {
    const chainBones = chain.slice(1).map((end, i) => {
      const v = sub(points[end], points[chain[i]]);
      const len = length(v);
      return { x: v.x / len, y: v.y / len, z: v.z / len };
    });
    bones.push(...chainBones);
    for (let i = 0; i < 3; i++) angles.push(angleBetween(chainBones[i], chainBones[i + 1]));
  }
  return { points, bones, angles };
}

export type Finger = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
const FINGERS: readonly Finger[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

export interface ScoringConfig {
  passThreshold?: number; // default .85
  minimumFingerAgreement?: number; // default .75
  /** Largest whole-hand tilt between live and reference palms that is forgiven, in degrees. Default 90. */
  maxTiltDegrees?: number;
  /**
   * Largest change in any HAND_DISTANCES pair versus the reference, each distance measured in lengths
   * of the two fingers it joins. Default .15.
   */
  shapeDistanceTolerance?: number;
}

export interface PoseScoreResult {
  score: number;
  perFinger: Readonly<Record<Finger, number>>;
  passes: boolean;
}

const inUnitRange = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
const isFinitePoint = (p: Landmark) => Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.z);

/** Shape/finite/unit checks for a NormalizedPose (shared with the motion scorer). */
export function isValidPose(pose: NormalizedPose): boolean {
  const { points, bones, angles } = pose ?? {};
  if (!Array.isArray(points) || !Array.isArray(bones) || !Array.isArray(angles)) return false;
  if (points.length !== 21 || bones.length !== 20 || angles.length !== 15) return false;
  if (!points.every(isFinitePoint) || !bones.every(isFinitePoint)) return false;
  if (!angles.every((a) => Number.isFinite(a) && a >= 0 && a <= Math.PI)) return false;
  return (
    length(points[0]) <= EPSILON &&
    Math.abs(length(points[9]) - 1) <= EPSILON &&
    bones.every((b) => Math.abs(length(b) - 1) <= EPSILON)
  );
}

/** Cosine of two unit vectors, exact for identical or opposite directions. */
function unitCosine(a: Landmark, b: Landmark): number {
  if (a.x === b.x && a.y === b.y && a.z === b.z) return 1;
  if (a.x === -b.x && a.y === -b.y && a.z === -b.z) return -1;
  return Math.min(1, Math.max(-1, dot(a, b)));
}

/**
 * Point pairs whose distances pin down where the thumb rests (beside, across or under the fingers)
 * and how far fingertips spread or curl: what separates A/M/N/S, R/U/V and I/Y. Distances need no
 * axes, so they stay reliable for side-on letters whose palm axes depend on poorly estimated depth.
 * Each is measured in lengths of the two fingers it joins, so foreshortened fingers and different
 * hand proportions (a learner's hand versus the reference signer's) do not count as a different shape.
 */
const HAND_DISTANCES = [
  [4, 5], [4, 9], [4, 13], [4, 17], [4, 6], [4, 10], [4, 14], [4, 18], [4, 7], [4, 11], [4, 8], [4, 12], [4, 16], [4, 20],
  [8, 12], [12, 16], [16, 20],
  [8, 5], [12, 9], [16, 13], [20, 17],
] as const;
const scale = (v: Landmark, k: number): Landmark => ({ x: v.x * k, y: v.y * k, z: v.z * k });
const crossProduct = (a: Landmark, b: Landmark): Landmark => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
type PalmAxes = readonly [Landmark, Landmark, Landmark];

/**
 * The hand's own axes: across the knuckles (index to pinky), up the palm (wrist to middle knuckle),
 * and the palm normal. Null when the knuckles give no usable direction across the palm.
 */
function palmAxes(points: readonly Landmark[]): PalmAxes | null {
  const up = scale(points[9], 1 / length(points[9]));
  const knuckles = sub(points[17], points[5]);
  const across = sub(knuckles, scale(up, dot(knuckles, up)));
  const span = length(across);
  if (span <= EPSILON) return null;
  const a = scale(across, 1 / span);
  return [a, up, crossProduct(up, a)];
}
const toPalm = (v: Landmark, axes: PalmAxes): Landmark => ({ x: dot(v, axes[0]), y: dot(v, axes[1]), z: dot(v, axes[2]) });

/** Rotation angle between two palms' axes, in degrees. */
function tiltBetween(a: PalmAxes, b: PalmAxes): number {
  const cos = (dot(a[0], b[0]) + dot(a[1], b[1]) + dot(a[2], b[2]) - 1) / 2;
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function scorePoseSimilarity(
  live: NormalizedPose,
  reference: NormalizedPose,
  config: ScoringConfig = {},
): PoseScoreResult {
  const passThreshold = config.passThreshold ?? 0.85;
  const minimumFingerAgreement = config.minimumFingerAgreement ?? 0.75;
  const maxTiltDegrees = config.maxTiltDegrees ?? 90;
  const shapeDistanceTolerance = config.shapeDistanceTolerance ?? 0.15;
  const validTilt = Number.isFinite(maxTiltDegrees) && maxTiltDegrees >= 0 && maxTiltDegrees <= 180;
  const validTolerance = Number.isFinite(shapeDistanceTolerance) && shapeDistanceTolerance >= 0;
  if (!inUnitRange(passThreshold) || !inUnitRange(minimumFingerAgreement) || !validTilt || !validTolerance) {
    throw new RangeError('INVALID_SCORING_CONFIG');
  }
  if (!isValidPose(live) || !isValidPose(reference)) throw new RangeError('INVALID_POSE');

  // Finger shape is compared in each hand's own palm axes, so a modest whole-hand tilt is forgiven;
  // the tilt itself is then limited separately, because orientation can distinguish letters (K vs P).
  const liveAxes = palmAxes(live.points);
  const referenceAxes = palmAxes(reference.points);
  if (!liveAxes || !referenceAxes) return { score: 0, perFinger: { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 }, passes: false };
  const liveBones = live.bones.map((b) => toPalm(b, liveAxes));
  const referenceBones = reference.bones.map((b) => toPalm(b, referenceAxes));

  const fingerScores = FINGERS.map((_, f) => {
    const direction = mean([0, 1, 2, 3].map((b) => Math.max(0, unitCosine(liveBones[f * 4 + b], referenceBones[f * 4 + b]))));
    const angle = mean([0, 1, 2].map((a) => 1 - Math.abs(live.angles[f * 3 + a] - reference.angles[f * 3 + a]) / Math.PI));
    return clamp01(0.7 * direction + 0.3 * angle);
  });
  const perFinger = Object.fromEntries(FINGERS.map((name, f) => [name, fingerScores[f]])) as Record<Finger, number>;
  const score = clamp01(mean(fingerScores));
  const fingerOf = (i: number) => Math.floor((i - 1) / 4); // landmarks 1-4 thumb, 5-8 index, ... 17-20 pinky
  const fingerLength = (pose: NormalizedPose, f: number) =>
    FINGER_CHAINS[f].slice(1).reduce<number>((sum, end, k) => sum + length(sub(pose.points[end], pose.points[FINGER_CHAINS[f][k]])), 0);
  const distance = (pose: NormalizedPose, [i, j]: readonly [number, number]) =>
    length(sub(pose.points[i], pose.points[j])) / ((fingerLength(pose, fingerOf(i)) + fingerLength(pose, fingerOf(j))) / 2);
  const shapeInPlace = HAND_DISTANCES.every(
    (pair) => Math.abs(distance(live, pair) - distance(reference, pair)) <= shapeDistanceTolerance,
  );
  return {
    score,
    perFinger,
    passes:
      score >= passThreshold &&
      fingerScores.every((s) => s >= minimumFingerAgreement) &&
      tiltBetween(liveAxes, referenceAxes) <= maxTiltDegrees &&
      shapeInPlace,
  };
}
