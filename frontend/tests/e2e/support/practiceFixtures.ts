import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Shared E2E practice data and page helpers.
export type Point = { x: number; y: number; z: number };
export type Frame = { width: number; height: number; landmarks: Point[] };

/** The shipped Letter A target frame (an unreviewed prototype reference). */
export const letterA: Frame = JSON.parse(readFileSync(new URL('../../../src/content/fsl.json', import.meta.url), 'utf8')).modules[0]
  .signs[0].targetPose.frame;

/** SYNTHETIC_TEST_ONLY: `f` shrunk into the middle of the image so it is fully framed (READY), then optionally mapped. */
export const framed = (f: Frame, map: (p: Point, i: number) => Point = (p) => p): Frame => ({
  ...f,
  landmarks: f.landmarks.map((p, i) => map({ x: 0.5 + (p.x - 0.5) * 0.6, y: 0.5 + (p.y - 0.5) * 0.6, z: p.z }, i)),
});

/** Up to six bright, 80ms-spaced observations of `frame`: six complete the default 400ms hold. */
export const observations = (count: number, frame: Frame, handedness = 'RIGHT') =>
  [0, 80, 160, 240, 320, 400].slice(0, count).map((timestampMs) => ({
    timestampMs,
    inferenceMs: 20,
    frame,
    handedness,
    luminance: { meanLuminance: 0.6 },
  }));

/** Pre-sets the DEV fixture tracker's queue (`window.__HANDSON_TEST_LANDMARKS__`) before the app loads. */
export const injectLandmarks = (page: Page, records: unknown[]) =>
  page.addInitScript((r) => {
    (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown }).__HANDSON_TEST_LANDMARKS__ = r;
  }, records);

/** Simulates the tab being hidden or shown again. */
export const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((v) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
