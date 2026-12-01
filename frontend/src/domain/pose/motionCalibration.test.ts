import { describe, expect, it } from 'vitest';
import type { RawLandmarkFrame, TargetPoseSpec } from '../content/catalog.types';
import { GREETING_SAMPLES } from './greetingSamples.testdata';
import { deriveMotionSpec, deriveSegmentedMotionSpec, type CalibrationOptions } from './motionCalibration';
import { advanceMotionState, INITIAL_MOTION_STATE } from './motionScorer';
import { FIXTURE_P, mapFrame } from './poseFixtures.testdata';
import { normalizeLandmarks } from './poseMath';

const right = (frame: RawLandmarkFrame): TargetPoseSpec => ({ frame, handedness: 'RIGHT' });
const options = (trackedPointIndex: number): CalibrationOptions => ({
  trackedPointIndex,
  minDisplacementFraction: 0.5,
  directionToleranceCosine: 0.7,
  minDurationMs: 150,
  maxDurationMs: 1500,
});
const derive = (sign: keyof typeof GREETING_SAMPLES, take: number, index: number) => {
  const { start, end } = GREETING_SAMPLES[sign][take];
  return deriveMotionSpec(right(start), right(end), options(index));
};
/** Cosine between the derived image-plane direction and a unit direction. */
const along = (d: { dx: number; dy: number }, [x, y]: [number, number]) => (d.dx * x + d.dy * y) / Math.hypot(d.dx, d.dy);

describe('deriveMotionSpec — from a start and an end capture', () => {
  it('Hello: the flat hand moves out to the signer’s right, about one palm length', () => {
    for (const take of [0, 1]) {
      const spec = derive('hello', take, 8);
      // Unmirrored camera image: the signer's right is the image's left (negative x).
      expect(along(spec.expectedDisplacement, [-1, 0])).toBeGreaterThan(0.85);
      const length = Math.hypot(spec.expectedDisplacement.dx, spec.expectedDisplacement.dy);
      expect(length).toBeGreaterThan(0.8);
      expect(length).toBeLessThan(1.4);
      expect(spec.minDisplacementPalmUnits).toBeCloseTo(length * 0.5, 8);
    }
  });

  it.each([
    ['understand', 8, [0, -1]], // the index finger flicks up
    ['no', 8, [0, 1]], // index and middle close down onto the thumb
  ] as const)('%s: the tracked fingertip moves the expected way in both takes', (sign, index, direction) => {
    for (const take of [0, 1]) expect(along(derive(sign, take, index).expectedDisplacement, [...direction])).toBeGreaterThan(0.85);
  });

  it('Yes: the middle fingertip drops when the fist folds at the wrist (takes 5 and 6)', () => {
    for (const take of [1, 2]) expect(along(derive('yes', take, 12).expectedDisplacement, [0, 1])).toBeGreaterThan(0.85);
  });

  it('keeps the captures as the start and end keyframes and the given limits, and the motion scorer accepts the result', () => {
    const { start, end } = GREETING_SAMPLES.hello[0];
    const spec = deriveMotionSpec(right(start), right(end), options(8));
    expect(spec).toMatchObject({
      startPose: right(start),
      endPose: right(end),
      trackedPointIndex: 8,
      directionToleranceCosine: 0.7,
      minDurationMs: 150,
      maxDurationMs: 1500,
    });
    expect(spec.expectedDisplacement.dz).toBe(0); // depth from one webcam is too noisy to require
    expect(() => advanceMotionState(INITIAL_MOTION_STATE, null, null, null, 0, spec)).not.toThrow();
  });

  it('gives a left-hand capture the same canonical direction (mirrored once)', () => {
    const { start, end } = GREETING_SAMPLES.hello[0];
    const mirror = (f: RawLandmarkFrame): TargetPoseSpec => ({
      frame: { ...f, landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })) },
      handedness: 'LEFT',
    });
    const fromRight = deriveMotionSpec(right(start), right(end), options(8)).expectedDisplacement;
    const fromLeft = deriveMotionSpec(mirror(start), mirror(end), options(8)).expectedDisplacement;
    expect(fromLeft.dx).toBeCloseTo(fromRight.dx, 8);
    expect(fromLeft.dy).toBeCloseTo(fromRight.dy, 8);
  });

  it('refuses captures that barely move, and invalid limits', () => {
    const { start, end } = GREETING_SAMPLES.hello[0];
    const err = new RangeError('INVALID_CALIBRATION');
    expect(() => deriveMotionSpec(right(start), right(start), options(8))).toThrow(err);
    expect(() => deriveMotionSpec(right(start), right(end), options(21))).toThrow(err);
    for (const bad of [
      { minDisplacementFraction: 0 },
      { minDisplacementFraction: 1.5 },
      { directionToleranceCosine: 0 },
      { minDurationMs: 0 },
      { minDurationMs: 2000 },
    ]) {
      expect(() => deriveMotionSpec(right(start), right(end), { ...options(8), ...bad })).toThrow(err);
    }
  });
});

describe('deriveSegmentedMotionSpec — from ordered captures: start, each corner, end', () => {
  // SYNTHETIC_TEST_ONLY: the open hand (P) held at the start, the two corners and the end of a Z (wrist tracked).
  const at = (dx: number, dy: number) => right(mapFrame(FIXTURE_P, (p) => ({ ...p, x: p.x + dx, y: p.y + dy })));
  const Z = [at(0, 0), at(0.0625, 0), at(0, 0.0625), at(0.0625, 0.0625)];
  const zOptions = { ...options(0), minDurationMs: 250 };

  it('makes one stroke per pair of captures, keeps the net movement for the arrow, and the scorer passes a Z', () => {
    const spec = deriveSegmentedMotionSpec(Z, zOptions);
    expect(spec).toMatchObject({ startPose: Z[0], endPose: Z[3], trackedPointIndex: 0, directionToleranceCosine: 0.7 });
    expect(spec.expectedDisplacement).toEqual({ dx: 0.5, dy: 0.5, dz: 0 });
    expect(spec.minDisplacementPalmUnits).toBeCloseTo(Math.hypot(0.5, 0.5) * 0.5, 8);
    expect(spec.segments!.map((s) => s.expectedDisplacement)).toEqual([
      { dx: 0.5, dy: 0, dz: 0 },
      { dx: -0.5, dy: 0.5, dz: 0 },
      { dx: 0.5, dy: 0, dz: 0 },
    ]);
    expect(spec.segments![1].minDisplacementPalmUnits).toBeCloseTo(Math.hypot(0.5, 0.5) * 0.5, 8);
    expect(spec.segments!.every((s) => s.directionToleranceCosine === 0.7)).toBe(true);

    const path = [[0, 0], [0, 0], [0, 0], [0.02, 0], [0.04, 0], [0.0625, 0], [0.04, 0.02], [0.02, 0.04], [0, 0.0625], [0.02, 0.0625], [0.04, 0.0625], [0.0625, 0.0625]];
    const end = path.reduce(
      (s, [dx, dy]) => advanceMotionState(s, normalizeLandmarks(at(dx, dy).frame, 'RIGHT'), at(dx, dy).frame, 'RIGHT', 150, spec),
      INITIAL_MOTION_STATE,
    );
    expect(end.phase).toBe('COMPLETED');
  });

  it('refuses fewer than three captures, a stroke too short to see, and mixed hands', () => {
    const err = new RangeError('INVALID_CALIBRATION');
    expect(() => deriveSegmentedMotionSpec(Z.slice(0, 2), zOptions)).toThrow(err);
    expect(() => deriveSegmentedMotionSpec([Z[0], Z[1], Z[1], Z[3]], zOptions)).toThrow(err);
    const leftCorner = { ...Z[1], handedness: 'LEFT' as const };
    expect(() => deriveSegmentedMotionSpec([Z[0], leftCorner, Z[2], Z[3]], zOptions)).toThrow(err);
    expect(() => deriveSegmentedMotionSpec(Z, { ...zOptions, minDisplacementFraction: 0 })).toThrow(err);
  });
});
