import { describe, expect, it } from 'vitest';
import type { HandednessMode, RawLandmarkFrame } from '../../domain/content/catalog.types';
import { FIXTURE_P, mapFrame } from '../../domain/pose/poseFixtures.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../ports/outbound/handTrackerPort';
import { createCatalogService } from '../catalog/catalogService';
import { createPracticeSessionService } from './practiceSessionService';

// SYNTHETIC_TEST_ONLY: two open hands (fixture P, palm .075) side by side, moving apart. Not a real FSL sign.
const frame = mapFrame(FIXTURE_P, (p) => ({ x: 0.5 + (p.x - 0.5) * 0.6, y: 0.5 + (p.y - 0.5) * 0.6, z: 0 }));
const PALM = 0.075;
const moved = (f: RawLandmarkFrame, dx: number, dy = 0) => mapFrame(f, (p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
const mirrored = (f: RawLandmarkFrame) => mapFrame(f, (p) => ({ ...p, x: 1 - p.x }));
const THUMB_ACROSS = mapFrame(frame, (p, i) => (i >= 1 && i <= 4 ? { ...p, x: 1 - p.x } : p));

/** Right hand leads (wrist x .35); the left hand starts 4 palms to its side and ends 5 palms away. */
const MAIN_START = moved(frame, -0.15);
const MAIN_END = moved(MAIN_START, PALM);
const OTHER_START = moved(mirrored(frame), 0.15);
const OTHER_END = moved(OTHER_START, 2 * PALM);

const base = (id: string) => ({
  id,
  slug: id,
  category: 'COMMON_PHRASES',
  fslGloss: id.toUpperCase(),
  filipinoMeaning: `Filipino ${id}`,
  englishMeaning: `English ${id}`,
  fslUsageNote: 'Synthetic.',
  creditSource: { title: 'Synthetic', verificationStatus: 'PROTOTYPE_SEED', url: null, reviewedBy: null, reviewedOn: null },
  referenceMedia: [
    { type: 'VIDEO', src: '/media/demo.webm', description: 'Synthetic demo', captions: { src: '/media/demo.vtt', language: 'en' } },
  ],
});
const OTHER_HAND = {
  startPose: { handedness: 'LEFT', frame: mirrored(frame) },
  endPose: { handedness: 'LEFT', frame: mirrored(frame) },
  startOffset: { dx: 4, dy: 0 },
  endOffset: { dx: 5, dy: 0 },
  offsetTolerancePalmUnits: 0.5,
};
const catalog = createCatalogService({
  readRawCatalog: () => ({
    schemaVersion: 1,
    modules: [
      {
        slug: 'demo',
        titleFilipino: 'Demo',
        titleEnglish: 'Demo',
        notes: [],
        signs: [
          {
            ...base('two-hands'),
            scoringMode: 'MOTION_SEQUENCE',
            targetPose: { handedness: 'RIGHT', frame },
            targetMotion: {
              startPose: { handedness: 'RIGHT', frame },
              endPose: { handedness: 'RIGHT', frame },
              trackedPointIndex: 0,
              expectedDisplacement: { dx: 1, dy: 0, dz: 0 },
              minDisplacementPalmUnits: 0.8,
              directionToleranceCosine: 0.9,
              minDurationMs: 250,
              maxDurationMs: 1500,
            },
            otherHand: OTHER_HAND,
          },
          { ...base('one-hand'), category: 'ALPHABET', scoringMode: 'STATIC_POSE', targetPose: { handedness: 'RIGHT', frame } },
        ],
      },
    ],
  }),
});

type Hand = [RawLandmarkFrame, HandednessMode];
/** What a two-hand tracker reports: every hand (the other one first, as the detector may), the first as `frame`. */
const seen = (timestampMs: number, ...hands: Hand[]): PracticeObservation => ({
  timestampMs,
  inferenceMs: 20,
  frame: hands[0]?.[0] ?? null,
  handedness: hands[0]?.[1] ?? null,
  luminance: { meanLuminance: 0.6 },
  hands: hands.map(([f, handedness]) => ({ frame: f, handedness })),
});
const R = (f: RawLandmarkFrame): Hand => [f, 'RIGHT'];
const L = (f: RawLandmarkFrame): Hand => [f, 'LEFT'];
const settle = (t: number, ...hands: Hand[]) => [0, 125, 250].map((d) => seen(t + d, ...hands));
/** Both hands in place, the right hand moves a full palm while the left moves out to its end place. */
const signed = (main = R, other = L, flip: (f: RawLandmarkFrame) => RawLandmarkFrame = (f) => f) => [
  ...settle(0, other(flip(OTHER_START)), main(flip(MAIN_START))),
  seen(400, other(flip(moved(OTHER_START, PALM))), main(flip(moved(MAIN_START, PALM / 2)))),
  seen(550, other(flip(OTHER_END)), main(flip(MAIN_END))),
];

function fakeTracker(queue: PracticeObservation[]) {
  const maxHands: number[] = [];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 800, height: 800 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => {},
    setMaxHands: (count) => void maxHands.push(count),
  };
  return { tracker, maxHands };
}
async function practise(observations: PracticeObservation[], signId = 'two-hands') {
  const queue = [...observations];
  const fake = fakeTracker(queue);
  const practice = createPracticeSessionService(catalog, () => fake.tracker);
  practice.open(signId);
  await practice.enableCamera();
  const drain = () => {
    let snapshot = practice.sampleFrame(0);
    while (queue.length) snapshot = practice.sampleFrame(0);
    return snapshot;
  };
  return { practice, queue, drain, maxHands: fake.maxHands };
}

describe('PracticeSessionPort — two-hand signs', () => {
  it('both hands in place, moving apart, complete the sign; the guide gets both hands', async () => {
    const { drain } = await practise(signed());
    expect(drain()).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true, latestFrame: MAIN_END, latestOtherFrame: OTHER_END });
  });

  it('one hand only, signed perfectly, never completes, is never a failed try, and asks for both hands', async () => {
    const oneHand = [...settle(0, R(MAIN_START)), seen(400, R(moved(MAIN_START, PALM / 2))), seen(550, R(MAIN_END))];
    const { drain } = await practise(oneHand);
    expect(drain()).toMatchObject({ completed: false, failedMotionAttempts: 0, advice: { code: 'SHOW_BOTH_HANDS', canScore: false } });
  });

  it('the other hand staying in its start place (not moving apart) does not complete', async () => {
    const stayed = [...settle(0, L(OTHER_START), R(MAIN_START)), seen(400, L(OTHER_START), R(moved(MAIN_START, PALM / 2))), seen(550, L(OTHER_START), R(MAIN_END))];
    const { drain } = await practise(stayed);
    expect(drain()).toMatchObject({ phase: 'TRACKING_MOTION', completed: false });
  });

  it('the other hand in the wrong handshape never starts the movement', async () => {
    const wrong = moved(mirrored(THUMB_ACROSS), 0.15);
    const { drain } = await practise([...settle(0, L(wrong), R(MAIN_START)), seen(400, L(wrong), R(MAIN_END))]);
    expect(drain()).toMatchObject({ phase: 'ALIGNING_START', completed: false });
  });

  it('Practice with left hand mirrors both hands', async () => {
    const { practice, drain } = await practise(signed(L, R, mirrored));
    practice.setPracticeHand('LEFT');
    expect(drain()).toMatchObject({ phase: 'COMPLETED', completed: true });
  });

  it('the chosen held-pose fallback needs both end poses in their end places', async () => {
    const hold = (t: number, ...hands: Hand[]) => [0, 80, 160, 240, 320, 400].map((d) => seen(t + d, ...hands));
    const { practice, queue, drain } = await practise([]);
    practice.useStaticFallback();
    queue.push(...hold(0, R(MAIN_END)));
    expect(drain()).toMatchObject({ mode: 'STATIC_FALLBACK', completed: false });
    queue.push(...hold(600, L(OTHER_START), R(MAIN_END)));
    expect(drain()).toMatchObject({ completed: false });
    queue.push(...hold(1200, L(OTHER_END), R(MAIN_END)));
    expect(drain()).toMatchObject({ mode: 'STATIC_FALLBACK', completed: true });
  });

  it('asks the tracker for two hands only while the two-hand sign is open', async () => {
    const { practice, maxHands } = await practise([]);
    expect(maxHands.at(-1)).toBe(2);
    practice.continueWith('one-hand');
    expect(maxHands.at(-1)).toBe(1);
  });

  it('a one-hand sign never asks the tracker for two hands', async () => {
    const { maxHands } = await practise([], 'one-hand');
    expect(maxHands).not.toContain(2);
  });
});
