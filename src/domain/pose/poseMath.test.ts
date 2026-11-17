import { describe, expect, it } from 'vitest';
import type { Landmark } from '../content/catalog.types';
import { normalizeLandmarks } from './poseMath';
import { FIXTURE_P } from './poseFixtures.testdata';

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
