import { describe, expect, it } from 'vitest';
import type { HandednessMode, MotionTrajectorySpec, RawLandmarkFrame } from '../content/catalog.types';
import { advanceMotionState, INITIAL_MOTION_STATE, isReadyToMove, type MotionMachineState } from './motionScorer';
import { normalizeLandmarks } from './poseMath';
import { FIXTURE_P, mapFrame } from './poseFixtures.testdata';

// SYNTHETIC_TEST_ONLY: an open hand (P) sliding sideways. Not a real FSL sign.
const SPEC: MotionTrajectorySpec = {
  startPose: { frame: FIXTURE_P, handedness: 'RIGHT' },
  endPose: { frame: FIXTURE_P, handedness: 'RIGHT' },
  trackedPointIndex: 0,
  expectedDisplacement: { dx: 1, dy: 0, dz: 0 },
  minDisplacementPalmUnits: 0.35,
  directionToleranceCosine: 0.7,
  minDurationMs: 250,
  maxDurationMs: 1500,
};

const shift = (frame: RawLandmarkFrame, dx: number, dy = 0) => mapFrame(frame, (p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
const mirror = (frame: RawLandmarkFrame) => mapFrame(frame, (p) => ({ ...p, x: 1 - p.x }));
const WRONG_THUMB = mapFrame(FIXTURE_P, (p, i) => (i >= 1 && i <= 4 ? { ...p, x: 1 - p.x } : p));

type Step = [RawLandmarkFrame | null, number, HandednessMode?];
const step = (state: MotionMachineState, [frame, deltaMs, hand = 'RIGHT']: Step, spec = SPEC) =>
  frame === null
    ? advanceMotionState(state, null, null, null, deltaMs, spec)
    : advanceMotionState(state, normalizeLandmarks(frame, hand), frame, hand, deltaMs, spec);
const run = (steps: Step[], from = INITIAL_MOTION_STATE, spec = SPEC) => steps.reduce((s, x) => step(s, x, spec), from);

const entered = run([[FIXTURE_P, 66]]);
/** Settled in the start pose: a try can start. */
const tracking = step(entered, [FIXTURE_P, 250]);
/** Set off (0.16 palm in the expected direction), 66ms into a try. */
const moving = step(tracking, [shift(FIXTURE_P, 0.02), 66]);

describe('advanceMotionState keyframes and trajectory', () => {
  it('starts idle with no failures', () => {
    expect(INITIAL_MOTION_STATE).toEqual({
      phase: 'IDLE',
      elapsedMotionMs: 0,
      startOriginCommonUnits: null,
      startPalmScale: null,
      lostMs: 0,
      failedAttempts: 0,
      restMs: 0,
    });
  });

  it('waits in ALIGNING_START until the start pose matches', () => {
    expect(run([[WRONG_THUMB, 66]]).phase).toBe('ALIGNING_START');
  });

  it('begins tracking from the start keyframe and records origin and palm scale', () => {
    expect(entered).toEqual({
      phase: 'TRACKING_MOTION',
      elapsedMotionMs: 0,
      startOriginCommonUnits: { x: 0.5, y: 0.75, z: 0 },
      startPalmScale: 0.125,
      lostMs: 0,
      failedAttempts: 0,
      restMs: 0,
    });
  });

  it('completes after a long-enough move in the expected direction ending on the end pose', () => {
    expect(run([[shift(FIXTURE_P, 0.03), 150], [shift(FIXTURE_P, 0.0625), 150]], tracking).phase).toBe('COMPLETED');
  });

  it('keeps tracking when the move is too fast, too short, or ends on the wrong handshape', () => {
    expect(step(tracking, [shift(FIXTURE_P, 0.0625), 200])).toMatchObject({ phase: 'TRACKING_MOTION', elapsedMotionMs: 200 });
    expect(step(tracking, [shift(FIXTURE_P, 0.03), 300]).phase).toBe('TRACKING_MOTION');
    expect(step(tracking, [shift(WRONG_THUMB, 0.0625), 300]).phase).toBe('TRACKING_MOTION');
  });

  it('accepts a diagonal move inside the direction tolerance but not outside it', () => {
    // cos 45deg = .707 >= .70 passes; cos 46deg-ish fails, so use a steeper diagonal (cos .6).
    expect(step(tracking, [shift(FIXTURE_P, 0.05, 0.05), 300]).phase).toBe('COMPLETED');
    expect(step(tracking, [shift(FIXTURE_P, 0.0375, 0.05), 300]).phase).toBe('TRACKING_MOTION');
  });

  it('mirrors a LEFT hand so its leftward move satisfies the canonical rightward spec', () => {
    const leftStart = mirror(FIXTURE_P);
    const done = run([[leftStart, 66, 'LEFT'], [leftStart, 250, 'LEFT'], [shift(leftStart, -0.0625), 300, 'LEFT']]);
    expect(done.phase).toBe('COMPLETED');
    const wrongWay = run([[leftStart, 66, 'LEFT'], [leftStart, 250, 'LEFT'], [shift(leftStart, 0.0625), 300, 'LEFT']]);
    expect(wrongWay.phase).toBe('ALIGNING_START');
  });

  it('starts the clock only when the hand starts moving: holding the start pose still is never a failed try', () => {
    const held = run([[FIXTURE_P, 1000], [shift(FIXTURE_P, 0.005), 1000], [FIXTURE_P, 1000]], tracking); // 3s, small jitter
    expect(held).toMatchObject({ phase: 'TRACKING_MOTION', elapsedMotionMs: 0, failedAttempts: 0 });
    expect(run([[shift(FIXTURE_P, 0.03), 150], [shift(FIXTURE_P, 0.0625), 150]], held).phase).toBe('COMPLETED');
  });

  it('starts the clock for a slow, steady movement in small steps', () => {
    const steps: Step[] = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07].map((dx) => [shift(FIXTURE_P, dx), 80]); // 0.08 palm a step
    expect(run(steps, tracking)).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
  });

  it('never counts getting into position: the try starts only after the hand has rested in the start pose', () => {
    // Raised up into place (0.24 palm a step, still the start shape), then held, then the real movement.
    const raised = run([[shift(FIXTURE_P, 0, 0.09), 80], [shift(FIXTURE_P, 0, 0.06), 80], [shift(FIXTURE_P, 0, 0.03), 80]], entered);
    expect(raised).toMatchObject({ elapsedMotionMs: 0, restMs: 0, failedAttempts: 0, startOriginCommonUnits: { x: 0.5, y: 0.78, z: 0 } });
    const settled = run([[shift(FIXTURE_P, 0, 0.03), 80], [shift(FIXTURE_P, 0, 0.03), 80], [shift(FIXTURE_P, 0, 0.03), 80], [shift(FIXTURE_P, 0, 0.03), 80]], raised);
    expect(settled).toMatchObject({ restMs: 320, failedAttempts: 0 });
    expect(run([[shift(FIXTURE_P, 0.03, 0.03), 150], [shift(FIXTURE_P, 0.0625, 0.03), 150]], settled)).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
  });

  it('is ready to move only once settled in the start pose and not yet moving', () => {
    expect(isReadyToMove(INITIAL_MOTION_STATE)).toBe(false);
    expect(isReadyToMove(entered)).toBe(false); // still settling
    expect(isReadyToMove(tracking)).toBe(true);
    expect(isReadyToMove(moving)).toBe(false); // already moving
  });

  it('waits again, without a failed try, if the hand leaves the start shape before it settles', () => {
    expect(step(entered, [WRONG_THUMB, 80])).toMatchObject({ phase: 'ALIGNING_START', failedAttempts: 0, restMs: 0 });
  });

  it('latches completion until a fresh state', () => {
    const done = step(tracking, [shift(FIXTURE_P, 0.0625), 300]);
    expect(step(done, [null, 66])).toEqual(done);
  });
});

describe('advanceMotionState with alternate keyframe captures (other takes)', () => {
  // The main keyframes are a hand this movement never matches; the other takes are the hand that is signed.
  const WITH_TAKES: MotionTrajectorySpec = {
    ...SPEC,
    startPose: { frame: WRONG_THUMB, handedness: 'RIGHT' },
    endPose: { frame: WRONG_THUMB, handedness: 'RIGHT' },
    alternateStartPoses: [{ frame: FIXTURE_P, handedness: 'RIGHT' }],
    alternateEndPoses: [{ frame: FIXTURE_P, handedness: 'RIGHT' }],
  };

  it('any capture of a keyframe counts: the start and the end each match another take', () => {
    const settled = run([[FIXTURE_P, 66], [FIXTURE_P, 250]], INITIAL_MOTION_STATE, WITH_TAKES);
    expect(settled.phase).toBe('TRACKING_MOTION');
    expect(run([[shift(FIXTURE_P, 0.03), 150], [shift(FIXTURE_P, 0.0625), 150]], settled, WITH_TAKES).phase).toBe('COMPLETED');
  });

  it('without the other takes the same hand never starts', () => {
    const onlyMain: MotionTrajectorySpec = { ...WITH_TAKES, alternateStartPoses: undefined, alternateEndPoses: undefined };
    expect(run([[FIXTURE_P, 66], [FIXTURE_P, 250]], INITIAL_MOTION_STATE, onlyMain).phase).toBe('ALIGNING_START');
  });
});

describe('advanceMotionState failed tries', () => {
  it('counts a timeout beyond maxDurationMs once moving and returns to ALIGNING_START', () => {
    const short = shift(FIXTURE_P, 0.03); // moving (0.24 palm), but not yet far enough (0.35)
    expect(step(tracking, [short, 1500]).phase).toBe('TRACKING_MOTION');
    expect(step(tracking, [short, 1501])).toEqual({
      phase: 'ALIGNING_START',
      elapsedMotionMs: 0,
      startOriginCommonUnits: null,
      startPalmScale: null,
      lostMs: 0,
      failedAttempts: 1,
      restMs: 0,
    });
  });

  it('counts a decisive move in the opposite direction', () => {
    expect(step(tracking, [shift(FIXTURE_P, -0.0625), 100])).toMatchObject({ phase: 'ALIGNING_START', failedAttempts: 1 });
  });

  it('never counts hand loss before tracking starts', () => {
    expect(run([[WRONG_THUMB, 66], [null, 66]])).toMatchObject({ phase: 'IDLE', failedAttempts: 0 });
  });

  it('counts every failed try and never switches to static scoring itself: the learner chooses the fallback', () => {
    const attempt: Step[] = [[FIXTURE_P, 66], [FIXTURE_P, 250], [shift(FIXTURE_P, 0.03), 1600]];
    const four = run([...attempt, ...attempt, ...attempt, ...attempt]);
    expect(four).toMatchObject({ failedAttempts: 4, phase: 'ALIGNING_START' });
    expect(four).not.toHaveProperty('fallbackToStatic');
  });
});

describe('advanceMotionState input validation', () => {
  const live = normalizeLandmarks(FIXTURE_P, 'RIGHT');
  it.each<[string, Partial<MotionTrajectorySpec>]>([
    ['tracked index 21', { trackedPointIndex: 21 }],
    ['fractional index', { trackedPointIndex: 1.5 }],
    ['zero displacement', { expectedDisplacement: { dx: 0, dy: 0, dz: 0 } }],
    ['zero minimum displacement', { minDisplacementPalmUnits: 0 }],
    ['cosine above 1', { directionToleranceCosine: 1.1 }],
    ['min duration above max', { minDurationMs: 2000 }],
  ])('rejects a spec with %s', (_, override) => {
    expect(() => advanceMotionState(INITIAL_MOTION_STATE, live, FIXTURE_P, 'RIGHT', 66, { ...SPEC, ...override })).toThrow(
      new RangeError('INVALID_MOTION_INPUT'),
    );
  });

  it.each([{ lossGraceMs: -1 }, { posePassThreshold: 1.5 }, { minimumFingerAgreement: -1 }])(
    'rejects config %o',
    (config) => {
      expect(() => advanceMotionState(INITIAL_MOTION_STATE, live, FIXTURE_P, 'RIGHT', 66, SPEC, config)).toThrow(
        new RangeError('INVALID_MOTION_INPUT'),
      );
    },
  );

  it.each([-1, NaN, Infinity])('rejects deltaMs %s', (deltaMs) => {
    expect(() => advanceMotionState(INITIAL_MOTION_STATE, live, FIXTURE_P, 'RIGHT', deltaMs, SPEC)).toThrow(
      new RangeError('INVALID_MOTION_INPUT'),
    );
  });
});

describe('advanceMotionState rejects malformed state, poses and records', () => {
  const live = normalizeLandmarks(FIXTURE_P, 'RIGHT');
  const call = (over: { state?: unknown; live?: unknown; spec?: unknown; config?: unknown }) => () =>
    advanceMotionState(
      ('state' in over ? over.state : INITIAL_MOTION_STATE) as MotionMachineState,
      ('live' in over ? over.live : live) as never,
      FIXTURE_P,
      'RIGHT',
      66,
      ('spec' in over ? over.spec : SPEC) as MotionTrajectorySpec,
      over.config as never,
    );
  const short = { ...FIXTURE_P, landmarks: FIXTURE_P.landmarks.slice(1) };

  it.each<[string, Parameters<typeof call>[0]]>([
    ['a malformed end pose before it is needed', { spec: { ...SPEC, endPose: { frame: short, handedness: 'RIGHT' } } }],
    ['a malformed live pose', { live: { ...live, bones: live.bones.slice(1) } }],
    ['a malformed live pose mid-tracking', { state: tracking, live: { ...live, angles: [] } }],
    ['tracking without an origin', { state: { ...tracking, startOriginCommonUnits: null } }],
    ['a NaN failure counter', { state: { ...INITIAL_MOTION_STATE, failedAttempts: NaN } }],
    ['an unknown phase', { state: { ...INITIAL_MOTION_STATE, phase: 'DONE' } }],
    ['a null state', { state: null }],
    ['a null spec', { spec: null }],
    ['a null config', { config: null }],
  ])('throws INVALID_MOTION_INPUT for %s', (_, over) => {
    expect(call(over)).toThrow(new RangeError('INVALID_MOTION_INPUT'));
  });
});

describe('advanceMotionState loss grace while tracking', () => {
  it('never counts losing the hand before it sets off: it waits for the start pose again', () => {
    expect(step(tracking, [null, 400])).toMatchObject({ phase: 'IDLE', failedAttempts: 0, restMs: 0, startOriginCommonUnits: null });
  });

  it('rides out a brief dropout without a strike', () => {
    expect(step(moving, [null, 66])).toMatchObject({ phase: 'TRACKING_MOTION', lostMs: 66, elapsedMotionMs: 132, failedAttempts: 0 });
  });

  it('resets the loss timer when the hand returns and can still complete', () => {
    const recovered = run([[null, 66], [shift(FIXTURE_P, 0.03), 66]], moving);
    expect(recovered).toMatchObject({ phase: 'TRACKING_MOTION', lostMs: 0, elapsedMotionMs: 198 });
    expect(step(recovered, [shift(FIXTURE_P, 0.0625), 150]).phase).toBe('COMPLETED');
  });

  it('allows exactly 150ms of loss and fails at 151ms', () => {
    expect(run([[null, 100], [null, 50]], moving)).toMatchObject({ phase: 'TRACKING_MOTION', lostMs: 150, failedAttempts: 0 });
    expect(run([[null, 100], [null, 51]], moving)).toMatchObject({
      phase: 'IDLE',
      lostMs: 0,
      failedAttempts: 1,
      startOriginCommonUnits: null,
    });
  });

  it('restores immediate failure with lossGraceMs 0', () => {
    const lost = advanceMotionState(moving, null, null, null, 16, SPEC, { lossGraceMs: 0 });
    expect(lost).toMatchObject({ phase: 'IDLE', failedAttempts: 1 });
  });

  it('treats running past maxDurationMs while lost as a timeout', () => {
    const late = { ...tracking, elapsedMotionMs: 1450 };
    expect(step(late, [null, 60])).toMatchObject({ phase: 'ALIGNING_START', failedAttempts: 1, lostMs: 0 });
  });

  it('rejects invalid grace config or loss state', () => {
    const live = normalizeLandmarks(FIXTURE_P, 'RIGHT');
    expect(() => advanceMotionState(tracking, live, FIXTURE_P, 'RIGHT', 66, SPEC, { lossGraceMs: -1 })).toThrow(
      new RangeError('INVALID_MOTION_INPUT'),
    );
    expect(() => advanceMotionState({ ...tracking, lostMs: NaN }, live, FIXTURE_P, 'RIGHT', 66, SPEC)).toThrow(
      new RangeError('INVALID_MOTION_INPUT'),
    );
  });
});

// SYNTHETIC_TEST_ONLY: the open hand (P) tracing a Z with its wrist: right, down-left, right. Not a real FSL sign.
const SEG = { minDisplacementPalmUnits: 0.35, directionToleranceCosine: 0.7 };
const Z_SPEC: MotionTrajectorySpec = {
  ...SPEC,
  expectedDisplacement: { dx: 1, dy: 1, dz: 0 },
  segments: [
    { ...SEG, expectedDisplacement: { dx: 1, dy: 0, dz: 0 } },
    { ...SEG, expectedDisplacement: { dx: -1, dy: 1, dz: 0 } },
    { ...SEG, expectedDisplacement: { dx: 1, dy: 0, dz: 0 } },
  ],
};
/** Wrist offsets (common units; 0.0625 = half a palm) along a Z drawn right, down-left, right. */
const Z_PATH: [number, number][] = [
  [0.02, 0], [0.04, 0], [0.0625, 0],
  [0.04, 0.02], [0.02, 0.04], [0, 0.0625],
  [0.02, 0.0625], [0.04, 0.0625], [0.0625, 0.0625],
];
const along = (path: [number, number][], ms: number, frame = FIXTURE_P, hand: HandednessMode = 'RIGHT', flip = 1): Step[] =>
  path.map(([dx, dy]) => [shift(frame, flip * dx, dy), ms, hand]);
const zRun = (steps: Step[], from = tracking) => run(steps, from, Z_SPEC);

describe('advanceMotionState with ordered segments (a Z)', () => {
  it('completes a Z traced stroke by stroke', () => {
    expect(zRun(along(Z_PATH, 100))).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
  });

  it('never completes a straight diagonal or a straight downward drag: it times out as one failed try', () => {
    for (const drag of [
      [1, 2, 3, 4, 5].map((k): [number, number] => [k * 0.0125, k * 0.0125]),
      [1, 2, 3, 4, 5, 6].map((k): [number, number] => [0, k * 0.0125]),
    ]) {
      const dragged = zRun(along(drag, 100));
      expect(dragged).toMatchObject({ phase: 'TRACKING_MOTION', failedAttempts: 0 });
      expect(zRun([[shift(FIXTURE_P, ...drag[drag.length - 1]), 1200]], dragged)).toMatchObject({ phase: 'ALIGNING_START', failedAttempts: 1 });
    }
  });

  it('fails a backwards Z, and strokes out of order', () => {
    // The first stroke goes the wrong way: one failed try (the rest of the path then starts a new one).
    expect(zRun(along(Z_PATH.slice(0, 3), 100, FIXTURE_P, 'RIGHT', -1))).toMatchObject({ phase: 'ALIGNING_START', failedAttempts: 1 });
    expect(zRun(along(Z_PATH, 100, FIXTURE_P, 'RIGHT', -1))).toMatchObject({ phase: expect.not.stringMatching('COMPLETED'), failedAttempts: 1 });
    expect(zRun([[shift(FIXTURE_P, -0.0625, 0.0625), 100]])).toMatchObject({ phase: 'ALIGNING_START', failedAttempts: 1 });
  });

  it('fails a Z traced too slowly, and does not complete one traced too fast until minDurationMs', () => {
    expect(zRun(along(Z_PATH, 200))).toMatchObject({ phase: expect.not.stringMatching('COMPLETED'), failedAttempts: 1 });
    const fast = zRun(along(Z_PATH, 20));
    expect(fast).toMatchObject({ phase: 'TRACKING_MOTION', elapsedMotionMs: 180 });
    expect(zRun([[shift(FIXTURE_P, 0.0625, 0.0625), 100]], fast).phase).toBe('COMPLETED');
  });

  it('mirrors a LEFT hand Z', () => {
    const left = mirror(FIXTURE_P);
    const settled = run([[left, 66, 'LEFT'], [left, 250, 'LEFT']], INITIAL_MOTION_STATE, Z_SPEC);
    expect(zRun(along(Z_PATH, 100, left, 'LEFT', -1), settled).phase).toBe('COMPLETED');
  });

  it('keeps one-movement states free of segment progress, and starts every new try at the first stroke', () => {
    expect(run([[shift(FIXTURE_P, 0.03), 150]], tracking)).not.toHaveProperty('segment');
    const midZ = zRun(along(Z_PATH.slice(0, 4), 100));
    expect(midZ).toMatchObject({ segment: { index: 1 } });
    const timedOut = zRun([[shift(FIXTURE_P, 0.04, 0.02), 1200]], midZ);
    expect(timedOut).toMatchObject({ failedAttempts: 1 });
    expect(timedOut).not.toHaveProperty('segment');
  });

  it.each<[string, MotionTrajectorySpec['segments']]>([
    ['a single segment', [Z_SPEC.segments![0]]],
    ['a zero segment', [Z_SPEC.segments![0], { ...SEG, expectedDisplacement: { dx: 0, dy: 0, dz: 0 } }]],
    ['a segment with cosine 0', [Z_SPEC.segments![0], { ...Z_SPEC.segments![1], directionToleranceCosine: 0 }]],
    ['a segment with no minimum', [Z_SPEC.segments![0], { ...Z_SPEC.segments![1], minDisplacementPalmUnits: 0 }]],
  ])('rejects a spec with %s', (_, segments) => {
    expect(() => run([[FIXTURE_P, 66]], INITIAL_MOTION_STATE, { ...Z_SPEC, segments })).toThrow(new RangeError('INVALID_MOTION_INPUT'));
  });

  it('rejects malformed segment progress', () => {
    const midZ = zRun(along(Z_PATH.slice(0, 4), 100));
    for (const segment of [{ index: -1, origin: { x: 0, y: 0, z: 0 } }, { index: 1, origin: { x: NaN, y: 0, z: 0 } }, null]) {
      expect(() => zRun([[FIXTURE_P, 66]], { ...midZ, segment } as never)).toThrow(new RangeError('INVALID_MOTION_INPUT'));
    }
  });
});

describe('advanceMotionState with the other hand of a two-hand sign', () => {
  type Gate = { atStart: boolean; atEnd: boolean } | null;
  const both: Gate = { atStart: true, atEnd: true };
  const twoStep = (state: MotionMachineState, frame: RawLandmarkFrame, deltaMs: number, gate: Gate) =>
    advanceMotionState(state, normalizeLandmarks(frame, 'RIGHT'), frame, 'RIGHT', deltaMs, SPEC, {}, gate);
  const settled = (gate: Gate) => twoStep(twoStep(INITIAL_MOTION_STATE, FIXTURE_P, 66, gate), FIXTURE_P, 250, gate);

  it('settles in the start pose only with the other hand in its start place', () => {
    expect(isReadyToMove(settled(both))).toBe(true);
    expect(settled({ atStart: false, atEnd: false })).toMatchObject({ phase: 'ALIGNING_START', failedAttempts: 0 });
  });

  it('never settles, and never counts a try, while the other hand is out of view', () => {
    expect(settled(null)).toMatchObject({ phase: 'IDLE', failedAttempts: 0 });
  });

  it('completes only with the other hand in its end place', () => {
    const moving = twoStep(settled(both), shift(FIXTURE_P, 0.03), 150, { atStart: false, atEnd: false });
    const stuck = twoStep(moving, shift(FIXTURE_P, 0.0625), 150, { atStart: true, atEnd: false });
    expect(stuck).toMatchObject({ phase: 'TRACKING_MOTION', failedAttempts: 0 });
    expect(twoStep(stuck, shift(FIXTURE_P, 0.0625), 80, both).phase).toBe('COMPLETED');
  });

  it('losing the other hand mid-movement is a hand loss: brief is forgiven, long is a failed try', () => {
    const moving = twoStep(settled(both), shift(FIXTURE_P, 0.03), 150, both);
    const blip = twoStep(moving, shift(FIXTURE_P, 0.04), 100, null);
    expect(blip).toMatchObject({ phase: 'TRACKING_MOTION', lostMs: 100 });
    expect(twoStep(blip, shift(FIXTURE_P, 0.0625), 80, both).phase).toBe('COMPLETED');
    expect(twoStep(blip, shift(FIXTURE_P, 0.05), 100, null)).toMatchObject({ phase: 'IDLE', failedAttempts: 1 });
  });
});

// SYNTHETIC_TEST_ONLY: a compound sign (two words, like GOOD + MORNING) as two handshapes held in turn: P, then a hand
// with its thumb flipped (P never matches it, nor it P).
describe('advanceMotionState for a compound sign (each part held in turn)', () => {
  const COMPOUND: MotionTrajectorySpec = {
    ...SPEC,
    startPose: { frame: FIXTURE_P, handedness: 'RIGHT' },
    endPose: { frame: WRONG_THUMB, handedness: 'RIGHT' },
    parts: ['GOOD', 'MORNING'],
  };
  const HOLD = { partHoldMs: 400 };
  const go = (steps: Step[], from = INITIAL_MOTION_STATE, spec = COMPOUND) =>
    steps.reduce(
      (state, [frame, deltaMs, hand = 'RIGHT']) =>
        frame === null
          ? advanceMotionState(state, null, null, null, deltaMs, spec, HOLD)
          : advanceMotionState(state, normalizeLandmarks(frame, hand), frame, hand, deltaMs, spec, HOLD),
      from,
    );
  const held = (frame: RawLandmarkFrame, ms: number): Step[] => Array.from({ length: ms / 80 }, () => [frame, 80]);
  /** The first part done. */
  const firstDone = go(held(FIXTURE_P, 400));

  it('holds the first part to move on to the second; the first alone never completes', () => {
    expect(go(held(FIXTURE_P, 320))).toMatchObject({ phase: 'ALIGNING_START', restMs: 320 });
    expect(firstDone).toMatchObject({ phase: 'TRACKING_MOTION', restMs: 0, failedAttempts: 0 });
    expect(go(held(FIXTURE_P, 2000), firstDone)).toMatchObject({ phase: 'TRACKING_MOTION', failedAttempts: 0 });
  });

  it('keeps the first part once held: losing the hand, other handshapes and any wait never undo it', () => {
    const later = go([[null, 3000], ...held(FIXTURE_P, 800), [null, 160], ...held(FIXTURE_P, 240)], firstDone);
    expect(later).toMatchObject({ phase: 'TRACKING_MOTION', failedAttempts: 0 });
  });

  it('completes once the second handshape is held, wherever and however slowly the hand moved there', () => {
    const elsewhere = shift(WRONG_THUMB, -0.2, -0.1);
    expect(go([[null, 5000], ...held(elsewhere, 400)], firstDone)).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
    expect(go(held(elsewhere, 320), firstDone)).toMatchObject({ phase: 'TRACKING_MOTION', restMs: 320 });
  });

  it('never counts the second handshape before the first', () => {
    const secondFirst = go(held(WRONG_THUMB, 2000));
    expect(secondFirst).toMatchObject({ phase: 'ALIGNING_START', restMs: 0 });
    expect(go(held(FIXTURE_P, 400), secondFirst).phase).toBe('TRACKING_MOTION');
  });

  it('a brief miss only pauses the part being held; a longer one starts that part over', () => {
    const paused = go([...held(WRONG_THUMB, 240), [null, 80], [FIXTURE_P, 70]], firstDone);
    expect(paused).toMatchObject({ phase: 'TRACKING_MOTION', restMs: 240 });
    expect(go(held(WRONG_THUMB, 160), paused).phase).toBe('COMPLETED');
    const over = go([...held(WRONG_THUMB, 240), [null, 160]], firstDone);
    expect(over).toMatchObject({ phase: 'TRACKING_MOTION', restMs: 0 });
    expect(go([...held(FIXTURE_P, 240), [null, 160]])).toMatchObject({ phase: 'IDLE', restMs: 0 });
  });

  it('mirrors a LEFT hand like any motion sign', () => {
    const left = go([...held(mirror(FIXTURE_P), 400).map(([f, ms]) => [f, ms, 'LEFT'] as Step), ...held(mirror(WRONG_THUMB), 400).map(([f, ms]) => [f, ms, 'LEFT'] as Step)]);
    expect(left.phase).toBe('COMPLETED');
  });

  it('rejects part names that are not exactly two words, and parts together with strokes', () => {
    const bad = [
      { ...COMPOUND, parts: ['GOOD'] },
      { ...COMPOUND, parts: ['GOOD', 'MORNING', 'PO'] },
      { ...COMPOUND, parts: ['GOOD', ''] },
      { ...COMPOUND, segments: [SPEC, SPEC] },
    ] as unknown as MotionTrajectorySpec[];
    for (const spec of bad) expect(() => go(held(FIXTURE_P, 80), INITIAL_MOTION_STATE, spec)).toThrow('INVALID_MOTION_INPUT');
    expect(() => advanceMotionState(INITIAL_MOTION_STATE, null, null, null, 0, COMPOUND, { partHoldMs: 0 })).toThrow('INVALID_MOTION_INPUT');
  });
});

// SYNTHETIC_TEST_ONLY: to-and-fro signs (a wave, a rub in circles): the hand travels and comes back, in a pattern.
describe('advanceMotionState for a to-and-fro sign (a wave, circles)', () => {
  const WAVE: MotionTrajectorySpec = { ...SPEC, maxDurationMs: 4000, toAndFro: { pathPalmUnits: 1.5, pattern: 'SIDE_TO_SIDE' } };
  const CIRCLES: MotionTrajectorySpec = { ...WAVE, toAndFro: { pathPalmUnits: 1.5, pattern: 'CIRCLES' } };
  /** Settled in the start pose, then through `points` (x, y shifts of the whole hand), 80 ms apart. */
  const through = (points: [number, number][], spec: MotionTrajectorySpec, frame = FIXTURE_P) =>
    run([[frame, 66], [frame, 250], ...points.map(([x, y]): Step => [shift(frame, x, y), 80])], INITIAL_MOTION_STATE, spec);
  // 0.04 of the frame is about 0.32 palm: a wave of two and a half swings, and two small loops.
  const wave: [number, number][] = [[0.04, 0], [0.08, 0], [0.04, 0], [0, 0], [-0.04, 0], [0, 0], [0.04, 0], [0.01, 0]];
  const loops: [number, number][] = [[0.04, 0], [0.04, 0.04], [0, 0.04], [0, 0], [0.04, 0], [0.04, 0.04], [0, 0.04], [0.01, 0.005]];

  it('completes once the hand has travelled the path and come back, in its pattern, on the end handshape', () => {
    expect(through(wave, WAVE)).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
    expect(through(loops, CIRCLES)).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
  });

  it('a straight movement never completes it: the hand must come back', () => {
    const straight: [number, number][] = Array.from({ length: 8 }, (_, k) => [0.03 * (k + 1), 0]);
    expect(through(straight, WAVE).phase).not.toBe('COMPLETED');
  });

  it('up and down is not a wave, and a wave is not circles', () => {
    expect(through(wave.map(([x]) => [0, x] as [number, number]), WAVE).phase).not.toBe('COMPLETED');
    expect(through(wave, CIRCLES).phase).not.toBe('COMPLETED');
  });

  it('a still hand never completes it, however long: landmark jitter is not travel', () => {
    const jitter: [number, number][] = Array.from({ length: 60 }, (_, k) => [k % 2 ? 0.004 : -0.004, k % 3 ? 0.003 : -0.003]);
    expect(through(jitter, WAVE)).toMatchObject({ phase: 'TRACKING_MOTION', failedAttempts: 0 });
  });

  it('needs the end handshape when the travel is done', () => {
    const otherEnd: MotionTrajectorySpec = { ...WAVE, endPose: { frame: WRONG_THUMB, handedness: 'RIGHT' } };
    expect(through(wave, otherEnd).phase).not.toBe('COMPLETED');
  });

  it('mirrors nothing it needs: a LEFT hand waves the same', () => {
    const left = run(
      [[mirror(FIXTURE_P), 66, 'LEFT'], [mirror(FIXTURE_P), 250, 'LEFT'], ...wave.map(([x, y]): Step => [mirror(shift(FIXTURE_P, x, y)), 80, 'LEFT'])],
      INITIAL_MOTION_STATE,
      WAVE,
    );
    expect(left.phase).toBe('COMPLETED');
  });

  it('rejects a bad to-and-fro: no path, an unknown pattern, or together with strokes or parts', () => {
    const bad = [
      { ...WAVE, toAndFro: { pathPalmUnits: 0, pattern: 'SIDE_TO_SIDE' } },
      { ...WAVE, toAndFro: { pathPalmUnits: 1, pattern: 'ZIGZAG' } },
      { ...WAVE, segments: [SPEC, SPEC] },
      { ...WAVE, parts: ['GOOD', 'BYE'] },
    ] as unknown as MotionTrajectorySpec[];
    for (const spec of bad) expect(() => run([[FIXTURE_P, 66]], INITIAL_MOTION_STATE, spec)).toThrow('INVALID_MOTION_INPUT');
  });
});

// SYNTHETIC_TEST_ONLY: a sign brought in toward the body (HELP ME to the chest): the camera sees the hand get smaller.
describe('advanceMotionState for a sign brought in toward the body', () => {
  const IN: MotionTrajectorySpec = { ...SPEC, maxDurationMs: 4000, towardBody: { shrinkTo: 0.7 } };
  /** The hand `k` times its size, around its wrist (further from the camera: smaller). */
  const sized = (frame: RawLandmarkFrame, k: number) => {
    const w = frame.landmarks[0];
    return mapFrame(frame, (p) => ({ x: w.x + (p.x - w.x) * k, y: w.y + (p.y - w.y) * k, z: w.z + (p.z - w.z) * k }));
  };
  const settled = run([[FIXTURE_P, 66], [FIXTURE_P, 250]], INITIAL_MOTION_STATE, IN);
  const comeIn = (ks: number[], spec = IN, from = settled) => run(ks.map((k): Step => [sized(FIXTURE_P, k), 80]), from, spec);

  it('completes once the hand has come in (its palm down to `shrinkTo` of its size at the start), on the end handshape', () => {
    expect(comeIn([0.95, 0.85, 0.75])).toMatchObject({ phase: 'TRACKING_MOTION', failedAttempts: 0 });
    expect(comeIn([0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.68, 0.66])).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
  });

  it('never completes held still, or moved across or nearer the camera', () => {
    expect(run(Array.from({ length: 40 }, (): Step => [FIXTURE_P, 80]), settled, IN).phase).toBe('TRACKING_MOTION');
    expect(run([0.02, 0.05, 0.08].map((dx): Step => [shift(FIXTURE_P, dx), 80]), settled, IN).phase).not.toBe('COMPLETED');
    expect(comeIn([1.1, 1.25, 1.4]).phase).not.toBe('COMPLETED');
  });

  it('needs the end handshape when it has come in', () => {
    const otherEnd: MotionTrajectorySpec = { ...IN, endPose: { frame: WRONG_THUMB, handedness: 'RIGHT' } };
    expect(comeIn([0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.68, 0.66], otherEnd, run([[FIXTURE_P, 66], [FIXTURE_P, 250]], INITIAL_MOTION_STATE, otherEnd)).phase).not.toBe('COMPLETED');
  });

  it("a two-hand sign needs the other hand only to start: once Ready, it may hide behind the main hand at the body", () => {
    const step2 = (state: MotionMachineState, frame: RawLandmarkFrame, deltaMs: number, gate: { atStart: boolean; atEnd: boolean } | null) =>
      advanceMotionState(state, normalizeLandmarks(frame, 'RIGHT'), frame, 'RIGHT', deltaMs, IN, {}, gate);
    const both = { atStart: true, atEnd: false };
    expect(step2(step2(INITIAL_MOTION_STATE, FIXTURE_P, 66, null), FIXTURE_P, 250, null).phase).toBe('IDLE'); // never starts without it
    const ready = step2(step2(INITIAL_MOTION_STATE, FIXTURE_P, 66, both), FIXTURE_P, 250, both);
    const done = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.68, 0.66].reduce((s, k) => step2(s, sized(FIXTURE_P, k), 80, null), ready);
    expect(done).toMatchObject({ phase: 'COMPLETED', failedAttempts: 0 });
  });

  it('rejects a bad shrink, or together with strokes, parts or to-and-fro', () => {
    const bad = [
      { ...IN, towardBody: { shrinkTo: 0 } },
      { ...IN, towardBody: { shrinkTo: 1 } },
      { ...IN, segments: [SPEC, SPEC] },
      { ...IN, parts: ['HELP', 'ME'] },
      { ...IN, toAndFro: { pathPalmUnits: 1, pattern: 'CIRCLES' } },
    ] as unknown as MotionTrajectorySpec[];
    for (const spec of bad) expect(() => run([[FIXTURE_P, 66]], INITIAL_MOTION_STATE, spec)).toThrow('INVALID_MOTION_INPUT');
  });
});
