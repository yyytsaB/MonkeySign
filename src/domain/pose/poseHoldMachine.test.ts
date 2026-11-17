import { describe, expect, it } from 'vitest';
import { evaluateFrameQuality } from './environmentCheck';
import { normalizeLandmarks, scorePoseSimilarity, type PoseScoreResult } from './poseMath';
import { FIXTURE_E, FIXTURE_P, mapFrame } from './poseFixtures.testdata';
import { advanceHoldState, INITIAL_HOLD_STATE, type HoldConfig, type HoldMachineState } from './poseHoldMachine';

const CONFIG: HoldConfig = { passThreshold: 0.85, minimumFingerAgreement: 0.75, holdDurationMs: 400, graceDurationMs: 150 };

const uniform = (value: number, passes: boolean): PoseScoreResult => ({
  score: value,
  perFinger: { thumb: value, index: value, middle: value, ring: value, pinky: value },
  passes,
});
const MATCH = uniform(0.85, true);
const MISS = uniform(0.84, false);

const run = (steps: [PoseScoreResult | null, number][], from: HoldMachineState = INITIAL_HOLD_STATE) =>
  steps.reduce((state, [result, delta]) => advanceHoldState(state, result, delta, CONFIG), from);

describe('advanceHoldState accumulation', () => {
  it('starts idle', () => {
    expect(INITIAL_HOLD_STATE).toEqual({ phase: 'IDLE', matchingMs: 0, graceMs: 0 });
  });

  it('stays aligning for a below-threshold result', () => {
    expect(run([[MISS, 100]])).toEqual({ phase: 'ALIGNING', matchingMs: 0, graceMs: 0 });
  });

  it('matches at exactly the inclusive threshold and completes at the hold duration', () => {
    expect(run([[MATCH, 100]])).toEqual({ phase: 'MATCHED', matchingMs: 100, graceMs: 0 });
    expect(run([[MATCH, 100], [MATCH, 100], [MATCH, 100]])).toEqual({ phase: 'MATCHED', matchingMs: 300, graceMs: 0 });
    expect(run([[MATCH, 100], [MATCH, 100], [MATCH, 100], [MATCH, 100]])).toEqual({
      phase: 'COMPLETED',
      matchingMs: 400,
      graceMs: 0,
    });
  });

  it('caps matching time and stays completed after the hand leaves', () => {
    const done = run([[MATCH, 300], [MATCH, 250]]);
    expect(done).toEqual({ phase: 'COMPLETED', matchingMs: 400, graceMs: 0 });
    expect(advanceHoldState(done, null, 100, CONFIG)).toEqual(done);
  });

  it('adds no time for a zero-length observation', () => {
    expect(run([[MATCH, 0]])).toEqual({ phase: 'MATCHED', matchingMs: 0, graceMs: 0 });
  });

  it('rejects a bare numeric score', () => {
    expect(() => advanceHoldState(INITIAL_HOLD_STATE, 0.86 as never, 100, CONFIG)).toThrow(
      new RangeError('INVALID_HOLD_INPUT'),
    );
  });
});

describe('advanceHoldState jitter grace and guards', () => {
  const at300 = run([[MATCH, 300]]);
  const thumbOnly = (passes: boolean): PoseScoreResult => ({
    score: 0.86,
    perFinger: { thumb: 0.3, index: 1, middle: 1, ring: 1, pinky: 1 },
    passes,
  });

  it('pauses accumulation through a grace window of exactly 150ms', () => {
    const paused = advanceHoldState(at300, MISS, 150, CONFIG);
    expect(paused).toEqual({ phase: 'ALIGNING', matchingMs: 300, graceMs: 150 });
    expect(advanceHoldState(paused, MATCH, 100, CONFIG)).toEqual({ phase: 'COMPLETED', matchingMs: 400, graceMs: 0 });
  });

  it('sums grace across consecutive misses and resets beyond 150ms', () => {
    expect(advanceHoldState(at300, MISS, 151, CONFIG)).toEqual({ phase: 'ALIGNING', matchingMs: 0, graceMs: 0 });
    expect(run([[MISS, 100], [MISS, 51]], at300)).toEqual({ phase: 'ALIGNING', matchingMs: 0, graceMs: 0 });
  });

  it('resets an unfinished hold when the hand disappears', () => {
    expect(advanceHoldState(at300, null, 16, CONFIG)).toEqual(INITIAL_HOLD_STATE);
  });

  it('earns nothing for a weak thumb, even if a looser scorer said it passes', () => {
    expect(run([[thumbOnly(false), 100]])).toEqual({ phase: 'ALIGNING', matchingMs: 0, graceMs: 0 });
    expect(run([[thumbOnly(true), 100]])).toEqual({ phase: 'ALIGNING', matchingMs: 0, graceMs: 0 });
  });

  it('honours passes=false even when the numbers would qualify', () => {
    expect(run([[uniform(0.95, false), 100]])).toEqual({ phase: 'ALIGNING', matchingMs: 0, graceMs: 0 });
  });

  it.each([
    ['missing finger', { score: 0.9, perFinger: { thumb: 0.9, index: 0.9, middle: 0.9, ring: 0.9 }, passes: true }],
    ['inconsistent aggregate', { ...uniform(0.8, true), score: 0.95 }],
    ['finger above 1', uniform(1.2, true)],
    ['bare scalar', 0.86],
  ])('rejects a %s result', (_, result) => {
    expect(() => advanceHoldState(INITIAL_HOLD_STATE, result as never, 100, CONFIG)).toThrow(
      new RangeError('INVALID_HOLD_INPUT'),
    );
  });

  it.each([
    ['negative delta', INITIAL_HOLD_STATE, -1],
    ['NaN delta', INITIAL_HOLD_STATE, NaN],
    ['idle with counters', { phase: 'IDLE', matchingMs: 50, graceMs: 0 }, 10],
    ['matched with grace', { phase: 'MATCHED', matchingMs: 50, graceMs: 10 }, 10],
    ['matching beyond hold', { phase: 'ALIGNING', matchingMs: 500, graceMs: 0 }, 10],
    ['unknown phase', { phase: 'DONE', matchingMs: 0, graceMs: 0 }, 10],
  ])('rejects invalid state or duration (%s)', (_, state, delta) => {
    expect(() => advanceHoldState(state as HoldMachineState, MATCH, delta, CONFIG)).toThrow(
      new RangeError('INVALID_HOLD_INPUT'),
    );
  });

  it.each([
    { ...CONFIG, passThreshold: 0 },
    { ...CONFIG, minimumFingerAgreement: 1.1 },
    { ...CONFIG, holdDurationMs: 0 },
    { ...CONFIG, graceDurationMs: -5 },
  ])('rejects invalid config %o', (config) => {
    expect(() => advanceHoldState(INITIAL_HOLD_STATE, MATCH, 100, config)).toThrow(new RangeError('INVALID_HOLD_CONFIG'));
  });

  it('rejects extra per-finger keys', () => {
    const extra = { ...MATCH, perFinger: { ...MATCH.perFinger, wrist: 0.85 } };
    expect(() => advanceHoldState(INITIAL_HOLD_STATE, extra as never, 100, CONFIG)).toThrow(new RangeError('INVALID_HOLD_INPUT'));
  });

  it('never mutates its inputs', () => {
    const state = Object.freeze({ phase: 'MATCHED', matchingMs: 100, graceMs: 0 } as const);
    const result = Object.freeze({ ...MISS, perFinger: Object.freeze({ ...MISS.perFinger }) });
    expect(advanceHoldState(state, result, 50, Object.freeze({ ...CONFIG }))).toEqual({
      phase: 'ALIGNING',
      matchingMs: 100,
      graceMs: 50,
    });
  });
});

describe('seam composition: scorer -> environment -> hold', () => {
  const reference = normalizeLandmarks(FIXTURE_P, 'RIGHT');
  const wrongThumb = mapFrame(FIXTURE_P, (p, i) => (i >= 1 && i <= 4 ? { ...p, x: 1 - p.x } : p));

  it('earns zero hold time from the real scorer result for a wrong thumb', () => {
    const result = scorePoseSimilarity(normalizeLandmarks(wrongThumb, 'RIGHT'), reference);
    expect(advanceHoldState(INITIAL_HOLD_STATE, result, 100, CONFIG)).toEqual({ phase: 'ALIGNING', matchingMs: 0, graceMs: 0 });
  });

  it('feeds null when the environment blocks scoring, resetting an unfinished hold', () => {
    const matched = advanceHoldState(INITIAL_HOLD_STATE, scorePoseSimilarity(reference, reference), 300, CONFIG);
    expect(matched.phase).toBe('MATCHED');
    const quality = evaluateFrameQuality({ meanLuminance: 0.1 }, FIXTURE_E);
    const next = advanceHoldState(matched, quality.canScore ? scorePoseSimilarity(reference, reference) : null, 66, CONFIG);
    expect(next).toEqual(INITIAL_HOLD_STATE);
  });
});
