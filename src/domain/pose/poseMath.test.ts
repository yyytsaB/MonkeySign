import { describe, expect, it } from 'vitest';
import type { Landmark } from '../content/catalog.types';
import { normalizeLandmarks } from './poseMath';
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
