import { describe, expect, it } from 'vitest';
import { advanceCadenceWatchdog, INITIAL_CADENCE_WATCHDOG, type CadenceWatchdogState } from './cadenceWatchdog';

const feed = (durations: number[], state: CadenceWatchdogState = INITIAL_CADENCE_WATCHDOG) =>
  durations.reduce(advanceCadenceWatchdog, state);

describe('advanceCadenceWatchdog', () => {
  it('starts at the normal 80ms interval', () => {
    expect(INITIAL_CADENCE_WATCHDOG).toEqual({ recentInferenceMs: [], intervalMs: 80, slowDevice: false });
  });

  it('keeps the normal cadence when ten detections average exactly 100ms', () => {
    expect(feed(Array(10).fill(100))).toMatchObject({ intervalMs: 80, slowDevice: false });
  });

  it('switches to 125ms once ten detections average over 100ms', () => {
    expect(feed(Array(9).fill(101))).toMatchObject({ intervalMs: 80, slowDevice: false }); // fewer than 10: no decision
    expect(feed(Array(10).fill(101))).toMatchObject({ intervalMs: 125, slowDevice: true });
  });

  it('judges the rolling last ten only', () => {
    // An early fast sample rolls out: the last ten average 101ms (an all-time mean would be about 96ms).
    expect(feed([50, ...Array(9).fill(100)])).toMatchObject({ slowDevice: false });
    expect(feed([50, ...Array(9).fill(100), 110])).toMatchObject({ slowDevice: true });
    expect(feed([...Array(9).fill(100), 110])).toMatchObject({ slowDevice: true }); // mean 101
    expect(feed(Array(30).fill(20)).recentInferenceMs).toHaveLength(10);
  });

  it('never shifts back up once slow, for the rest of the attempt', () => {
    expect(feed(Array(20).fill(5), feed(Array(10).fill(150)))).toMatchObject({ intervalMs: 125, slowDevice: true });
  });

  it('does not mutate the previous state', () => {
    const before = feed([50]);
    advanceCadenceWatchdog(before, 60);
    expect(before.recentInferenceMs).toEqual([50]);
  });

  it.each([NaN, -1, Infinity, '80' as unknown as number])('rejects an invalid inference duration (%s)', (bad) => {
    expect(() => advanceCadenceWatchdog(INITIAL_CADENCE_WATCHDOG, bad)).toThrow('INVALID_CADENCE_INPUT');
  });
});
