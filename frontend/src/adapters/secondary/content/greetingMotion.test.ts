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
/** Hold the start, move to the end over `moveMs` in 80 ms samples, then hold the end. */
const signed = ({ start, end }: StartEndSample, fromMs = 0, moveMs = 480): PracticeObservation[] => {
  const steps = moveMs / 80;
  return [
    seen(fromMs, start),
    seen(fromMs + 80, start),
    ...Array.from({ length: steps }, (_, k) => seen(fromMs + 160 + k * 80, blend(start, end, (k + 1) / steps))),
    seen(fromMs + 160 + steps * 80, end),
    seen(fromMs + 240 + steps * 80, end),
  ];
};

async function practise(signId: MotionSign, observations: PracticeObservation[]) {
  const queue = [...observations];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 320, height: 240 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => undefined,
  };
  const practice = createPracticeSessionService(catalog, () => tracker);
  practice.open(signId);
  await practice.enableCamera();
  let snapshot = practice.sampleFrame(0);
  while (queue.length) snapshot = practice.sampleFrame(0);
  return { practice, snapshot, queue };
}

describe('greetings scored by motion (shipped catalog, real webcam samples)', () => {
  const signs = catalog.loadFslCatalog().modules.flatMap((m) => m.signs);

  it('makes Hello, Understand, Yes and No camera motion signs; the other greetings and phrases stay self-check', () => {
    for (const sign of signs.filter((s) => s.category !== 'ALPHABET')) {
      const motion = (MOTION_SIGNS as readonly string[]).includes(sign.id);
      expect(sign.scoringMode, sign.id).toBe(motion ? 'MOTION_SEQUENCE' : 'SELF_CHECK_VIDEO');
      if (sign.scoringMode === 'MOTION_SEQUENCE') {
        expect(sign.targetMotion).toBeTruthy();
        expect(sign.creditSource.verificationStatus).toBe('PROTOTYPE_SEED');
        expect(sign.fslUsageNote).toContain('Facial expression and head movement are not checked.');
      }
    }
  });

  const takes = MOTION_SIGNS.flatMap((id) => GREETING_SAMPLES[id].map((sample, take) => [id, take + 1, sample] as const));
  // Yes takes 4 and 5 are part folds (take 4: the forearm also lifted); only a full fold, back of the hand to the
  // camera (take 6), matches the Yes end pose. Accepted trade-off: the card tells learners to fold all the way down.
  const partFold = (id: string, take: number) => id === 'yes' && take < 3;
  const usable = takes.filter(([id, take]) => !partFold(id, take));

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

  it('does not complete Yes on a part fold', async () => {
    const { snapshot } = await practise('yes', signed(GREETING_SAMPLES.yes[1]));
    expect(snapshot.completed).toBe(false);
  });

  it('counts the opposite movement and a too-slow movement as failed tries', async () => {
    const [hello] = GREETING_SAMPLES.hello;
    const backwards = await practise('hello', signed({ start: hello.end, end: hello.start }));
    expect(backwards.snapshot).toMatchObject({ completed: false, failedMotionAttempts: 1 });
    const slow = await practise('hello', signed(hello, 0, 4800)); // the least movement is reached only after 1.5 s
    expect(slow.snapshot.completed).toBe(false);
    expect(slow.snapshot.failedMotionAttempts).toBeGreaterThanOrEqual(1); // the still-flat hand starts new tries, which time out too
  });

  it('after three failed tries, switches to Static Pose Fallback, which the held start pose completes', async () => {
    const [hello] = GREETING_SAMPLES.hello;
    const back = { start: hello.end, end: hello.start };
    const tries = [0, 1000, 2000].flatMap((t) => signed(back, t));
    const hold = [0, 80, 160, 240, 320, 400].map((t) => seen(3000 + t, hello.start));
    const { snapshot } = await practise('hello', [...tries, ...hold]);
    expect(snapshot).toMatchObject({ mode: 'STATIC_FALLBACK', fallbackReason: 'THREE_STRIKES', completed: true });
  });
});
