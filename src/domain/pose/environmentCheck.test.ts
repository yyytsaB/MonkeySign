import { describe, expect, it } from 'vitest';
import { evaluateFrameQuality } from './environmentCheck';
import { FIXTURE_E, mapFrame } from './poseFixtures.testdata';

const READY = { code: 'READY', canScore: true, tip: 'Ready to practice.' };
const LOW_LIGHT = { code: 'LOW_LIGHT', canScore: false, tip: 'Move to a brighter area.' };
const NO_HAND = { code: 'NO_HAND', canScore: false, tip: 'Place one hand in view.' };
const INVALID = {
  code: 'INVALID_INPUT',
  canScore: false,
  tip: 'Camera data is unavailable. Try again or switch to Self-Check Mode.',
};
const broken = mapFrame(FIXTURE_E, (p, i) => (i === 3 ? { ...p, x: NaN } : p));

describe('evaluateFrameQuality light and presence', () => {
  it('is ready for a well-lit, framed hand', () => {
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, FIXTURE_E)).toEqual(READY);
  });

  it('flags low light below .20 and allows exactly .20', () => {
    expect(evaluateFrameQuality({ meanLuminance: 0.19 }, FIXTURE_E)).toEqual(LOW_LIGHT);
    expect(evaluateFrameQuality({ meanLuminance: 0.2 }, FIXTURE_E)).toEqual(READY);
  });

  it('asks for a hand when none is present', () => {
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, null)).toEqual(NO_HAND);
  });

  it.each([NaN, -0.1, 1.1, Infinity])('returns INVALID_INPUT for luminance %s without throwing', (meanLuminance) => {
    expect(evaluateFrameQuality({ meanLuminance }, FIXTURE_E)).toEqual(INVALID);
  });

  it.each([
    ['nonfinite point', broken],
    ['20 points', { ...FIXTURE_E, landmarks: FIXTURE_E.landmarks.slice(1) }],
    ['zero palm', mapFrame(FIXTURE_E, (p, i) => (i === 9 ? FIXTURE_E.landmarks[0] : p))],
    ['bad dimensions', { ...FIXTURE_E, height: -1 }],
  ])('returns INVALID_INPUT for malformed geometry (%s)', (_, frame) => {
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, frame)).toEqual(INVALID);
  });

  it('ranks invalid geometry above low light, and low light above a missing hand', () => {
    expect(evaluateFrameQuality({ meanLuminance: 0.1 }, broken)).toEqual(INVALID);
    expect(evaluateFrameQuality({ meanLuminance: 0.1 }, null)).toEqual(LOW_LIGHT);
  });

  it('never throws on garbage input', () => {
    expect(evaluateFrameQuality(null as never, undefined as never)).toEqual(INVALID);
  });
});
