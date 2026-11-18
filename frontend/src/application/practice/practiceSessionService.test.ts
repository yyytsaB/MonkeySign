import { describe, expect, it } from 'vitest';
import type { HandednessMode, RawLandmarkFrame } from '../../domain/content/catalog.types';
import { FIXTURE_P, mapFrame } from '../../domain/pose/poseFixtures.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../ports/outbound/handTrackerPort';
import { createCatalogService } from '../catalog/catalogService';
import { createPracticeSessionService } from './practiceSessionService';

// SYNTHETIC_TEST_ONLY: fixture P shrunk into the middle of the image so it is fully framed (READY).
const frame = mapFrame(FIXTURE_P, (p) => ({ x: 0.5 + (p.x - 0.5) * 0.6, y: 0.5 + (p.y - 0.5) * 0.6, z: 0 }));
const mirrored = (f: RawLandmarkFrame) => mapFrame(f, (p) => ({ ...p, x: 1 - p.x }));
const base = (id: string) => ({
  id,
  slug: id,
  category: 'ALPHABET',
  fslGloss: id.toUpperCase(),
  filipinoMeaning: `Filipino ${id}`,
  englishMeaning: `English ${id}`,
  fslUsageNote: 'Synthetic.',
  creditSource: { title: 'Synthetic', verificationStatus: 'PROTOTYPE_SEED', url: null, reviewedBy: null, reviewedOn: null },
  referenceMedia: [
    { type: 'VIDEO', src: '/media/demo.webm', description: 'Synthetic demo', captions: { src: '/media/demo.vtt', language: 'en' } },
  ],
});
const catalog = (extraSigns: object[] = []) =>
  createCatalogService({
    readRawCatalog: () => ({
      schemaVersion: 1,
      modules: [
        {
          slug: 'demo',
          titleFilipino: 'Demo',
          titleEnglish: 'Demo',
          notes: [],
          signs: [
            { ...base('static-a'), scoringMode: 'STATIC_POSE', targetPose: { handedness: 'RIGHT', frame } },
            { ...base('wave'), scoringMode: 'SELF_CHECK_VIDEO' },
            ...extraSigns,
          ],
        },
      ],
    }),
  });

/** In-memory tracker: hands out queued observations one per sample, like the DEV fixture. */
function fakeTracker(queue: (PracticeObservation | null)[] = []) {
  const calls = { start: 0, dispose: 0 };
  const tracker: HandTrackerPort = {
    start: async () => (calls.start++, { width: 800, height: 800 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => void calls.dispose++,
  };
  return { tracker, calls, queue };
}
const seen = (timestampMs: number, f: RawLandmarkFrame | null = frame, handedness: HandednessMode | null = 'RIGHT') => ({
  timestampMs,
  inferenceMs: 20,
  frame: f,
  handedness: f ? handedness : null,
  luminance: { meanLuminance: 0.6 },
});
/** Samples until the queue is drained, returning the last snapshot. */
function drain(practice: ReturnType<typeof createPracticeSessionService>, queue: unknown[]) {
  let snapshot = practice.sampleFrame(0);
  while (queue.length) snapshot = practice.sampleFrame(0);
  return snapshot;
}
const STATIC_TIMES = [0, 80, 160, 240, 320, 400];

describe('PracticeSessionPort — opening and camera-free self-check', () => {
  it('opens a static sign at the privacy notice in static mode', () => {
    expect(createPracticeSessionService(catalog(), () => fakeTracker().tracker).open('static-a')).toEqual({
      signId: 'static-a',
      mode: 'STATIC_FALLBACK',
      fallbackReason: 'NONE',
      camera: 'NOTICE',
      cameraEligible: true,
      phase: 'IDLE',
      practiceHand: 'RIGHT',
      handMismatch: false,
      selfRating: null,
      completed: false,
    });
  });

  it('enters self-check directly for SELF_CHECK_VIDEO signs and never offers the camera', () => {
    expect(createPracticeSessionService(catalog(), () => fakeTracker().tracker).open('wave')).toMatchObject({
      mode: 'SELF_CHECK',
      camera: 'STOPPED',
      cameraEligible: false,
    });
  });

  it('reports unknown signs as unavailable', () => {
    expect(createPracticeSessionService(catalog(), () => fakeTracker().tracker).open('missing')).toBeUndefined();
  });

  it('completes a self-reported attempt after switching to self-check', () => {
    const practice = createPracticeSessionService(catalog(), () => fakeTracker().tracker);
    practice.open('static-a');
    expect(practice.switchToSelfCheck()).toMatchObject({ mode: 'SELF_CHECK', camera: 'STOPPED', completed: false });
    expect(practice.rateSelfCheck('NEEDS_PRACTICE')).toMatchObject({ selfRating: 'NEEDS_PRACTICE', completed: true });
  });

  it('retries as a fresh self-check attempt', () => {
    const practice = createPracticeSessionService(catalog(), () => fakeTracker().tracker);
    practice.open('wave');
    practice.rateSelfCheck('PRACTICED');
    expect(practice.retry()).toMatchObject({ mode: 'SELF_CHECK', selfRating: null, completed: false });
  });

  it('refuses to self-rate outside self-check mode', () => {
    const practice = createPracticeSessionService(catalog(), () => fakeTracker().tracker);
    practice.open('static-a');
    expect(() => practice.rateSelfCheck('PRACTICED')).toThrow('NOT_IN_SELF_CHECK');
  });
});

describe('PracticeSessionPort — static camera practice through the M1 pipeline', () => {
  it('holds a framed correct pose for 400ms: MATCHED, then completed', async () => {
    const { tracker, queue } = fakeTracker(STATIC_TIMES.slice(0, 5).map((t) => seen(t)));
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    expect(await practice.enableCamera()).toMatchObject({ camera: 'RUNNING', phase: 'IDLE' });
    expect(drain(practice, queue)).toMatchObject({ phase: 'MATCHED', completed: false });
    queue.push(seen(400));
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true, mode: 'STATIC_FALLBACK' });
  });
});

describe('PracticeSessionPort — static guards and handedness', () => {
  // Thumb turned to point down: the other four fingers still match, so the mean stays high.
  const wrongThumb = mapFrame(frame, (p, i) =>
    i >= 1 && i <= 4 ? { x: frame.landmarks[0].x, y: frame.landmarks[0].y + i * 0.045, z: 0 } : p,
  );

  it('never completes a wrong thumb even when the average score is high', async () => {
    const { tracker, queue } = fakeTracker(STATIC_TIMES.map((t) => seen(t, wrongThumb)));
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(drain(practice, queue)).toMatchObject({ phase: 'ALIGNING', completed: false });
  });

  it('does not score a reflected LEFT hand while RIGHT is selected', async () => {
    const { tracker, queue } = fakeTracker(STATIC_TIMES.map((t) => seen(t, mirrored(frame), 'LEFT')));
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(drain(practice, queue)).toMatchObject({ handMismatch: true, completed: false });
  });

  it('completes the reflected LEFT sequence once LEFT is selected', async () => {
    const { tracker, queue } = fakeTracker(STATIC_TIMES.map((t) => seen(t, mirrored(frame), 'LEFT')));
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(practice.setPracticeHand('LEFT')).toMatchObject({ practiceHand: 'LEFT', phase: 'IDLE' });
    expect(drain(practice, queue)).toMatchObject({ handMismatch: false, phase: 'COMPLETED', completed: true });
  });
});
