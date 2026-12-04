import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createPracticeSessionService } from '../../../application/practice/practiceSessionService';
import type { RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { GREETING_SAMPLES, type StartEndSample } from '../../../domain/pose/greetingSamples.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';

// Seam 8 with the shipped catalog: the user's real webcam start/end captures, joined by a straight-line
// movement, are fed through PracticeSessionPort exactly as a camera would deliver them.
const catalog = createCatalogService(createJsonCatalogRepository());
const MOTION_SIGNS = ['hello', 'understand', 'yes', 'no'] as const;
type MotionSign = (typeof MOTION_SIGNS)[number];

const seen = (timestampMs: number, frame: RawLandmarkFrame): PracticeObservation => ({
  timestampMs,
  inferenceMs: 20,
  frame,
  handedness: 'RIGHT',
  luminance: { meanLuminance: 0.6 },
});
const blend = (a: RawLandmarkFrame, b: RawLandmarkFrame, t: number): RawLandmarkFrame => ({
  ...a,
  landmarks: a.landmarks.map((p, i) => ({
    x: p.x + (b.landmarks[i].x - p.x) * t,
    y: p.y + (b.landmarks[i].y - p.y) * t,
    z: p.z + (b.landmarks[i].z - p.z) * t,
  })),
});
/** Settle in the start pose (400 ms; after a pause the first sample only restarts timing), move to the end over `moveMs` in 80 ms samples, then hold the end. */
const signed = ({ start, end }: StartEndSample, fromMs = 0, moveMs = 480): PracticeObservation[] => {
  const steps = moveMs / 80;
  const moveFrom = fromMs + 480;
  return [
    ...[0, 80, 160, 240, 320, 400].map((t) => seen(fromMs + t, start)),
    ...Array.from({ length: steps }, (_, k) => seen(moveFrom + k * 80, blend(start, end, (k + 1) / steps))),
    seen(moveFrom + steps * 80, end),
    seen(moveFrom + (steps + 1) * 80, end),
  ];
};

async function practise(signId: MotionSign, observations: PracticeObservation[], hand: 'RIGHT' | 'LEFT' = 'RIGHT') {
  const queue = [...observations];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 320, height: 240 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => undefined,
  };
  const practice = createPracticeSessionService(catalog, () => tracker);
  practice.open(signId);
  if (hand === 'LEFT') practice.setPracticeHand('LEFT');
  await practice.enableCamera();
  let snapshot = practice.sampleFrame(0);
  while (queue.length) snapshot = practice.sampleFrame(0);
  return { practice, snapshot, queue };
}

describe('greetings scored by motion (shipped catalog, real webcam samples)', () => {
  const signs = catalog.loadFslCatalog().modules.flatMap((m) => m.signs);

  it('makes Hello, Good Morning, Understand, Yes, No and (two-hand) Thank You camera motion signs; the other greetings and phrases stay self-check', () => {
    for (const sign of signs.filter((s) => s.category !== 'ALPHABET')) {
      const motion = [...MOTION_SIGNS, 'good-morning', 'thank-you'].includes(sign.id);
      expect(sign.scoringMode, sign.id).toBe(motion ? 'MOTION_SEQUENCE' : 'SELF_CHECK_VIDEO');
      if (sign.scoringMode === 'MOTION_SEQUENCE') {
        expect(sign.targetMotion).toBeTruthy();
        expect(sign.creditSource.verificationStatus).toBe('PROTOTYPE_SEED');
        expect(sign.fslUsageNote).toContain('Facial expression and head movement are not checked.');
      }
    }
  });

  const takes = MOTION_SIGNS.flatMap((id) => GREETING_SAMPLES[id].map((sample, take) => [id, take + 1, sample] as const));
  // Yes take 1 lifted the forearm, so the fingertips barely dropped: not a Yes. Take 2 is a part fold, which counts since
  // the HCI demo (Dec 3, 2026: Yes was too hard to pass); take 3 is the full fold, back of the hand to the camera.
  const notAYes = (id: string, take: number) => id === 'yes' && take === 1;
  const usable = takes.filter(([id, take]) => !notAYes(id, take));

  it.each(usable)('%s take %i completes its own sign by motion', async (id, _take, sample) => {
    const { snapshot } = await practise(id, signed(sample));
    expect(snapshot).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  it.each(usable)('%s take %i completes none of the other three signs', async (id, _take, sample) => {
    for (const other of MOTION_SIGNS.filter((s) => s !== id)) {
      const { snapshot } = await practise(other, signed(sample));
      expect(snapshot.completed, `${id} as ${other}`).toBe(false);
    }
  });

  it('completes Yes on a part fold (take 2), but not when the forearm lifts instead of the fist folding (take 1)', async () => {
    expect((await practise('yes', signed(GREETING_SAMPLES.yes[1]))).snapshot.completed).toBe(true);
    expect((await practise('yes', signed(GREETING_SAMPLES.yes[0]))).snapshot.completed).toBe(false);
  });

  it.each(usable)('%s take %i completes its own sign signed with the left hand (the mirror image, labelled Left)', async (id, _take, sample) => {
    const mirror = (f: RawLandmarkFrame): RawLandmarkFrame => ({ ...f, landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })) });
    const left = signed({ start: mirror(sample.start), end: mirror(sample.end) }).map((o) => ({ ...o, handedness: 'LEFT' as const }));
    const { snapshot } = await practise(id, left, 'LEFT');
    expect(snapshot).toMatchObject({ mode: 'MOTION', practiceHand: 'LEFT', completed: true });
  });

  it('counts the opposite movement and a too-slow movement as failed tries', async () => {
    const [hello] = GREETING_SAMPLES.hello;
    const backwards = await practise('hello', signed({ start: hello.end, end: hello.start }));
    expect(backwards.snapshot).toMatchObject({ completed: false, failedMotionAttempts: 1 });
    const slow = await practise('hello', signed(hello, 0, 9600)); // over 1.5 s from setting off to the least movement
    // A try that takes over 1.5 s from setting off is counted; Hello's flat hand then starts a fresh try mid-way.
    expect(slow.snapshot.failedMotionAttempts).toBeGreaterThanOrEqual(1);
  });

  it('counts three failed tries but stays on the motion check; the chosen Static Pose Fallback completes on the held start pose', async () => {
    const [hello] = GREETING_SAMPLES.hello;
    const back = { start: hello.end, end: hello.start };
    const { practice, snapshot, queue } = await practise('hello', [0, 1500, 3000].flatMap((t) => signed(back, t)));
    expect(snapshot).toMatchObject({ mode: 'MOTION', completed: false });
    expect(snapshot.failedMotionAttempts).toBeGreaterThanOrEqual(3); // the 1 s pauses between tries also end a try
    practice.useStaticFallback();
    queue.push(...[0, 80, 160, 240, 320, 400, 480].map((t) => seen(4500 + t, hello.start)));
    let held = practice.sampleFrame(0);
    while (queue.length) held = practice.sampleFrame(0);
    expect(held).toMatchObject({ mode: 'STATIC_FALLBACK', fallbackReason: 'MANUAL_TOGGLE', completed: true });
  });

  it('never counts holding the start pose still as a failed try, then completes when the hand moves', async () => {
    const [hello] = GREETING_SAMPLES.hello;
    const still = Array.from({ length: 40 }, (_, k) => seen(k * 80, hello.start)); // over 3 s
    const later = signed(hello, 40 * 80);
    const { snapshot } = await practise('hello', [...still, ...later]);
    expect(snapshot).toMatchObject({ mode: 'MOTION', failedMotionAttempts: 0, completed: true });
  });
});
