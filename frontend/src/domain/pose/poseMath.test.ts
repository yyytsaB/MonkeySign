import { describe, expect, it } from 'vitest';
import type { Landmark } from '../content/catalog.types';
import { normalizeLandmarks, scorePoseSimilarity } from './poseMath';
import { FIXTURE_P, mapFrame } from './poseFixtures.testdata';

const expectPoint = (actual: Landmark, [x, y, z]: [number, number, number]) => {
  expect(actual.x).toBeCloseTo(x, 8);
  expect(actual.y).toBeCloseTo(y, 8);
  expect(actual.z).toBeCloseTo(z, 8);
};

describe('normalizeLandmarks', () => {
  it('centres on the wrist and scales by palm length', () => {
    const pose = normalizeLandmarks(FIXTURE_P, 'RIGHT');
    expect(pose.points).toHaveLength(21);
    expectPoint(pose.points[0], [0, 0, 0]);
    expectPoint(pose.points[9], [0, -1, 0]);
    expectPoint(pose.points[4], [-4, 0, 0]);
  });

  it('derives 20 bone directions and 15 joint angles', () => {
    const pose = normalizeLandmarks(FIXTURE_P, 'RIGHT');
    expect(pose.bones).toHaveLength(20);
    expect(pose.angles).toHaveLength(15);
    pose.bones.slice(0, 4).forEach((bone) => expectPoint(bone, [-1, 0, 0]));
    pose.angles.slice(0, 3).forEach((angle) => expect(angle).toBeCloseTo(0, 8));
    pose.angles.slice(6, 9).forEach((angle) => expect(angle).toBeCloseTo(0, 8));
  });
});

const expectCanonicalP = (pose: ReturnType<typeof normalizeLandmarks>) => {
  expectPoint(pose.points[9], [0, -1, 0]);
  expectPoint(pose.points[4], [-4, 0, 0]);
};

describe('normalizeLandmarks invariance and validity', () => {
  it('ignores where the hand is in the frame', () => {
    const moved = mapFrame(FIXTURE_P, (p) => ({ x: p.x + 0.1, y: p.y - 0.1, z: p.z + 0.05 }));
    expectCanonicalP(normalizeLandmarks(moved, 'RIGHT'));
  });

  it('ignores hand size when scaled about the wrist', () => {
    const half = mapFrame(FIXTURE_P, (p) => ({ x: 0.5 + (p.x - 0.5) * 0.5, y: 0.75 + (p.y - 0.75) * 0.5, z: p.z * 0.5 }));
    expectCanonicalP(normalizeLandmarks(half, 'RIGHT'));
  });

  it('treats the same geometry at a different aspect ratio identically', () => {
    const wide = mapFrame(FIXTURE_P, (p) => ({ ...p, y: 2 * p.y }), { width: 800, height: 400 });
    expectCanonicalP(normalizeLandmarks(wide, 'RIGHT'));
  });

  it.each([
    ['20 points', { ...FIXTURE_P, landmarks: FIXTURE_P.landmarks.slice(0, 20) }],
    ['NaN depth', mapFrame(FIXTURE_P, (p, i) => (i === 7 ? { ...p, z: NaN } : p))],
    ['zero width', { ...FIXTURE_P, width: 0 }],
    ['fractional height', { ...FIXTURE_P, height: 400.5 }],
    ['zero palm length', mapFrame(FIXTURE_P, (p, i) => (i === 9 ? FIXTURE_P.landmarks[0] : p))],
    ['collapsed adjacent bone', mapFrame(FIXTURE_P, (p, i) => (i === 2 ? FIXTURE_P.landmarks[1] : p))],
  ])('rejects %s with INVALID_FRAME', (_, frame) => {
    expect(() => normalizeLandmarks(frame, 'RIGHT')).toThrow(new RangeError('INVALID_FRAME'));
  });

  it('keeps valid negative depth finite', () => {
    const deep = mapFrame(FIXTURE_P, (p, i) => ({ ...p, z: -0.01 * i }));
    const pose = normalizeLandmarks(deep, 'RIGHT');
    expect([...pose.points.flatMap((p) => [p.x, p.y, p.z]), ...pose.angles].every(Number.isFinite)).toBe(true);
  });

  it('does not mutate a frozen input', () => {
    const snapshot = JSON.stringify(FIXTURE_P);
    const frozen = Object.freeze({ ...FIXTURE_P, landmarks: Object.freeze(FIXTURE_P.landmarks.map((p) => Object.freeze({ ...p }))) });
    normalizeLandmarks(frozen, 'RIGHT');
    expect(JSON.stringify(frozen)).toBe(snapshot);
  });
});

describe('normalizeLandmarks handedness', () => {
  const reflected = mapFrame(FIXTURE_P, (p) => ({ ...p, x: 1 - p.x }));

  it('canonicalizes a reflected LEFT hand to right-hand space exactly once', () => {
    expectPoint(normalizeLandmarks(reflected, 'LEFT').points[4], [-4, 0, 0]);
    expectPoint(normalizeLandmarks(reflected, 'RIGHT').points[4], [4, 0, 0]);
  });

  it('leaves y and z untouched when mirroring', () => {
    const tilted = mapFrame(reflected, (p, i) => ({ ...p, z: i === 4 ? 0.125 : 0 }));
    expectPoint(normalizeLandmarks(tilted, 'LEFT').points[4], [-4, 0, 1]);
  });

  it('does not normalize away a 90-degree rotation', () => {
    // Rotate P a quarter turn about the wrist: (dx, dy) -> (-dy, dx).
    const rotated = mapFrame(FIXTURE_P, (p) => ({ x: 0.5 - (p.y - 0.75), y: 0.75 + (p.x - 0.5), z: 0 }));
    const pose = normalizeLandmarks(rotated, 'RIGHT');
    expectPoint(pose.points[9], [1, 0, 0]);
    expectPoint(pose.bones[0], [0, -1, 0]);
  });

  it('rejects unknown handedness', () => {
    expect(() => normalizeLandmarks(FIXTURE_P, 'BOTH' as never)).toThrow(new RangeError('INVALID_HANDEDNESS'));
  });
});

// Thumb points 1-4 reflected about the wrist's vertical line: bones reverse, angles stay 0.
const THUMB_REFLECTED = mapFrame(FIXTURE_P, (p, i) => (i >= 1 && i <= 4 ? { ...p, x: 1 - p.x } : p));

describe('scorePoseSimilarity', () => {
  const reference = normalizeLandmarks(FIXTURE_P, 'RIGHT');

  it('scores identical poses as a perfect pass', () => {
    expect(scorePoseSimilarity(normalizeLandmarks(FIXTURE_P, 'RIGHT'), reference)).toEqual({
      score: 1,
      perFinger: { thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1 },
      passes: true,
    });
  });

  it('exposes a wrong thumb that an average-only threshold would accept', () => {
    const result = scorePoseSimilarity(normalizeLandmarks(THUMB_REFLECTED, 'RIGHT'), reference);
    expect(result.perFinger.thumb).toBeCloseTo(0.3, 8);
    expect([result.perFinger.index, result.perFinger.middle, result.perFinger.ring, result.perFinger.pinky]).toEqual([1, 1, 1, 1]);
    expect(result.score).toBeCloseTo(0.86, 8);
    expect(result.passes).toBe(false);
  });

  it('lets an explicit looser finger guard pass the same pose', () => {
    const live = normalizeLandmarks(THUMB_REFLECTED, 'RIGHT');
    // The reflected thumb tip also lands far from the reference's, so that guard is loosened too.
    expect(scorePoseSimilarity(live, reference, { minimumFingerAgreement: 0.29, shapeDistanceTolerance: 20 }).passes).toBe(true);
  });

  it('treats thresholds as inclusive', () => {
    const live = normalizeLandmarks(FIXTURE_P, 'RIGHT');
    expect(scorePoseSimilarity(live, reference, { passThreshold: 1, minimumFingerAgreement: 1 }).passes).toBe(true);
  });

  it.each([{ passThreshold: 1.01 }, { minimumFingerAgreement: -0.1 }, { passThreshold: NaN }])(
    'rejects invalid config %o',
    (config) => {
      expect(() => scorePoseSimilarity(reference, reference, config)).toThrow(new RangeError('INVALID_SCORING_CONFIG'));
    },
  );

  it.each([
    ['missing bone', { ...reference, bones: reference.bones.slice(1) }],
    ['non-unit bone', { ...reference, bones: [{ x: 2, y: 0, z: 0 }, ...reference.bones.slice(1)] }],
    ['angle above PI', { ...reference, angles: [4, ...reference.angles.slice(1)] }],
    ['off-origin wrist', { ...reference, points: [{ x: 0.1, y: 0, z: 0 }, ...reference.points.slice(1)] }],
  ])('rejects a malformed pose (%s)', (_, pose) => {
    expect(() => scorePoseSimilarity(pose, reference)).toThrow(new RangeError('INVALID_POSE'));
    expect(() => scorePoseSimilarity(reference, pose)).toThrow(new RangeError('INVALID_POSE'));
  });
});

// In-plane turn of P about its wrist by `deg` degrees (image space, z unchanged).
const turned = (deg: number) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return mapFrame(FIXTURE_P, (p) => {
    const [dx, dy] = [p.x - 0.5, p.y - 0.75];
    return { x: 0.5 + dx * c - dy * s, y: 0.75 + dx * s + dy * c, z: 0 };
  });
};

describe('scorePoseSimilarity — palm-relative shape, tilt limit and hand distances', () => {
  const reference = normalizeLandmarks(FIXTURE_P, 'RIGHT');

  it('forgives a whole-hand tilt within the limit: the handshape is compared relative to the palm', () => {
    const result = scorePoseSimilarity(normalizeLandmarks(turned(45), 'RIGHT'), reference);
    expect(result.score).toBeCloseTo(1, 8);
    expect(result.passes).toBe(true);
  });

  it('still rejects a hand turned past the tilt limit, since orientation can change the letter', () => {
    expect(scorePoseSimilarity(normalizeLandmarks(turned(120), 'RIGHT'), reference).passes).toBe(false);
    expect(scorePoseSimilarity(normalizeLandmarks(turned(45), 'RIGHT'), reference, { maxTiltDegrees: 40 }).passes).toBe(false);
  });

  it('rejects a misplaced thumb even when every finger direction nearly agrees (like A vs S)', () => {
    // The whole thumb slides 0.05 up the image (0.4 palm lengths): its joints keep their bends.
    const slid = mapFrame(FIXTURE_P, (p, i) => (i >= 1 && i <= 4 ? { ...p, y: p.y - 0.05 } : p));
    const result = scorePoseSimilarity(normalizeLandmarks(slid, 'RIGHT'), reference);
    expect(result.score).toBeGreaterThan(0.95);
    expect(result.passes).toBe(false);
    expect(scorePoseSimilarity(normalizeLandmarks(slid, 'RIGHT'), reference, { shapeDistanceTolerance: 0.45 }).passes).toBe(true);
  });

  it.each([{ maxTiltDegrees: 181 }, { maxTiltDegrees: -1 }, { shapeDistanceTolerance: -0.1 }, { shapeDistanceTolerance: NaN }])(
    'rejects invalid tilt or hand distance config %o',
    (config) => {
      expect(() => scorePoseSimilarity(reference, reference, config)).toThrow(new RangeError('INVALID_SCORING_CONFIG'));
    },
  );
});
