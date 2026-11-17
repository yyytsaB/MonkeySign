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
