import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createPracticeSessionService } from '../../../application/practice/practiceSessionService';
import type { HandednessMode, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { THANK_YOU_ENDS, THANK_YOU_STARTS, type TwoHandTake } from '../../../domain/pose/thankYouSamples.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';

// Seam 8 with the shipped catalog: the team's real two-hand webcam captures of THANK YOU, joined by straight-line
// movements from a held start to a held end, fed through PracticeSessionPort as a two-hand camera would deliver them.
const catalog = createCatalogService(createJsonCatalogRepository());

const mirrored = (f: RawLandmarkFrame): RawLandmarkFrame => ({ ...f, landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })) });
const blend = (a: RawLandmarkFrame, b: RawLandmarkFrame, t: number): RawLandmarkFrame => ({
  ...a,
  landmarks: a.landmarks.map((p, i) => ({
    x: p.x + (b.landmarks[i].x - p.x) * t,
    y: p.y + (b.landmarks[i].y - p.y) * t,
    z: p.z + (b.landmarks[i].z - p.z) * t,
  })),
});
const blendTake = (a: TwoHandTake, b: TwoHandTake, t: number): TwoHandTake => ({ main: blend(a.main, b.main, t), other: blend(a.other, b.other, t) });

type Hand = [RawLandmarkFrame, HandednessMode];
/** Every hand a two-hand tracker reports (the other hand first, as the detector may), the first one as `frame`. */
const seen = (timestampMs: number, ...hands: Hand[]): PracticeObservation => ({
  timestampMs,
  inferenceMs: 20,
  frame: hands[0]?.[0] ?? null,
  handedness: hands[0]?.[1] ?? null,
  luminance: { meanLuminance: 0.6 },
  hands: hands.map(([frame, handedness]) => ({ frame, handedness })),
});
const both = (take: TwoHandTake, left = false): Hand[] =>
  left ? [[mirrored(take.other), 'RIGHT'], [mirrored(take.main), 'LEFT']] : [[take.other, 'LEFT'], [take.main, 'RIGHT']];

/** Settle on the start (400 ms), move to the end in 480 ms (80 ms samples), then hold the end. */
const signed = (start: TwoHandTake, end: TwoHandTake, left = false): PracticeObservation[] => [
  ...[0, 80, 160, 240, 320, 400].map((t) => seen(t, ...both(start, left))),
  ...Array.from({ length: 6 }, (_, k) => seen(480 + k * 80, ...both(blendTake(start, end, (k + 1) / 6), left))),
  seen(1000, ...both(end, left)),
  seen(1080, ...both(end, left)),
];
const held = (take: TwoHandTake, ms = 3200) => Array.from({ length: ms / 80 }, (_, k) => seen(k * 80, ...both(take)));

async function practise(observations: PracticeObservation[], options: { left?: boolean; fallback?: boolean } = {}) {
  const queue = [...observations];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 320, height: 240 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => undefined,
    setMaxHands: () => undefined,
  };
  const practice = createPracticeSessionService(catalog, () => tracker);
  practice.open('thank-you');
  if (options.left) practice.setPracticeHand('LEFT');
  await practice.enableCamera();
  if (options.fallback) practice.useStaticFallback();
  let snapshot = practice.sampleFrame(0);
  while (queue.length) snapshot = practice.sampleFrame(0);
  return snapshot;
}

describe('THANK YOU scored by two-hand motion (shipped catalog, real webcam samples)', () => {
  const pairs = THANK_YOU_STARTS.flatMap((start, s) => THANK_YOU_ENDS.map((end, e) => [s + 1, e + 1, start, end] as const));

  it.each(pairs)('start take %i to end take %i completes Thank You', async (_s, _e, start, end) => {
    expect(await practise(signed(start, end))).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  it('Practice with left hand: the mirrored signing completes', async () => {
    expect(await practise(signed(THANK_YOU_STARTS[1], THANK_YOU_ENDS[1], true), { left: true })).toMatchObject({ completed: true });
  });

  it.each([1, 2, 3])('start take %i held still is never a match and never a failed try', async (take) => {
    expect(await practise(held(THANK_YOU_STARTS[take - 1]))).toMatchObject({ completed: false, failedMotionAttempts: 0 });
  });

  it('the right hand alone, signed from the real takes, never completes and asks for both hands', async () => {
    const [start, end] = [THANK_YOU_STARTS[1], THANK_YOU_ENDS[1]];
    const alone = signed(start, end).map((o) => ({ ...o, frame: o.hands![1].frame, handedness: 'RIGHT' as const, hands: [o.hands![1]] }));
    expect(await practise(alone)).toMatchObject({ completed: false, failedMotionAttempts: 0, advice: { code: 'SHOW_BOTH_HANDS' } });
  });

  it('only one hand moving apart (the other left at its start) does not complete', async () => {
    const [start, end] = [THANK_YOU_STARTS[1], THANK_YOU_ENDS[1]];
    expect(await practise(signed(start, { main: end.main, other: start.other }))).toMatchObject({ completed: false });
    expect(await practise(signed(start, { main: start.main, other: end.other }))).toMatchObject({ completed: false });
  });

  it.each([1, 2, 3])('the chosen held-pose fallback passes end take %i', async (take) => {
    expect(await practise(held(THANK_YOU_ENDS[take - 1], 800), { fallback: true })).toMatchObject({ mode: 'STATIC_FALLBACK', completed: true });
  });

  it.each([1, 2, 3])('the chosen held-pose fallback never passes start take %i (the hands have not moved apart)', async (take) => {
    expect(await practise(held(THANK_YOU_STARTS[take - 1], 800), { fallback: true })).toMatchObject({ completed: false });
  });
});
