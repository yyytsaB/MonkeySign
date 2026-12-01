import { describe, expect, it } from 'vitest';
import type { OtherHandSpec, RawLandmarkFrame } from '../content/catalog.types';
import { checkOtherHand, pickHands } from './otherHand';
import { FIXTURE_P, mapFrame } from './poseFixtures.testdata';

// SYNTHETIC_TEST_ONLY: two open hands (fixture P, palm .125) side by side. Not a real FSL sign.
const shift = (frame: RawLandmarkFrame, dx: number, dy = 0) => mapFrame(frame, (p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
const mirror = (frame: RawLandmarkFrame) => mapFrame(frame, (p) => ({ ...p, x: 1 - p.x }));
const THUMB_ACROSS = mapFrame(FIXTURE_P, (p, i) => (i >= 1 && i <= 4 ? { ...p, x: 1 - p.x } : p));

const MAIN = { frame: shift(FIXTURE_P, -0.15), handedness: 'RIGHT' as const }; // wrist at x .35
const OTHER = { frame: shift(mirror(FIXTURE_P), 0.15), handedness: 'LEFT' as const }; // wrist at x .65: 2.4 palms away

const SPEC: OtherHandSpec = {
  startPose: { frame: mirror(FIXTURE_P), handedness: 'LEFT' },
  endPose: { frame: mirror(FIXTURE_P), handedness: 'LEFT' },
  startOffset: { dx: 2.4, dy: 0 },
  endOffset: { dx: 4, dy: 0 },
  offsetTolerancePalmUnits: 0.5,
};

describe('checkOtherHand', () => {
  it('matches the other hand in its start place with its start handshape', () => {
    expect(checkOtherHand(MAIN, OTHER, SPEC, 'START')).toBe('MATCH');
  });

  it('is in the wrong place at the end until it has moved out to the end offset', () => {
    expect(checkOtherHand(MAIN, OTHER, SPEC, 'END')).toBe('PLACE');
    const apart = { ...OTHER, frame: shift(OTHER.frame, 0.2) }; // 4 palms away
    expect(checkOtherHand(MAIN, apart, SPEC, 'END')).toBe('MATCH');
    expect(checkOtherHand(MAIN, apart, SPEC, 'START')).toBe('PLACE');
  });

  it('measures the place in the main hand palm units, so a nearer camera (bigger hands) still matches', () => {
    const grow = (f: RawLandmarkFrame) => mapFrame(f, (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 1.5, y: 0.5 + (p.y - 0.5) * 1.5 }));
    expect(checkOtherHand({ ...MAIN, frame: grow(MAIN.frame) }, { ...OTHER, frame: grow(OTHER.frame) }, SPEC, 'START')).toBe('MATCH');
  });

  it('a wrong handshape in the right place is SHAPE', () => {
    const wrong = { ...OTHER, frame: shift(mirror(THUMB_ACROSS), 0.15) };
    expect(checkOtherHand(MAIN, wrong, SPEC, 'START')).toBe('SHAPE');
  });

  it('above or below its place is PLACE', () => {
    expect(checkOtherHand(MAIN, { ...OTHER, frame: shift(OTHER.frame, 0, 0.1) }, SPEC, 'START')).toBe('PLACE');
  });

  it('mirrors for Practice with left hand: the left hand leads and the right hand is the other one', () => {
    const leftMain = { frame: mirror(MAIN.frame), handedness: 'LEFT' as const }; // the whole scene mirrored
    const rightOther = { frame: mirror(OTHER.frame), handedness: 'RIGHT' as const };
    expect(checkOtherHand(leftMain, rightOther, SPEC, 'START')).toBe('MATCH');
  });
});

describe('pickHands', () => {
  const right = { frame: FIXTURE_P, handedness: 'RIGHT' as const };
  const left = { frame: mirror(FIXTURE_P), handedness: 'LEFT' as const };

  it('the practice hand leads and the hand with the other label is the other hand, in any order', () => {
    expect(pickHands([left, right], 'RIGHT')).toEqual({ main: right, other: left });
    expect(pickHands([left, right], 'LEFT')).toEqual({ main: left, other: right });
  });

  it('one hand in view has no other hand', () => {
    expect(pickHands([right], 'RIGHT')).toEqual({ main: right, other: null });
    expect(pickHands([left], 'RIGHT')).toEqual({ main: null, other: left });
  });

  it('two hands with the same label, or no label, never count as the other hand', () => {
    expect(pickHands([right, { ...right }], 'RIGHT')).toEqual({ main: right, other: null });
    expect(pickHands([right, { frame: FIXTURE_P, handedness: null }], 'RIGHT')).toEqual({ main: right, other: null });
  });
});
