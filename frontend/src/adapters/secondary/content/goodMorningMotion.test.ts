import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createPracticeSessionService } from '../../../application/practice/practiceSessionService';
import type { RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { GOOD_MORNING_TAKES, type StartEndTake } from '../../../domain/pose/goodMorningSamples.testdata';
import { GREETING_SAMPLES } from '../../../domain/pose/greetingSamples.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';

// Seam 8 with the shipped catalog: the team's real GOOD MORNING captures (three video takes; take 3 is the target),
// joined by a straight-line movement, fed through PracticeSessionPort as a camera would deliver them.
const catalog = createCatalogService(createJsonCatalogRepository());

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
/** Settle on the start (400 ms), move to the end in 480 ms (80 ms samples), then hold the end. */
const signed = ({ start, end }: StartEndTake): PracticeObservation[] => [
  ...[0, 80, 160, 240, 320, 400].map((t) => seen(t, start)),
  ...Array.from({ length: 6 }, (_, k) => seen(480 + k * 80, blend(start, end, (k + 1) / 6))),
  seen(1000, end),
  seen(1080, end),
];
const held = (frame: RawLandmarkFrame, ms = 3200) => Array.from({ length: ms / 80 }, (_, k) => seen(k * 80, frame));

async function practise(signId: string, observations: PracticeObservation[], options: { fallback?: boolean } = {}) {
  const queue = [...observations];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 480, height: 270 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => undefined,
  };
  const practice = createPracticeSessionService(catalog, () => tracker);
  practice.open(signId);
  await practice.enableCamera();
  if (options.fallback) practice.useStaticFallback();
  let snapshot = practice.sampleFrame(0);
  while (queue.length) snapshot = practice.sampleFrame(0);
  return snapshot;
}

describe('GOOD MORNING scored by motion (shipped catalog, real team captures)', () => {
  const takes = GOOD_MORNING_TAKES.map((take, i) => [i + 1, take] as const);

  it('is a camera motion sign: video from FSL-105, camera targets from the team, unreviewed, with a camera instruction', () => {
    const sign = catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === 'good-morning')!;
    expect(sign.scoringMode).toBe('MOTION_SEQUENCE');
    expect(sign.otherHand).toBeUndefined();
    expect(sign.referenceMedia[0].src).toBe('/media/prototype/greetings/good-morning.webm');
    expect(sign.creditSource).toMatchObject({ verificationStatus: 'PROTOTYPE_SEED', reviewedBy: null, reviewedOn: null });
    expect(sign.creditSource.title).toContain('camera landmarks: MonkeySign team capture');
    expect(sign.fslUsageNote).toContain('Camera check: start with a thumbs-up');
    expect(sign.fslUsageNote).toContain('Facial expression and head movement are not checked.');
  });

  it.each(takes)('take %i, thumbs-up then open hand, completes Good Morning', async (_take, take) => {
    expect(await practise('good-morning', signed(take))).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  it.each(takes)('take %i held on the thumbs-up is never a match and never a failed try', async (_take, take) => {
    expect(await practise('good-morning', held(take.start))).toMatchObject({ completed: false, failedMotionAttempts: 0 });
  });

  it.each(takes)('take %i signed backwards (open hand closing to a thumbs-up) does not complete', async (_take, take) => {
    expect(await practise('good-morning', signed({ start: take.end, end: take.start }))).toMatchObject({ completed: false });
  });

  it.each(takes)('the chosen held-pose fallback passes end take %i and never the thumbs-up', async (_take, take) => {
    expect(await practise('good-morning', held(take.end, 800), { fallback: true })).toMatchObject({ mode: 'STATIC_FALLBACK', completed: true });
    expect(await practise('good-morning', held(take.start, 800), { fallback: true })).toMatchObject({ completed: false });
  });

  it('Hello and Good Morning do not pass as each other', async () => {
    for (const hello of GREETING_SAMPLES.hello) expect(await practise('good-morning', signed(hello))).toMatchObject({ completed: false });
    for (const take of GOOD_MORNING_TAKES) expect(await practise('hello', signed(take))).toMatchObject({ completed: false });
  });
});
