import { describe, expect, it } from 'vitest';
import { FIXTURE_E, mapFrame } from '../../../domain/pose/poseFixtures.testdata';
import { guideLegend, motionPath, otherTargetGuide, targetGuide } from './ghostHandGeometry';

// SYNTHETIC_TEST_ONLY: fixture E on a 320x240 source. Wrist (.5, .7), middle base (.5, .6):
// palm = .1 * 240/320 = .075 width units, so one canonical palm unit up is .1 of the image height.
const live = mapFrame(FIXTURE_E, (p) => p, { width: 320, height: 240 });
const canvas = { width: 320, height: 240 };
const near = (actual: { x: number; y: number }, x: number, y: number) => {
  expect(actual.x).toBeCloseTo(x, 9);
  expect(actual.y).toBeCloseTo(y, 9);
};

describe('targetGuide', () => {
  it('anchors canonical target points at the live wrist with the live palm scale', () => {
    const [wrist, up, thumbSide] = targetGuide(
      [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
      ],
      live,
      'RIGHT',
      canvas,
    );
    near(wrist, 160, 168);
    near(up, 160, 144);
    near(thumbSide, 136, 168);
  });

  it('reflects canonical x for a LEFT practice hand', () => {
    near(targetGuide([{ x: -1, y: 0, z: 0 }], live, 'LEFT', canvas)[0], 184, 168);
  });
});

describe('otherTargetGuide', () => {
  // One live palm is 24px across (.075 of 320). The other hand's points are mirrored: it is the opposite hand.
  const points = [
    { x: 0, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
  ];

  it("places the other target hand at its offset from the live main wrist, as the opposite hand", () => {
    const [wrist, thumbSide] = otherTargetGuide(points, { dx: 2, dy: -1 }, live, 'RIGHT', canvas);
    near(wrist, 208, 144);
    near(thumbSide, 232, 144);
  });

  it('mirrors the offset and the hand for a LEFT practice hand', () => {
    const [wrist, thumbSide] = otherTargetGuide(points, { dx: 2, dy: 0 }, live, 'LEFT', canvas);
    near(wrist, 112, 168);
    near(thumbSide, 88, 168);
  });
});

describe('motionPath', () => {
  const spec = { trackedPointIndex: 0, expectedDisplacement: { dx: 1, dy: 0, dz: 0 } };

  it('starts at the tracked live point and points one scaled displacement away', () => {
    const [from, to, ...rest] = motionPath(live, spec, 'RIGHT', canvas);
    near(from, 160, 168);
    near(to, 184, 168);
    expect(rest).toEqual([]);
  });

  it('mirrors horizontal motion for LEFT and scales vertical motion by the aspect ratio', () => {
    near(motionPath(live, spec, 'LEFT', canvas)[1], 136, 168);
    near(motionPath(live, { trackedPointIndex: 9, expectedDisplacement: { dx: 0, dy: -1, dz: 0 } }, 'RIGHT', canvas)[1], 160, 120);
  });

  it('follows each stroke of a multi-stroke movement in turn (a Z), mirrored for LEFT', () => {
    const z = {
      ...spec,
      segments: [
        { expectedDisplacement: { dx: 1, dy: 0, dz: 0 }, minDisplacementPalmUnits: 0.5, directionToleranceCosine: 0.7 },
        { expectedDisplacement: { dx: -1, dy: 1, dz: 0 }, minDisplacementPalmUnits: 0.5, directionToleranceCosine: 0.7 },
        { expectedDisplacement: { dx: 1, dy: 0, dz: 0 }, minDisplacementPalmUnits: 0.5, directionToleranceCosine: 0.7 },
      ],
    };
    const right = motionPath(live, z, 'RIGHT', canvas);
    expect(right).toHaveLength(4);
    [[160, 168], [184, 168], [160, 192], [184, 192]].forEach(([x, y], i) => near(right[i], x, y));
    const left = motionPath(live, z, 'LEFT', canvas);
    [[160, 168], [136, 168], [160, 192], [136, 192]].forEach(([x, y], i) => near(left[i], x, y));
  });

  it('draws a to-and-fro sign as a wave out, back past the start and home, or as one small loop', () => {
    const wave = motionPath(live, { ...spec, toAndFro: { pathPalmUnits: 1.5, pattern: 'SIDE_TO_SIDE' } }, 'RIGHT', canvas);
    [[160, 168], [184, 168], [136, 168], [160, 168]].forEach(([x, y], i) => near(wave[i], x, y));
    const loop = motionPath(live, { ...spec, toAndFro: { pathPalmUnits: 1.5, pattern: 'CIRCLES' } }, 'RIGHT', canvas);
    expect(loop).toHaveLength(5);
    near(loop[4], 160, 168); // the loop closes where it began
  });

  it('draws no arrow for a sign brought in toward the body (depth)', () => {
    expect(motionPath(live, { ...spec, towardBody: { shrinkTo: 0.7 } }, 'RIGHT', canvas)).toHaveLength(1);
  });
});

describe('guideLegend', () => {
  it('describes the static guide strokes', () => {
    expect(guideLegend('STATIC_FALLBACK')).toBe('Guide: dashed line is the target hand, solid line is your hand.');
  });

  it('describes the motion strokes, including the dash-dot tracking line and the arrow', () => {
    expect(guideLegend('MOTION')).toBe(
      'Guide: dashed line is the target hand; your hand is a solid line, or dash-dot while your movement is tracked; the dashed arrow shows the movement to make.',
    );
  });
});
