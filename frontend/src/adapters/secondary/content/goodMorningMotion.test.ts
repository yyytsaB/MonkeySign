import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createPracticeSessionService } from '../../../application/practice/practiceSessionService';
import type { HandednessMode, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { GOOD_MORNING_REFERENCE } from '../../../domain/pose/goodMorningReference.testdata';
import { GOOD_MORNING_TAKES, type StartEndTake } from '../../../domain/pose/goodMorningSamples.testdata';
import { GOOD_WEBCAM_TAKES } from '../../../domain/pose/goodWebcamSamples.testdata';
import { normalizeLandmarks, scorePoseSimilarity } from '../../../domain/pose/poseMath';
import { GREETING_SAMPLES } from '../../../domain/pose/greetingSamples.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';

// Seam 8 with the shipped catalog: the team's real GOOD MORNING captures (three video takes; take 3 is the target),
// joined by a straight-line movement, fed through PracticeSessionPort as a camera would deliver them. A compound sign
// (user request after the HCI demo, Dec 4): GOOD (the thumbs-up) and MORNING (the open hand) are each held in turn.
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
/** GOOD held `holdMs`, a move to MORNING in 480 ms (80 ms samples), then MORNING held `holdMs`. */
const signed = ({ start, end }: StartEndTake, holdMs = 480): PracticeObservation[] => {
  const n = holdMs / 80;
  return [
    ...Array.from({ length: n + 1 }, (_, k) => seen(k * 80, start)),
    ...Array.from({ length: 6 }, (_, k) => seen(holdMs + 80 + k * 80, blend(start, end, (k + 1) / 6))),
    ...Array.from({ length: n + 1 }, (_, k) => seen(holdMs + 560 + k * 80, end)),
  ];
};
/** No hand seen for `ms` (80 ms samples), from `from`. */
const away = (from: number, ms: number): PracticeObservation[] =>
  Array.from({ length: ms / 80 }, (_, k) => ({ timestampMs: from + k * 80, inferenceMs: 20, frame: null, handedness: null, luminance: { meanLuminance: 0.6 } }));
const held = (frame: RawLandmarkFrame, ms = 3200) => Array.from({ length: ms / 80 }, (_, k) => seen(k * 80, frame));

async function practise(signId: string, observations: PracticeObservation[], options: { fallback?: boolean; hand?: HandednessMode; holdDurationMs?: number } = {}) {
  const queue = [...observations];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 480, height: 270 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => undefined,
  };
  const practice = createPracticeSessionService(catalog, () => tracker, { holdDurationMs: options.holdDurationMs });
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
    expect(sign.creditSource).toMatchObject({ verificationStatus: 'REVIEWED', reviewedBy: 'A Deaf FSL signer (MonkeySign team reviewer)', reviewedOn: '2026-12-04' });
    expect(sign.creditSource.title).toContain('camera landmarks: MonkeySign team capture');
    expect(sign.targetMotion?.parts).toEqual(['GOOD', 'MORNING']);
    expect(sign.fslUsageNote).toContain('Camera check, in two parts: hold a thumbs-up in front of your chest (GOOD), then hold your open hand beside your face');
    expect(sign.fslUsageNote).toContain('Facial expression and head movement are not checked.');
  });

  it.each(takes)('take %i, thumbs-up then open hand, completes Good Morning', async (_take, take) => {
    expect(await practise('good-morning', signed(take))).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  it.each(takes)('take %i held on the thumbs-up: GOOD is done and kept, never a match alone, never a failed try', async (_take, take) => {
    expect(await practise('good-morning', held(take.start))).toMatchObject({ phase: 'TRACKING_MOTION', completed: false, failedMotionAttempts: 0, readyToMove: false });
  });

  it('GOOD stays done while the hand drops, rests or wanders for seconds before MORNING', async () => {
    const { start, end } = GOOD_MORNING_TAKES[2];
    const goodThenAway = [...held(start, 480), ...away(480, 3200), ...held(end, 560).map((o) => ({ ...o, timestampMs: o.timestampMs + 3680 }))];
    expect(await practise('good-morning', goodThenAway)).toMatchObject({ completed: true, failedMotionAttempts: 0 });
  });

  it("in a lesson (1.2 s hold) each part is held 1.2 s; the hold bar shows the part's progress, with no Ready-to-move line", async () => {
    const take = GOOD_MORNING_TAKES[2];
    expect(await practise('good-morning', signed(take, 1200), { holdDurationMs: 1200 })).toMatchObject({ completed: true });
    // GOOD held 1.2 s, then MORNING held 720 ms of its 1.2 s (nine 80 ms samples).
    const halfMorning = [...Array.from({ length: 16 }, (_, k) => seen(k * 80, take.start)), ...Array.from({ length: 9 }, (_, k) => seen(1280 + k * 80, take.end))];
    expect(await practise('good-morning', halfMorning, { holdDurationMs: 1200 })).toMatchObject({
      phase: 'TRACKING_MOTION',
      completed: false,
      readyToMove: false,
      holdProgress: 0.6,
    });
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

  it("signed straight through, as the reference signer signs it: done in Practice (0.4 s parts); in a lesson (1.2 s) GOOD waits", async () => {
    expect(await practise('good-morning', reference())).toMatchObject({ completed: true });
    expect(await practise('good-morning', reference(), { holdDurationMs: 1200 })).toMatchObject({ phase: 'ALIGNING_START', completed: false, failedMotionAttempts: 0 });
  });

  it("left-handed: the reference mirrored, the left hand chosen, completes", async () => {
    expect(await practise('good-morning', reference(1880, 400, 'LEFT'), { hand: 'LEFT' })).toMatchObject({ completed: true });
  });

  // A team member's own GOOD from a 320 x 240 laptop webcam (knuckles toward the camera), which never opened GOOD before
  // (user test after the HCI demo, Dec 4): its pinky agreed only 0.66–0.72 with the other takes.
  it.each(GOOD_WEBCAM_TAKES.map((frame, i) => [i + 1, frame] as const))('webcam GOOD take %i, held, is GOOD; MORNING held then completes', async (_n, frame) => {
    const good = Array.from({ length: 7 }, (_, k) => ({ ...seen(k * 80, frame) }));
    expect(await practise('good-morning', good)).toMatchObject({ phase: 'TRACKING_MOTION', failedMotionAttempts: 0 });
    const end = GOOD_MORNING_TAKES[2].end;
    const morning = Array.from({ length: 7 }, (_, k) => seen(560 + k * 80, { ...end, width: frame.width, height: frame.height }));
    expect(await practise('good-morning', [...good, ...morning])).toMatchObject({ completed: true });
  });
});
