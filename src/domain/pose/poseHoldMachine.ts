import type { PoseScoreResult } from './poseMath';

export type GhostHandState = 'IDLE' | 'ALIGNING' | 'MATCHED' | 'COMPLETED';

export interface HoldMachineState {
  phase: GhostHandState;
  matchingMs: number;
  graceMs: number;
}

export interface HoldConfig {
  passThreshold: number;
  minimumFingerAgreement: number;
  holdDurationMs: number;
  graceDurationMs: number;
}

export const INITIAL_HOLD_STATE: HoldMachineState = Object.freeze({ phase: 'IDLE', matchingMs: 0, graceMs: 0 });

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

/** A full guarded scorer result, never a bare number or a partial record. */
function isFullResult(result: unknown): result is PoseScoreResult {
  if (typeof result !== 'object' || result === null) return false;
  const r = result as PoseScoreResult;
  return (
    typeof r.passes === 'boolean' &&
    Number.isFinite(r.score) &&
    typeof r.perFinger === 'object' &&
    r.perFinger !== null &&
    FINGERS.every((f) => Number.isFinite(r.perFinger[f]))
  );
}

export function advanceHoldState(
  state: HoldMachineState,
  result: PoseScoreResult | null,
  deltaMs: number,
  config: HoldConfig,
): HoldMachineState {
  if (result !== null && !isFullResult(result)) throw new RangeError('INVALID_HOLD_INPUT');
  if (state.phase === 'COMPLETED') return state;
  if (result === null) return INITIAL_HOLD_STATE;

  const matching =
    result.passes &&
    result.score >= config.passThreshold &&
    FINGERS.every((f) => result.perFinger[f] >= config.minimumFingerAgreement);
  if (!matching) return { phase: 'ALIGNING', matchingMs: 0, graceMs: 0 };

  const matchingMs = Math.min(config.holdDurationMs, state.matchingMs + deltaMs);
  return { phase: matchingMs >= config.holdDurationMs ? 'COMPLETED' : 'MATCHED', matchingMs, graceMs: 0 };
}
