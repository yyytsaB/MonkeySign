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
  const intervals: number[] = []; // the start-to-start spacing the service asked for on each sample
  const tracker: HandTrackerPort = {
    start: async () => (calls.start++, { width: 800, height: 800 }),
    sampleFrame: (_nowMs, intervalMs) => (intervals.push(intervalMs), queue.shift() ?? null),
    dispose: () => void calls.dispose++,
  };
  return { tracker, calls, queue, intervals };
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
      cameraFailure: null,
      cameraEligible: true,
      phase: 'IDLE',
      practiceHand: 'RIGHT',
      advice: null,
      detectedHand: null,
      handMismatch: false,
      failedMotionAttempts: 0,
      readyToMove: false,
      selfRating: null,
      completed: false,
      sourceSize: null,
      latestFrame: null,
      slowDevice: false,
      intervalMs: 80,
      holdProgress: 0,
      reading: null,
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

describe('PracticeSessionPort — getting the hand tracker ready while the notice shows', () => {
  it('prepareCamera warms the tracker without starting it; open and enableCamera never warm', async () => {
    let warmed = 0;
    const fake = fakeTracker();
    const practice = createPracticeSessionService(catalog(), () => fake.tracker, { warmUp: () => void warmed++ });
    practice.open('static-a');
    expect(warmed).toBe(0);
    practice.prepareCamera();
    expect(warmed).toBe(1);
    expect(fake.calls.start).toBe(0); // never the camera itself
    await practice.enableCamera();
    expect(warmed).toBe(1);
  });

  it('a failing warm-up is silent, and without one prepareCamera does nothing', () => {
    const failing = createPracticeSessionService(catalog(), () => fakeTracker().tracker, {
      warmUp: () => {
        throw new Error('offline');
      },
    });
    expect(() => failing.prepareCamera()).not.toThrow();
    expect(() => createPracticeSessionService(catalog(), () => fakeTracker().tracker).prepareCamera()).not.toThrow();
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

describe('PracticeSessionPort — the remembered signing hand', () => {
  const remembered = (start: HandednessMode = 'RIGHT') => {
    const writes: HandednessMode[] = [];
    let hand = start;
    return { port: { readHand: () => hand, writeHand: (h: HandednessMode) => void writes.push((hand = h)) }, writes };
  };

  it('starts every attempt with the remembered hand; the right hand without one', async () => {
    const { tracker, queue } = fakeTracker(STATIC_TIMES.map((t) => seen(t, mirrored(frame), 'LEFT')));
    const practice = createPracticeSessionService(catalog(), () => tracker, { hand: remembered('LEFT').port });
    expect(practice.preferredHand()).toBe('LEFT');
    expect(practice.open('static-a')).toMatchObject({ practiceHand: 'LEFT' });
    await practice.enableCamera();
    expect(drain(practice, queue)).toMatchObject({ handMismatch: false, completed: true });
    expect(createPracticeSessionService(catalog(), () => tracker).open('static-a')).toMatchObject({ practiceHand: 'RIGHT' });
  });

  it('remembers a hand changed on a screen, so the next screen starts with it', () => {
    const { port, writes } = remembered();
    const lesson = createPracticeSessionService(catalog(), () => fakeTracker().tracker, { hand: port });
    const finale = createPracticeSessionService(catalog(), () => fakeTracker().tracker, { hand: port });
    lesson.open('static-a');
    lesson.setPracticeHand('LEFT');
    expect(writes).toEqual(['LEFT']);
    expect(finale.open('static-a')).toMatchObject({ practiceHand: 'LEFT' });
  });

  it("the camera notice's answer: remembered, and an open attempt switches to it", () => {
    const { port, writes } = remembered();
    const practice = createPracticeSessionService(catalog(), () => fakeTracker().tracker, { hand: port });
    practice.preferHand('LEFT'); // nothing open yet
    expect(writes).toEqual(['LEFT']);
    practice.open('static-a');
    practice.preferHand('RIGHT');
    expect(writes).toEqual(['LEFT', 'RIGHT']);
    expect(practice.retry()).toMatchObject({ practiceHand: 'RIGHT' });
  });

  it('never remembers a hand when nothing is open to change', () => {
    const { port, writes } = remembered();
    const practice = createPracticeSessionService(catalog(), () => fakeTracker().tracker, { hand: port });
    expect(() => practice.setPracticeHand('LEFT')).toThrow('NO_ACTIVE_PRACTICE');
    expect(writes).toEqual([]);
  });
});

// SYNTHETIC_TEST_ONLY: a motion item (wrist moves one palm length to the learner's right) not in the shipped catalog.
const PALM = 0.075; // palm length of the framed fixture in image-width units
const moved = (f: RawLandmarkFrame, dx: number) => mapFrame(f, (p) => ({ ...p, x: p.x + dx }));
const motionSign = (targetMotion: object | null) => ({
  ...base('motion-a'),
  scoringMode: 'MOTION_SEQUENCE',
  targetPose: { handedness: 'RIGHT', frame },
  targetMotion,
});
const TARGET_MOTION = {
  startPose: { handedness: 'RIGHT', frame },
  endPose: { handedness: 'RIGHT', frame },
  trackedPointIndex: 0,
  expectedDisplacement: { dx: 1, dy: 0, dz: 0 },
  minDisplacementPalmUnits: 0.8,
  directionToleranceCosine: 0.9,
  minDurationMs: 250,
  maxDurationMs: 1500,
};
/** The start pose held from `t` for 250ms: settled, so a try can start (getting into position never counts). */
const settle = (t = 0, f: RawLandmarkFrame = frame, hand: HandednessMode = 'RIGHT') => [seen(t, f, hand), seen(t + 125, f, hand), seen(t + 250, f, hand)];
async function motionPractice(observations: (PracticeObservation | null)[], targetMotion: object | null = TARGET_MOTION) {
  const fake = fakeTracker(observations);
  const practice = createPracticeSessionService(catalog([motionSign(targetMotion)]), () => fake.tracker);
  practice.open('motion-a');
  await practice.enableCamera();
  return { practice, ...fake };
}

describe('PracticeSessionPort — Tier 1 motion verification', () => {
  it('completes start pose -> trajectory -> end pose within the duration window', async () => {
    const { practice, queue } = await motionPractice([...settle(), seen(400, moved(frame, PALM / 2))]);
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', phase: 'TRACKING_MOTION', completed: false });
    queue.push(seen(550, moved(frame, PALM)));
    expect(practice.sampleFrame(0)).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  it('says when the hand has settled and the movement can start', async () => {
    const { practice, queue } = await motionPractice([seen(0)]);
    expect(drain(practice, queue)).toMatchObject({ phase: 'TRACKING_MOTION', readyToMove: false });
    queue.push(seen(125), seen(250));
    expect(drain(practice, queue)).toMatchObject({ readyToMove: true });
    queue.push(seen(400, moved(frame, PALM / 2)));
    expect(drain(practice, queue)).toMatchObject({ readyToMove: false });
  });

  it('completes the mirrored LEFT motion once LEFT is selected', async () => {
    const left = mirrored(frame);
    const { practice, queue } = await motionPractice([
      ...settle(0, left, 'LEFT'),
      seen(400, moved(left, -PALM / 2), 'LEFT'),
      seen(550, moved(left, -PALM), 'LEFT'),
    ]);
    practice.setPracticeHand('LEFT');
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  it('tolerates a brief hand loss inside the loss grace without counting a strike', async () => {
    const { practice, queue } = await motionPractice([
      ...settle(),
      seen(350, moved(frame, PALM / 2)),
      seen(450, null),
      seen(550, moved(frame, PALM)),
    ]);
    expect(drain(practice, queue)).toMatchObject({ failedMotionAttempts: 0, phase: 'COMPLETED', completed: true });
  });
});

describe('PracticeSessionPort — Tier 2 static pose fallback', () => {
  const holdAfter = (startMs: number) => STATIC_TIMES.map((t) => seen(startMs + t));
  // Settled in the start pose, then a full palm the wrong way: one failed motion attempt.
  const strike = (t: number) => [...settle(t), seen(t + 330, moved(frame, -PALM))];

  it('counts failed motion tries without switching by itself; the learner can still choose the fallback and hold', async () => {
    const { practice, queue, calls } = await motionPractice([...strike(0), ...strike(500), ...strike(1000)]);
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', fallbackReason: 'NONE', failedMotionAttempts: 3, completed: false });
    expect(practice.useStaticFallback()).toMatchObject({ mode: 'STATIC_FALLBACK', fallbackReason: 'MANUAL_TOGGLE' });
    queue.push(...holdAfter(1500));
    expect(drain(practice, queue)).toMatchObject({ mode: 'STATIC_FALLBACK', phase: 'COMPLETED', completed: true });
    expect(calls).toEqual({ start: 1, dispose: 0 });
  });

  it('practices an uncalibrated motion sign as static pose from the start', async () => {
    const { practice, queue } = await motionPractice(holdAfter(0), null);
    expect(drain(practice, queue)).toMatchObject({
      mode: 'STATIC_FALLBACK',
      fallbackReason: 'UNCALIBRATED_MOTION',
      completed: true,
    });
  });

  it('switches to static fallback on the manual toggle without restarting the tracker', async () => {
    const { practice, queue, calls } = await motionPractice([seen(0)]);
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', phase: 'TRACKING_MOTION' });
    expect(practice.useStaticFallback()).toMatchObject({ mode: 'STATIC_FALLBACK', fallbackReason: 'MANUAL_TOGGLE', phase: 'IDLE' });
    queue.push(...holdAfter(80));
    expect(drain(practice, queue)).toMatchObject({ mode: 'STATIC_FALLBACK', completed: true });
    expect(calls).toEqual({ start: 1, dispose: 0 });
  });
});

describe('PracticeSessionPort — tracker ownership', () => {
  it('disposes the tracker when switching to self-check and when closing', async () => {
    const first = await motionPractice([]);
    first.practice.switchToSelfCheck();
    expect(first.calls.dispose).toBe(1);
    const second = await motionPractice([]);
    second.practice.close();
    expect(second.calls.dispose).toBe(1);
  });

  it('retries with the camera still running and Tier 1 motion restored', async () => {
    const { practice, queue, calls } = await motionPractice([seen(0)]);
    drain(practice, queue);
    practice.useStaticFallback();
    expect(practice.retry()).toMatchObject({ mode: 'MOTION', fallbackReason: 'NONE', camera: 'RUNNING', phase: 'IDLE' });
    queue.push(...settle(1000), seen(1400, moved(frame, PALM / 2)), seen(1550, moved(frame, PALM)));
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', completed: true });
    expect(calls).toEqual({ start: 1, dispose: 0 });
  });
});

describe('PracticeSessionPort — camera start and guide data', () => {
  it('reports a tracker that cannot start as a failed camera, with self-check still available', async () => {
    const practice = createPracticeSessionService(catalog(), () => {
      throw new Error('UNSUPPORTED');
    });
    practice.open('static-a');
    expect(await practice.enableCamera()).toMatchObject({ camera: 'FAILED' });
    expect(practice.switchToSelfCheck()).toMatchObject({ mode: 'SELF_CHECK' });
  });

  it('exposes the latest observed frame for the guide canvas only', async () => {
    const { tracker, queue } = fakeTracker([seen(0), seen(80, null)]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    expect(practice.open('static-a')).toMatchObject({ latestFrame: null });
    await practice.enableCamera();
    expect(practice.sampleFrame(0)).toMatchObject({ latestFrame: frame });
    expect(drain(practice, queue)).toMatchObject({ latestFrame: null });
  });
});

describe('PracticeSessionPort — camera failures and recovery', () => {
  const failingStart = (message: string) => () => ({ ...fakeTracker().tracker, start: () => Promise.reject(new Error(message)) });

  it('reports the typed reason a tracker failed to start', async () => {
    const practice = createPracticeSessionService(catalog(), failingStart('PERMISSION_DENIED'));
    practice.open('static-a');
    expect(await practice.enableCamera()).toMatchObject({ camera: 'FAILED', cameraFailure: 'PERMISSION_DENIED' });
  });

  it('reports a camera busy in another app as its own reason', async () => {
    const practice = createPracticeSessionService(catalog(), failingStart('CAMERA_BUSY'));
    practice.open('static-a');
    expect(await practice.enableCamera()).toMatchObject({ camera: 'FAILED', cameraFailure: 'CAMERA_BUSY' });
  });

  it('treats an unrecognised start error as unsupported', async () => {
    const practice = createPracticeSessionService(catalog(), failingStart('boom'));
    practice.open('static-a');
    expect(await practice.enableCamera()).toMatchObject({ camera: 'FAILED', cameraFailure: 'UNSUPPORTED' });
  });

  it('stops the tracker and reports a model failure when inference throws', async () => {
    const fake = fakeTracker();
    fake.tracker.sampleFrame = () => {
      throw new Error('inference');
    };
    const practice = createPracticeSessionService(catalog(), () => fake.tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(practice.sampleFrame(0)).toMatchObject({ camera: 'FAILED', cameraFailure: 'MODEL_FAILED' });
    expect(fake.calls.dispose).toBe(1);
  });

  it('tries the camera again with a fresh tracker after a failure', async () => {
    const trackers = [failingStart('NO_CAMERA')(), fakeTracker().tracker];
    const practice = createPracticeSessionService(catalog(), () => trackers.shift() as HandTrackerPort);
    practice.open('static-a');
    await practice.enableCamera();
    expect(await practice.enableCamera()).toMatchObject({ camera: 'RUNNING', cameraFailure: null });
  });

  it('disposes a tracker whose start finishes after practice was closed', async () => {
    let finishStart = () => {};
    const fake = fakeTracker();
    fake.tracker.start = () => new Promise((resolve) => (finishStart = () => resolve({ width: 320, height: 240 })));
    const practice = createPracticeSessionService(catalog(), () => fake.tracker);
    practice.open('static-a');
    const pending = practice.enableCamera();
    practice.close();
    finishStart();
    await expect(pending).resolves.toMatchObject({ signId: 'static-a' });
    expect(fake.calls.dispose).toBeGreaterThanOrEqual(1);
  });
});

describe('PracticeSessionPort — camera source size', () => {
  it('exposes the actual source size reported by the tracker once running', async () => {
    const { tracker } = fakeTracker();
    tracker.start = async () => ({ width: 240, height: 180 });
    const practice = createPracticeSessionService(catalog(), () => tracker);
    expect(practice.open('static-a')).toMatchObject({ sourceSize: null });
    expect(await practice.enableCamera()).toMatchObject({ sourceSize: { width: 240, height: 180 } });
  });
});

describe('PracticeSessionPort — detected hand readout', () => {
  it('reports the hand the tracker detected, and none when no hand is in view', async () => {
    const { tracker, queue } = fakeTracker([seen(0, mirrored(frame), 'LEFT'), seen(80, null)]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    expect(practice.open('static-a')).toMatchObject({ detectedHand: null });
    await practice.enableCamera();
    expect(practice.sampleFrame(0)).toMatchObject({ detectedHand: 'LEFT', practiceHand: 'RIGHT', handMismatch: true });
    expect(drain(practice, queue)).toMatchObject({ detectedHand: null });
  });
});

describe('PracticeSessionPort — frame quality advice', () => {
  it('reports the latest frame quality, null before the first sample', async () => {
    const dark = { ...seen(80), luminance: { meanLuminance: 0.05 } };
    const { tracker, queue } = fakeTracker([seen(0), dark, seen(160, null)]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    expect(practice.open('static-a')).toMatchObject({ advice: null });
    await practice.enableCamera();
    expect(practice.sampleFrame(0)).toMatchObject({ advice: { code: 'READY', canScore: true } });
    expect(practice.sampleFrame(0)).toMatchObject({ advice: { code: 'LOW_LIGHT', tip: 'Move to a brighter area.' } });
    expect(drain(practice, queue)).toMatchObject({ advice: { code: 'NO_HAND' } });
  });
});

describe('PracticeSessionPort — continuing with the next sign (alphabet run)', () => {
  // SYNTHETIC_TEST_ONLY: a second static sign whose thumb points down, so static-a's pose never matches it.
  const thumbDown = mapFrame(frame, (p, i) =>
    i >= 1 && i <= 4 ? { x: frame.landmarks[0].x, y: frame.landmarks[0].y + i * 0.045, z: 0 } : p,
  );
  const withB = () =>
    catalog([{ ...base('static-b'), scoringMode: 'STATIC_POSE', targetPose: { handedness: 'RIGHT', frame: thumbDown } }]);

  it('keeps the running camera, hand and source size while starting a fresh attempt on the next sign', async () => {
    const { tracker, calls, queue } = fakeTracker(STATIC_TIMES.map((t) => seen(t)));
    const practice = createPracticeSessionService(withB(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(drain(practice, queue)).toMatchObject({ signId: 'static-a', completed: true });

    expect(practice.continueWith('static-b')).toMatchObject({
      signId: 'static-b',
      camera: 'RUNNING',
      sourceSize: { width: 800, height: 800 },
      practiceHand: 'RIGHT',
      phase: 'IDLE',
      completed: false,
    });
    expect(calls).toEqual({ start: 1, dispose: 0 });

    queue.push(...STATIC_TIMES.map((t) => seen(1000 + t))); // still signing static-a: no match for B
    expect(drain(practice, queue)).toMatchObject({ signId: 'static-b', completed: false });
    queue.push(...STATIC_TIMES.map((t) => seen(1480 + t, thumbDown))); // continuous timing: no stall
    expect(drain(practice, queue)).toMatchObject({ signId: 'static-b', phase: 'COMPLETED', completed: true });
  });

  it('returns undefined for an unknown sign and keeps the current attempt', async () => {
    const practice = createPracticeSessionService(withB(), () => fakeTracker().tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(practice.continueWith('missing')).toBeUndefined();
    expect(practice.sampleFrame(0)).toMatchObject({ signId: 'static-a', camera: 'RUNNING' });
  });

  it('stops the camera when continuing with a camera-free self-check sign', async () => {
    const { tracker, calls } = fakeTracker();
    const practice = createPracticeSessionService(withB(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(practice.continueWith('wave')).toMatchObject({ signId: 'wave', mode: 'SELF_CHECK', camera: 'STOPPED' });
    expect(calls.dispose).toBe(1);
  });

  it('can keep the camera through a self-check sign (a lesson the learner turned the camera on for)', async () => {
    const { tracker, calls } = fakeTracker();
    const practice = createPracticeSessionService(withB(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(practice.continueWith('wave', { keepCamera: true })).toMatchObject({ signId: 'wave', mode: 'SELF_CHECK', camera: 'STOPPED' });
    expect(calls.dispose).toBe(0);
    expect(practice.continueWith('static-b')).toMatchObject({ signId: 'static-b', camera: 'RUNNING', sourceSize: { width: 800, height: 800 } });
    expect(calls).toEqual({ start: 1, dispose: 0 });
  });
});

describe('PracticeSessionPort — configurable hold duration', () => {
  it('needs the longer hold before completing when one is configured', async () => {
    const times = Array.from({ length: 26 }, (_, i) => i * 80); // 0..2000ms
    const { tracker, queue } = fakeTracker(times.slice(0, 6).map((t) => seen(t)));
    const practice = createPracticeSessionService(catalog(), () => tracker, { holdDurationMs: 2000 });
    practice.open('static-a');
    await practice.enableCamera();
    expect(drain(practice, queue)).toMatchObject({ phase: 'MATCHED', completed: false }); // 400ms is not enough
    queue.push(...times.slice(6, 25).map((t) => seen(t)));
    expect(drain(practice, queue)).toMatchObject({ completed: false });
    queue.push(seen(times[25]));
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true });
  });
});

describe('PracticeSessionPort — continuity: bad observations cannot earn hold time', () => {
  // SYNTHETIC_TEST_ONLY observations that frame quality or handedness must refuse.
  // Synthetic P is very wide across the knuckles: a quarter of its framed size is under .06 both ways.
  const shrunk = mapFrame(frame, (p) => ({ x: 0.5 + (p.x - 0.5) * 0.25, y: 0.5 + (p.y - 0.5) * 0.25, z: 0 }));
  // A frame without a scoreable hand: a miss. Inside the 250 ms jitter grace it pauses the hold; past it, it starts over.
  const UNSCOREABLE: [string, (t: number) => object, string][] = [
    ['low light', (t) => ({ ...seen(t), luminance: { meanLuminance: 0.05 } }), 'LOW_LIGHT'],
    ['no hand', (t) => seen(t, null), 'NO_HAND'],
    ['a clipped hand', (t) => seen(t, moved(frame, 0.45)), 'HAND_CLIPPED'],
    ['a hand too far away', (t) => seen(t, shrunk), 'HAND_TOO_FAR'],
    ['malformed landmarks', (t) => seen(t, { ...frame, landmarks: frame.landmarks.slice(0, 20) }), 'INVALID_INPUT'],
    ['a missing handedness', (t) => ({ ...seen(t), handedness: null }), 'READY'],
    ['the other hand', (t) => seen(t, mirrored(frame), 'LEFT'), 'READY'],
  ];

  it.each(UNSCOREABLE)('%s for one frame pauses the hold (no time earned); past the grace the hold starts over', async (_, bad, code) => {
    // 240 ms held, one bad frame (80 ms: paused, not earned), then 80 ms more: 320 ms, not yet the 400 ms hold.
    const { tracker, queue } = fakeTracker([...[0, 80, 160, 240].map((t) => seen(t)), bad(320) as PracticeObservation, seen(400)]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    const paused = drain(practice, queue);
    expect(paused).toMatchObject({ phase: 'MATCHED', completed: false });
    expect(paused.holdProgress).toBeCloseTo(0.8); // 320 of 400 ms: the bad frame's 80 ms did not count
    queue.push(seen(480));
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true });

    // Bad for 320 ms (over the grace): the hold starts over, then needs its full 400 ms again.
    const longer = fakeTracker([...[0, 80, 160, 240].map((t) => seen(t)), ...[320, 400, 480, 560].map((t) => bad(t) as PracticeObservation)]);
    const again = createPracticeSessionService(catalog(), () => longer.tracker);
    again.open('static-a');
    await again.enableCamera();
    const reset = drain(again, longer.queue);
    expect(reset).toMatchObject({ phase: 'ALIGNING', holdProgress: 0, completed: false });
    expect(reset.advice?.code).toBe(code);
    longer.queue.push(...[640, 720, 800, 880].map((t) => seen(t)));
    expect(drain(again, longer.queue)).toMatchObject({ phase: 'MATCHED', completed: false }); // 320 ms since the reset
    longer.queue.push(seen(960));
    expect(again.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true });
  });

  // A timing discontinuity: nothing can be said about the time in between, so the hold starts over at once.
  const BAD: [string, (t: number) => object, string | null][] = [
    ['a NaN timestamp', () => seen(NaN), null],
    ['a negative timestamp', () => seen(-1), null],
    ['an infinite timestamp', () => seen(Infinity), null],
    ['a timestamp going backwards', () => seen(300), null],
    ['a repeated timestamp', () => seen(320), null],
    ['inference over twice the interval', (t) => ({ ...seen(t), inferenceMs: 161 }), 'READY'],
    ['an invalid inference duration', (t) => ({ ...seen(t), inferenceMs: -1 }), 'READY'],
    ['a start-to-start gap over 2.5x the interval', () => seen(521), 'READY'],
  ];

  it.each(BAD)('%s resets an unfinished hold and the next good sample starts at delta 0', async (_, bad, code) => {
    // 320ms of qualified hold, the bad observation, then 320ms more: only 320ms counts after the reset.
    const after = [0, 80, 160, 240, 320].map((t) => seen(600 + t));
    const { tracker, queue } = fakeTracker([...[0, 80, 160, 240, 320].map((t) => seen(t)), bad(400) as PracticeObservation]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    const reset = drain(practice, queue);
    expect(reset).toMatchObject({ phase: 'IDLE', completed: false });
    if (code) expect(reset.advice?.code).toBe(code);
    queue.push(...after);
    expect(drain(practice, queue)).toMatchObject({ phase: 'MATCHED', completed: false });
    queue.push(seen(1000));
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true });
  });

  it('shows the low-light advice', async () => {
    const { tracker, queue } = fakeTracker([{ ...seen(0), luminance: { meanLuminance: 0.05 } }]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(drain(practice, queue).advice?.tip).toBe('Move to a brighter area.');
  });

  it('still counts a 190ms gap and exactly 160ms of inference (the old fixed 150ms limit would not)', async () => {
    const { tracker, queue } = fakeTracker([seen(0), seen(80), { ...seen(160), inferenceMs: 160 }, seen(350)]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(drain(practice, queue)).toMatchObject({ phase: 'MATCHED', completed: false });
    queue.push(seen(400));
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true });
  });

  it('keeps timing continuity and jitter grace for a READY pose that scores but does not match', async () => {
    const wrongThumb = mapFrame(frame, (p, i) =>
      i >= 1 && i <= 4 ? { x: frame.landmarks[0].x, y: frame.landmarks[0].y + i * 0.045, z: 0 } : p,
    );
    // 240ms matched, one 80ms jitter (grace: kept, not reset), then two more samples complete the 400ms hold.
    const { tracker, queue } = fakeTracker([seen(0), seen(80), seen(160), seen(240), seen(320, wrongThumb), seen(400)]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(drain(practice, queue)).toMatchObject({ phase: 'MATCHED', completed: false });
    queue.push(seen(480));
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true });
  });

  it('survives a malformed record without throwing, hiding its frame from the guide', async () => {
    const { tracker } = fakeTracker([{} as PracticeObservation, seen(0), { ...seen(80), frame: { width: 1 } } as never]);
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'IDLE', latestFrame: null });
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'MATCHED' });
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'IDLE', latestFrame: null });
    expect(practice.sampleFrame(0).advice?.code).toBe('INVALID_INPUT');
  });

  it('never repeats a match once the observation source is exhausted', async () => {
    const { tracker, queue } = fakeTracker(STATIC_TIMES.slice(0, 5).map((t) => seen(t)));
    const practice = createPracticeSessionService(catalog(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    drain(practice, queue);
    for (let i = 0; i < 20; i++) expect(practice.sampleFrame(1000 + i * 80)).toMatchObject({ phase: 'MATCHED', completed: false });
  });
});

describe('PracticeSessionPort — continuity in Tier 1 motion', () => {
  const dark = (t: number) => ({ ...seen(t), luminance: { meanLuminance: 0.05 } });

  it('counts low light lasting past the loss grace as a failed motion attempt', async () => {
    const { practice, queue } = await motionPractice([...settle(), seen(350, moved(frame, PALM / 4)), dark(450), dark(550)]);
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', phase: 'IDLE', failedMotionAttempts: 1, completed: false });
  });

  it.each([
    ['a start-to-start gap over 2.5x the interval', seen(531, moved(frame, PALM / 2))],
    ['inference over twice the interval', { ...seen(410, moved(frame, PALM / 2)), inferenceMs: 161 }],
    ['an invalid timestamp', seen(NaN, moved(frame, PALM / 2))],
  ])('counts %s during a try as a failed attempt, without throwing', async (_, broken) => {
    // Settled, set off (a quarter palm), then the broken record.
    const { practice, queue } = await motionPractice([...settle(), seen(330, moved(frame, PALM / 4)), broken as PracticeObservation]);
    const after = drain(practice, queue);
    expect(after).toMatchObject({ mode: 'MOTION', failedMotionAttempts: 1, completed: false });
    expect(after.phase).not.toBe('TRACKING_MOTION');
  });
});

describe('PracticeSessionPort — slow-device cadence watchdog', () => {
  /** No hand in view, but each detection took `inferenceMs`: feeds the watchdog without earning hold time. */
  const slowEmpty = (count: number, inferenceMs = 101, from = 0) =>
    Array.from({ length: count }, (_, i) => ({ ...seen(from + i * 80, null), inferenceMs }));
  async function staticPractice(observations: PracticeObservation[]) {
    const fake = fakeTracker(observations);
    const practice = createPracticeSessionService(catalog(), () => fake.tracker);
    practice.open('static-a');
    await practice.enableCamera();
    return { practice, ...fake };
  }

  it('keeps the normal 80ms cadence when ten detections average exactly 100ms', async () => {
    const { practice, queue } = await staticPractice(slowEmpty(10, 100));
    expect(drain(practice, queue)).toMatchObject({ slowDevice: false, intervalMs: 80 });
  });

  it('switches to 125ms after ten detections averaging 101ms, and asks the tracker for that spacing', async () => {
    const { practice, queue, intervals } = await staticPractice(slowEmpty(10));
    expect(drain(practice, queue)).toMatchObject({ slowDevice: true, intervalMs: 125, mode: 'STATIC_FALLBACK', fallbackReason: 'NONE' });
    practice.sampleFrame(0);
    expect(intervals.slice(0, 10)).toEqual(Array(10).fill(80));
    expect(intervals.at(-1)).toBe(125);
  });

  it('counts slow detections that broke continuity too', async () => {
    const { practice, queue } = await staticPractice(slowEmpty(10, 300));
    expect(drain(practice, queue)).toMatchObject({ slowDevice: true });
  });

  it('keeps checking the movement on a slow device at the slower cadence; Static Pose Fallback is the learner’s choice', async () => {
    const slow = (t: number, f = frame) => ({ ...seen(t, f), inferenceMs: 101 });
    const { practice, queue, calls } = await motionPractice(Array.from({ length: 10 }, (_, i) => slow(i * 80)));
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', fallbackReason: 'NONE', slowDevice: true, intervalMs: 125, completed: false });
    queue.push(slow(925, moved(frame, PALM / 2)), slow(1050, moved(frame, PALM)));
    expect(drain(practice, queue)).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
    expect(calls).toEqual({ start: 1, dispose: 0 });
  });

  it('uses the slow limits: a 190ms or 312ms gap and 250ms inference still count', async () => {
    const { practice, queue } = await staticPractice(slowEmpty(10));
    drain(practice, queue);
    queue.push(seen(2000), { ...seen(2312), inferenceMs: 250 });
    expect(drain(practice, queue)).toMatchObject({ phase: 'MATCHED', completed: false });
    queue.push(seen(2502)); // 190ms later: 502ms held
    expect(practice.sampleFrame(0)).toMatchObject({ phase: 'COMPLETED', completed: true });
  });

  it.each([
    ['a 313ms gap', [seen(2000), seen(2313), seen(2443), seen(2573), seen(2703)]],
    ['251ms inference', [seen(2000), seen(2125), { ...seen(2250), inferenceMs: 251 }, seen(2375), seen(2500), seen(2625)]],
  ])('still resets on %s at the slow cadence', async (_, after) => {
    const { practice, queue } = await staticPractice(slowEmpty(10));
    drain(practice, queue);
    queue.push(...(after as PracticeObservation[]));
    expect(drain(practice, queue)).toMatchObject({ phase: 'MATCHED', completed: false });
  });

  it('resets the watchdog window on Retry', async () => {
    const { practice, queue } = await staticPractice(slowEmpty(10));
    expect(drain(practice, queue)).toMatchObject({ slowDevice: true });
    expect(practice.retry()).toMatchObject({ slowDevice: false, intervalMs: 80, camera: 'RUNNING' });
    queue.push(...slowEmpty(9, 101, 2000));
    expect(drain(practice, queue)).toMatchObject({ slowDevice: false });
  });

  it('reports static hold progress from 0 to 1', async () => {
    const { practice, queue } = await staticPractice([seen(0), seen(80), seen(160)]);
    expect(drain(practice, queue).holdProgress).toBeCloseTo(0.4);
    queue.push(seen(240), seen(320), seen(400));
    expect(drain(practice, queue)).toMatchObject({ holdProgress: 1, completed: true });
  });
});

describe('PracticeSessionPort — interruptions (hidden page, pagehide, camera track ended)', () => {
  async function running(observations: PracticeObservation[]) {
    const trackers: ReturnType<typeof fakeTracker>[] = [];
    const practice = createPracticeSessionService(catalog(), () => {
      const fake = fakeTracker(trackers.length === 0 ? observations : []);
      trackers.push(fake);
      return fake.tracker;
    });
    practice.open('static-a');
    await practice.enableCamera();
    return { practice, trackers };
  }

  it('stops the camera and resets an unfinished hold; only an explicit Enable resumes, from delta 0', async () => {
    const { practice, trackers } = await running([0, 80, 160, 240, 320].map((t) => seen(t)));
    expect(drain(practice, trackers[0].queue)).toMatchObject({ phase: 'MATCHED', holdProgress: 0.8 });

    expect(practice.interrupt()).toMatchObject({ camera: 'STOPPED', mode: 'STATIC_FALLBACK', phase: 'IDLE', holdProgress: 0, completed: false });
    expect(trackers[0].calls.dispose).toBe(1);
    expect(practice.sampleFrame(0)).toMatchObject({ camera: 'STOPPED', phase: 'IDLE' }); // no tracker: nothing accrues

    expect(await practice.enableCamera()).toMatchObject({ camera: 'RUNNING' });
    expect(trackers).toHaveLength(2);
    // Resumes after a long background pause: the first sample starts at delta 0, so 320ms is not yet a hold.
    trackers[1].queue.push(...[0, 80, 160, 240, 320].map((t) => seen(60_000 + t)));
    expect(drain(practice, trackers[1].queue)).toMatchObject({ phase: 'MATCHED', completed: false });
  });

  it('keeps a completed result latched while stopping the camera', async () => {
    const { practice, trackers } = await running(STATIC_TIMES.map((t) => seen(t)));
    expect(drain(practice, trackers[0].queue)).toMatchObject({ completed: true });
    expect(practice.interrupt()).toMatchObject({ camera: 'STOPPED', phase: 'COMPLETED', completed: true });
    expect(trackers[0].calls.dispose).toBe(1);
  });

  it('keeps the practice hand and restores Tier 1 motion for the next attempt', async () => {
    const { practice, queue, calls } = await motionPractice([seen(0, mirrored(frame), 'LEFT')]);
    practice.setPracticeHand('LEFT');
    practice.useStaticFallback();
    drain(practice, queue);
    expect(practice.interrupt()).toMatchObject({ camera: 'STOPPED', mode: 'MOTION', fallbackReason: 'NONE', practiceHand: 'LEFT' });
    expect(calls.dispose).toBe(1);
  });

  it('disposes a tracker still starting, which then never attaches', async () => {
    const fake = fakeTracker();
    let finishStart = () => {};
    fake.tracker.start = () => new Promise((resolve) => (finishStart = () => resolve({ width: 320, height: 240 })));
    const practice = createPracticeSessionService(catalog(), () => fake.tracker);
    practice.open('static-a');
    const starting = practice.enableCamera();
    expect(practice.interrupt()).toMatchObject({ camera: 'STOPPED' });
    finishStart();
    expect(await starting).toMatchObject({ camera: 'STOPPED' });
    expect(fake.calls.dispose).toBe(2); // once on interrupt, once more when the late start resolved
  });

  it('leaves camera-free self-check and a not-yet-enabled notice untouched', () => {
    const practice = createPracticeSessionService(catalog(), () => fakeTracker().tracker);
    expect(practice.open('static-a')).toMatchObject({ camera: 'NOTICE' });
    expect(practice.interrupt()).toMatchObject({ camera: 'NOTICE' });
    practice.switchToSelfCheck();
    practice.rateSelfCheck('PRACTICED');
    expect(practice.interrupt()).toMatchObject({ mode: 'SELF_CHECK', camera: 'STOPPED', completed: true });
  });

  it('treats a camera track that ended as an interruption, not a model failure', async () => {
    const { practice, trackers } = await running([seen(0)]);
    trackers[0].tracker.sampleFrame = () => {
      throw new Error('TRACK_ENDED');
    };
    expect(practice.sampleFrame(0)).toMatchObject({ camera: 'STOPPED', cameraFailure: null, phase: 'IDLE' });
    expect(trackers[0].calls.dispose).toBe(1);
  });
});

describe('PracticeSessionPort — camera starting state', () => {
  it('reports STARTING while the tracker starts, then RUNNING', async () => {
    const fake = fakeTracker();
    let finishStart = () => {};
    fake.tracker.start = () => new Promise((resolve) => (finishStart = () => resolve({ width: 320, height: 240 })));
    const practice = createPracticeSessionService(catalog(), () => fake.tracker);
    practice.open('static-a');
    const starting = practice.enableCamera();
    expect(practice.sampleFrame(0)).toMatchObject({ camera: 'STARTING', cameraFailure: null });
    finishStart();
    expect(await starting).toMatchObject({ camera: 'RUNNING' });
  });

  it('leaves STARTING for FAILED when the start fails', async () => {
    const fake = fakeTracker();
    fake.tracker.start = () => Promise.reject(new Error('PERMISSION_DENIED'));
    const practice = createPracticeSessionService(catalog(), () => fake.tracker);
    practice.open('static-a');
    expect(await practice.enableCamera()).toMatchObject({ camera: 'FAILED', cameraFailure: 'PERMISSION_DENIED' });
  });
});

describe('PracticeSessionPort — reading any letter (the nickname)', () => {
  // SYNTHETIC_TEST_ONLY: static-b's thumb points down (static-a's pose never matches it); twin shares static-a's pose.
  const thumbDown = mapFrame(frame, (p, i) =>
    i >= 1 && i <= 4 ? { x: frame.landmarks[0].x, y: frame.landmarks[0].y + i * 0.045, z: 0 } : p,
  );
  const letters = () =>
    catalog([
      { ...base('static-b'), scoringMode: 'STATIC_POSE', targetPose: { handedness: 'RIGHT', frame: thumbDown } },
      { ...base('twin'), scoringMode: 'STATIC_POSE', targetPose: { handedness: 'RIGHT', frame } },
    ]);
  const at = (from: number, count: number, f: RawLandmarkFrame | null = frame) =>
    Array.from({ length: count }, (_, i) => seen(from + i * 80, f));

  it('reads whichever letter is held, keeps the camera running, and reads it again only after the hand drops', async () => {
    const { tracker, calls, queue } = fakeTracker(at(0, 6));
    const practice = createPracticeSessionService(letters(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(practice.readLetters(['static-a', 'static-b'])).toMatchObject({ reading: { read: null }, camera: 'RUNNING' });
    expect(drain(practice, queue)).toMatchObject({ reading: { read: ['static-a'] }, completed: false, holdProgress: 1 });
    expect(practice.continueReading()).toMatchObject({ reading: { read: null }, holdProgress: 0 });

    queue.push(...at(480, 12)); // still held: not a second letter
    expect(drain(practice, queue)).toMatchObject({ reading: { read: null }, holdProgress: 0 });
    queue.push(...at(1440, 5, null), ...at(1840, 6)); // dropped for 320 ms, then signed again
    expect(drain(practice, queue)).toMatchObject({ reading: { read: ['static-a'] } });
    queue.push(...at(2320, 6, thumbDown)); // a latched read takes nothing more
    expect(drain(practice, queue)).toMatchObject({ reading: { read: ['static-a'] } });
    practice.continueReading();
    queue.push(...at(2800, 6, thumbDown)); // another letter needs no drop
    expect(drain(practice, queue)).toMatchObject({ reading: { read: ['static-b'] } });
    expect(calls).toEqual({ start: 1, dispose: 0 });
  });

  it('reads letters too close to call together, and only the given letters', async () => {
    const { tracker, queue } = fakeTracker(at(0, 6));
    const practice = createPracticeSessionService(letters(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    practice.readLetters(['twin', 'static-a', 'static-b']);
    expect(drain(practice, queue)).toMatchObject({ reading: { read: ['twin', 'static-a'] } });
    practice.readLetters(['static-b']);
    queue.push(...at(480, 12));
    expect(drain(practice, queue)).toMatchObject({ reading: { read: null } });
  });

  it('keeps reading through a change of hand and a paused camera', async () => {
    const { tracker, queue } = fakeTracker();
    const practice = createPracticeSessionService(letters(), () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    practice.readLetters(['static-a', 'static-b']);
    expect(practice.setPracticeHand('LEFT')).toMatchObject({ practiceHand: 'LEFT', reading: { read: null } });
    queue.push(...Array.from({ length: 6 }, (_, i) => seen(i * 80, mirrored(frame), 'LEFT')));
    expect(drain(practice, queue)).toMatchObject({ reading: { read: ['static-a'] } });
    expect(practice.interrupt()).toMatchObject({ camera: 'STOPPED', reading: { read: null } });
    await practice.enableCamera();
    queue.push(...Array.from({ length: 6 }, (_, i) => seen(1000 + i * 80, mirrored(thumbDown), 'LEFT')));
    expect(drain(practice, queue)).toMatchObject({ reading: { read: ['static-b'] } });
  });

  it('a sign opened afterwards is checked as usual, and continuing needs a reading', async () => {
    const { tracker } = fakeTracker();
    const practice = createPracticeSessionService(letters(), () => tracker);
    expect(practice.open('static-a')).toMatchObject({ reading: null });
    expect(() => practice.continueReading()).toThrow('NOT_READING');
    await practice.enableCamera();
    practice.readLetters(['static-a']);
    expect(practice.continueWith('static-b')).toMatchObject({ reading: null, signId: 'static-b' });
  });
});
