import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createPracticeSessionService } from '../../../application/practice/practiceSessionService';
import type { HandednessMode, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { GOOD_MORNING_REFERENCE } from '../../../domain/pose/goodMorningReference.testdata';
import { GOOD_MORNING_TAKES, type StartEndTake } from '../../../domain/pose/goodMorningSamples.testdata';
import { normalizeLandmarks, scorePoseSimilarity } from '../../../domain/pose/poseMath';
import { GREETING_SAMPLES } from '../../../domain/pose/greetingSamples.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';

// Seam 8 with the shipped catalog: the team's real GOOD MORNING captures (three video takes; take 3 is the target),
// joined by a straight-line movement, fed through PracticeSessionPort as a camera would deliver them.
const catalog = createCatalogService(createJsonCatalogRepository());

const seen = (timestampMs: number, frame: RawLandmarkFrame, handedness: HandednessMode = 'RIGHT'): PracticeObservation => ({
  timestampMs,
  inferenceMs: 20,
  frame,
  handedness,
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

async function practise(signId: string, observations: PracticeObservation[], options: { fallback?: boolean; hand?: HandednessMode } = {}) {
  const queue = [...observations];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 480, height: 270 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => undefined,
  };
  const practice = createPracticeSessionService(catalog, () => tracker);
  practice.open(signId);
  if (options.hand) practice.setPracticeHand(options.hand);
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
    expect(sign.fslUsageNote).toContain('Camera check: hold a thumbs-up still in front of your chest until the camera says Ready');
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

  // The Deaf signer in the reference video (FSL-105), read by the app's own tracker: the sign learners copy.
  const mirror = (f: RawLandmarkFrame): RawLandmarkFrame => ({ ...f, landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })) });
  /** The reference as a camera would deliver it, the thumbs-up at `holdAt` held still for `holdMs` first (none: straight through). */
  const reference = (holdAt?: number, holdMs = 400, hand: HandednessMode = 'RIGHT') => {
    const at = holdAt === undefined ? -1 : GOOD_MORNING_REFERENCE.findIndex((r) => r.t === holdAt);
    const frames = GOOD_MORNING_REFERENCE.flatMap((r, i) =>
      i === at ? Array.from({ length: holdMs / 40 + 1 }, (_, k) => ({ t: r.t + k * 40, frame: r.frame })) : [{ t: r.t + (at >= 0 && i > at ? holdMs : 0), frame: r.frame }],
    );
    return frames.map(({ t, frame }) => seen(t, hand === 'LEFT' ? mirror(frame) : frame, hand));
  };

  it("matches the reference signer's thumbs-up with room to spare (1.68–1.96 s), not on the edge of the pass mark", () => {
    const motion = catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === 'good-morning')!.targetMotion!;
    const starts = [motion.startPose, ...(motion.alternateStartPoses ?? [])].map((p) => normalizeLandmarks(p.frame, p.handedness));
    for (const { t, frame } of GOOD_MORNING_REFERENCE.filter((r) => r.t >= 1680 && r.t <= 1960)) {
      const best = Math.max(...starts.map((start) => scorePoseSimilarity(normalizeLandmarks(frame, 'RIGHT'), start).score));
      expect(best, `${t} ms`).toBeGreaterThanOrEqual(0.9);
    }
  });

  it.each([1720, 1760, 1880])("the reference signer's sign, the thumbs-up at %i ms held still first, completes", async (holdAt) => {
    expect(await practise('good-morning', reference(holdAt))).toMatchObject({ mode: 'MOTION', completed: true });
  });

  it('signed straight through (the thumbs-up never still), it waits for a still start: no try, no failed try', async () => {
    expect(await practise('good-morning', reference())).toMatchObject({ completed: false, failedMotionAttempts: 0 });
  });

  it("left-handed: the reference mirrored, the left hand chosen, completes", async () => {
    expect(await practise('good-morning', reference(1880, 400, 'LEFT'), { hand: 'LEFT' })).toMatchObject({ completed: true });
  });
});
