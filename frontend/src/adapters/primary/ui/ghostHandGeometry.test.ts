import { describe, expect, it } from 'vitest';
import { FIXTURE_E, mapFrame } from '../../../domain/pose/poseFixtures.testdata';
import { guideLegend, motionArrow, targetGuide } from './ghostHandGeometry';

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

describe('motionArrow', () => {
  const spec = { trackedPointIndex: 0, expectedDisplacement: { dx: 1, dy: 0, dz: 0 } };

  it('starts at the tracked live point and points one scaled displacement away', () => {
    const arrow = motionArrow(live, spec, 'RIGHT', canvas);
    near(arrow.from, 160, 168);
    near(arrow.to, 184, 168);
  });

  it('mirrors horizontal motion for LEFT and scales vertical motion by the aspect ratio', () => {
    near(motionArrow(live, spec, 'LEFT', canvas).to, 136, 168);
    near(motionArrow(live, { trackedPointIndex: 9, expectedDisplacement: { dx: 0, dy: -1, dz: 0 } }, 'RIGHT', canvas).to, 160, 120);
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
