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
const PHASES: readonly GhostHandState[] = ['IDLE', 'ALIGNING', 'MATCHED', 'COMPLETED'];

const isFiniteNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const isNonNegative = (n: unknown): n is number => isFiniteNumber(n) && n >= 0;
const inUnit = (n: unknown): n is number => isFiniteNumber(n) && n >= 0 && n <= 1;

function isValidConfig(c: HoldConfig): boolean {
  return (
    inUnit(c?.passThreshold) && c.passThreshold > 0 &&
    inUnit(c.minimumFingerAgreement) && c.minimumFingerAgreement > 0 &&
    isFiniteNumber(c.holdDurationMs) && c.holdDurationMs > 0 &&
    isNonNegative(c.graceDurationMs)
  );
}

/** A full guarded scorer result, never a bare number or a partial / inconsistent record. */
function isFullResult(result: unknown): result is PoseScoreResult {
  if (typeof result !== 'object' || result === null) return false;
  const r = result as PoseScoreResult;
  if (typeof r.passes !== 'boolean' || !inUnit(r.score) || typeof r.perFinger !== 'object' || r.perFinger === null) {
    return false;
  }
  if (Object.keys(r.perFinger).length !== FINGERS.length) return false;
  const fingers = FINGERS.map((f) => r.perFinger[f]);
  if (!fingers.every(inUnit)) return false;
  const mean = fingers.reduce((sum, v) => sum + v, 0) / fingers.length;
  return Math.abs(r.score - mean) <= 1e-8;
}

function isValidState(s: HoldMachineState, c: HoldConfig): boolean {
  if (!PHASES.includes(s?.phase) || !isNonNegative(s.matchingMs) || !isNonNegative(s.graceMs)) return false;
  if (s.matchingMs > c.holdDurationMs || s.graceMs > c.graceDurationMs) return false;
  if (s.phase === 'IDLE') return s.matchingMs === 0 && s.graceMs === 0;
  if (s.phase === 'MATCHED') return s.graceMs === 0;
  if (s.phase === 'COMPLETED') return s.matchingMs === c.holdDurationMs && s.graceMs === 0;
  return true;
}

export function advanceHoldState(
  state: HoldMachineState,
  result: PoseScoreResult | null,
  deltaMs: number,
  config: HoldConfig,
): HoldMachineState {
  if (!isValidConfig(config)) throw new RangeError('INVALID_HOLD_CONFIG');
  if (!isNonNegative(deltaMs) || (result !== null && !isFullResult(result)) || !isValidState(state, config)) {
    throw new RangeError('INVALID_HOLD_INPUT');
  }
  if (state.phase === 'COMPLETED') return state;
  if (result === null) return INITIAL_HOLD_STATE;

  // The hold seam enforces its own thresholds; a looser scorer config cannot bypass them.
  const matching =
    result.passes &&
    result.score >= config.passThreshold &&
    FINGERS.every((f) => result.perFinger[f] >= config.minimumFingerAgreement);

  if (matching) {
    const matchingMs = Math.min(config.holdDurationMs, state.matchingMs + deltaMs);
    return { phase: matchingMs >= config.holdDurationMs ? 'COMPLETED' : 'MATCHED', matchingMs, graceMs: 0 };
  }
  // Jitter grace pauses (never grows) accumulated matching time; exceeding it starts over.
  const graceMs = state.graceMs + deltaMs;
  if (state.matchingMs === 0 || graceMs > config.graceDurationMs) return { phase: 'ALIGNING', matchingMs: 0, graceMs: 0 };
  return { phase: 'ALIGNING', matchingMs: state.matchingMs, graceMs };
}
