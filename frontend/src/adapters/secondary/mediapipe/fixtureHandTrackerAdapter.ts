import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';

/**
 * DEV-only deterministic tracker for E2E tests: hands out the injected
 * window.__HANDSON_TEST_LANDMARKS__ records in order, one per sample.
 */
export function createFixtureHandTracker(source: unknown): HandTrackerPort {
  const queue = Array.isArray(source) ? (source as PracticeObservation[]) : null;
  return {
    async start() {
      if (!queue) throw new Error('UNSUPPORTED');
      const first = queue.find((o) => o?.frame)?.frame;
      return { width: first?.width ?? 320, height: first?.height ?? 240 };
    },
    sampleFrame: () => queue?.shift() ?? null,
    dispose: () => {},
  };
}
