/** Rolling slow-device check over measured detection durations (pure; no clocks). */
export interface CadenceWatchdogState {
  /** The last (up to) ten measured inference durations, oldest first. */
  recentInferenceMs: readonly number[];
  /** Start-to-start inference spacing: 80ms (12.5Hz) normally, 125ms (8Hz) on a slow device. */
  intervalMs: 80 | 125;
  slowDevice: boolean;
}

const WINDOW = 10;
const SLOW_MEAN_MS = 100;

export const INITIAL_CADENCE_WATCHDOG: CadenceWatchdogState = Object.freeze({
  recentInferenceMs: Object.freeze([]) as readonly number[],
  intervalMs: 80,
  slowDevice: false,
});

/**
 * Once ten detections exist, a last-ten mean over 100ms switches to the slow 125ms interval for the rest
 * of the attempt (exactly 100ms stays normal; never shifts back up).
 */
export function advanceCadenceWatchdog(state: CadenceWatchdogState, inferenceMs: number): CadenceWatchdogState {
  if (typeof inferenceMs !== 'number' || !Number.isFinite(inferenceMs) || inferenceMs < 0) {
    throw new RangeError('INVALID_CADENCE_INPUT');
  }
  const recentInferenceMs = [...state.recentInferenceMs, inferenceMs].slice(-WINDOW);
  const mean = recentInferenceMs.reduce((sum, ms) => sum + ms, 0) / recentInferenceMs.length;
  const slowDevice = state.slowDevice || (recentInferenceMs.length === WINDOW && mean > SLOW_MEAN_MS);
  return { recentInferenceMs, intervalMs: slowDevice ? 125 : 80, slowDevice };
}
