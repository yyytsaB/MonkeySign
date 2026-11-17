import { describe, expect, it } from 'vitest';
import type { PoseScoreResult } from './poseMath';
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
