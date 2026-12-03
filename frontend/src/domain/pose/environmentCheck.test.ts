import { describe, expect, it } from 'vitest';
import { GREETING_SAMPLES } from './greetingSamples.testdata';
import { evaluateFrameQuality, requireBothHands } from './environmentCheck';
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

const CLIPPED = { code: 'HAND_CLIPPED', canScore: false, tip: 'Move your whole hand inside the frame.' };
const TOO_FAR = { code: 'HAND_TOO_FAR', canScore: false, tip: 'Move your hand closer to the camera.' };
const scaleAboutWrist = (k: number) => mapFrame(FIXTURE_E, (p) => ({ x: 0.5 + (p.x - 0.5) * k, y: 0.7 + (p.y - 0.7) * k, z: 0 }));

describe('evaluateFrameQuality framing and distance', () => {
  it.each([0.02, 0.98])('treats a point exactly at the %s margin as clipped', (edge) => {
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, mapFrame(FIXTURE_E, (p, i) => (i === 20 ? { ...p, x: edge } : p)))).toEqual(CLIPPED);
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, mapFrame(FIXTURE_E, (p, i) => (i === 12 ? { ...p, y: edge } : p)))).toEqual(CLIPPED);
  });

  it('flags a hand that is too far away', () => {
    // Synthetic E is wide (knuckles 0.15, palm 0.10 at full size): at a third of its size both are under .06.
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, scaleAboutWrist(0.35))).toEqual(TOO_FAR);
  });

  it('allows a projected palm of exactly .06', () => {
    // E moved to a (.5,.5) wrist, scaled to .6 and turned a quarter so the palm points along +x.
    // Wrist and middle base are pinned to the spec's literal coordinates.
    const sideways = mapFrame(FIXTURE_E, (p, i) => {
      if (i === 0) return { x: 0.5, y: 0.5, z: 0 };
      if (i === 9) return { x: 0.56, y: 0.5, z: 0 };
      return { x: 0.5 - (p.y - 0.7) * 0.6, y: 0.5 + (p.x - 0.5) * 0.6, z: 0 };
    });
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, sideways)).toEqual(READY);
  });

  it('ranks clipping above distance and low light above clipping', () => {
    const farAndClipped = mapFrame(scaleAboutWrist(0.5), (p, i) => (i === 20 ? { ...p, x: 0.99 } : p));
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, farAndClipped)).toEqual(CLIPPED);
    expect(evaluateFrameQuality({ meanLuminance: 0.1 }, farAndClipped)).toEqual(LOW_LIGHT);
  });

  it('does not call a fist folding toward the camera too far: the knuckles stay wide while the palm foreshortens', () => {
    // A team webcam take of YES (a part fold), followed from the upright fist to the fold in 80 ms steps.
    const { start, end } = GREETING_SAMPLES.yes[1];
    const steps = [1, 2, 3, 4, 5, 6].map((k) => ({ ...start, landmarks: start.landmarks.map((q, i) => ({ x: q.x + (end.landmarks[i].x - q.x) * (k / 6), y: q.y + (end.landmarks[i].y - q.y) * (k / 6), z: q.z })) }));
    for (const frame of [start, ...steps, end]) expect(evaluateFrameQuality({ meanLuminance: 0.5 }, frame).code).toBe('READY');
    // The palm alone foreshortened to nothing, knuckles as wide as ever: still near enough.
    const pointing = mapFrame(FIXTURE_E, (q, i) => (i === 9 ? { ...FIXTURE_E.landmarks[0], x: FIXTURE_E.landmarks[0].x + 0.001 } : q));
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, pointing)).toEqual(READY);
  });

  it('measures distance on the image plane, ignoring depth', () => {
    const deep = mapFrame(FIXTURE_E, (p, i) => (i === 9 ? { ...p, z: 0.5 } : p));
    expect(evaluateFrameQuality({ meanLuminance: 0.5 }, deep)).toEqual(READY);
  });
});

describe('requireBothHands (two-hand signs)', () => {
  const BOTH = { code: 'SHOW_BOTH_HANDS', canScore: false, tip: 'Show both hands to the camera.' };

  it('a ready main hand without the other hand asks for both hands', () => {
    expect(requireBothHands(evaluateFrameQuality({ meanLuminance: 0.5 }, FIXTURE_E), false)).toEqual(BOTH);
    expect(requireBothHands(evaluateFrameQuality({ meanLuminance: 0.5 }, null), false)).toEqual(BOTH);
  });

  it('keeps every other advice, and READY once both hands are in view', () => {
    expect(requireBothHands(READY as never, true)).toEqual(READY);
    expect(requireBothHands(LOW_LIGHT as never, false)).toEqual(LOW_LIGHT);
    expect(requireBothHands(INVALID as never, false)).toEqual(INVALID);
  });
});
