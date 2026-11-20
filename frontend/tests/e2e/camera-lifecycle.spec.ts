import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Browser-boundary stubs: getUserMedia returns a real canvas stream and the MediaPipe SDK module is
// replaced by a recorder. The real MediaPipeHandTrackerAdapter and practice service run in between.
interface StubConfig {
  gum?: 'ok' | 'deny' | 'notfound' | 'missing';
  play?: 'ok' | 'fail';
  model?: 'ok' | 'fail';
  inference?: 'ok' | 'fail';
  results?: unknown[];
}
interface StubState {
  config: StubConfig;
  gumCalls: unknown[];
  streams: MediaStream[];
  wasmPath: string | null;
  options: unknown;
  detections: number;
  closed: number;
}

const SDK_STUB = `
const s = window.__stub;
export const FilesetResolver = { forVisionTasks: async (path) => ((s.wasmPath = path), { path }) };
export const HandLandmarker = {
  createFromOptions: async (fileset, options) => {
    s.options = options;
    if (s.config.model === 'fail') throw new Error('model failed to load');
    return {
      detectForVideo: () => {
        s.detections += 1;
        if (s.config.inference === 'fail') throw new Error('inference failed');
        return s.config.results.shift() ?? { landmarks: [], worldLandmarks: [], handedness: [] };
      },
      close: () => void (s.closed += 1),
    };
  },
};`;

async function stubCamera(page: Page, config: StubConfig) {
  await page.addInitScript((c: StubConfig) => {
    const state: StubState = { config: { results: [], ...c }, gumCalls: [], streams: [], wasmPath: null, options: null, detections: 0, closed: 0 };
    (window as unknown as { __stub: StubState }).__stub = state;
    if (c.gum === 'missing') {
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined });
      return;
    }
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      state.gumCalls.push(constraints);
      if (state.config.gum === 'deny') throw new DOMException('denied', 'NotAllowedError');
      if (state.config.gum === 'notfound') throw new DOMException('none', 'NotFoundError');
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 240;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      let tick = 0;
      setInterval(() => {
        ctx.fillStyle = `rgb(170, 170, ${170 + (tick++ % 2)})`; // bright, and changing so new frames decode
        ctx.fillRect(0, 0, 240, 240);
      }, 30);
      const stream = canvas.captureStream();
      state.streams.push(stream);
      return stream;
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (state.config.play === 'fail') return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      return play.call(this);
    };
  }, config);
  await page.route('**/@mediapipe_tasks-vision.js*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: SDK_STUB }),
  );
}
const stub = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __stub: StubState }).__stub;
  return {
    gumCalls: s.gumCalls,
    wasmPath: s.wasmPath,
    options: s.options,
    detections: s.detections,
    closed: s.closed,
    liveTracks: s.streams.flatMap((m) => m.getTracks()).filter((t) => t.readyState === 'live').length,
  };
});
const setStub = (page: Page, config: StubConfig) =>
  page.evaluate((c) => Object.assign((window as unknown as { __stub: StubState }).__stub.config, c), config);

/** Any request for the SDK, model or WASM (not our own adapter source files). */
function watchMediaPipeRequests(page: Page) {
  const urls: string[] = [];
  page.on('request', (r) => /tasks-vision|hand_landmarker\.task|vision_wasm/.test(r.url()) && urls.push(r.url()));
  return urls;
}
function watchPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

// SYNTHETIC_TEST_ONLY: Letter A's prototype reference, framed, as the detector would report it on the 240x240 stream.
type Point = { x: number; y: number; z: number };
const letterA: Point[] = JSON.parse(readFileSync(new URL('../../src/content/fsl.json', import.meta.url), 'utf8')).modules[0].signs[0]
  .targetPose.frame.landmarks;
const framedA = letterA.map((p) => ({ x: 0.5 + (p.x - 0.5) * 0.6, y: 0.5 + (p.y - 0.5) * 0.6, z: p.z }));
const detected = (categoryName: string, count: number) =>
  Array.from({ length: count }, () => ({
    landmarks: [framedA],
    worldLandmarks: [[]],
    handedness: [[{ categoryName, displayName: categoryName, score: 0.95, index: 0 }]],
  }));

const PRACTICE_A = '/?module=alphabet-a-m&practice=alphabet-a';
const enable = (page: Page) => page.getByRole('button', { name: 'Enable camera', exact: true }).click();
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Try camera again', exact: true });
const selfCheck = (page: Page) => page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true });
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';

test.describe('real MediaPipe adapter behind browser-boundary stubs', () => {
  test('no SDK, model or WASM loads on the dashboard, the notice, or self-check', async ({ page }) => {
    await stubCamera(page, {});
    const requests = watchMediaPipeRequests(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Open FSL Alphabet: A–M', exact: true }).click();
    await page.getByRole('button', { name: 'Practice Letter A', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await selfCheck(page).click();
    await page.getByRole('button', { name: 'I practiced this reference', exact: true }).click();
    expect(requests).toEqual([]);
    expect((await stub(page)).gumCalls).toEqual([]);
  });

  test('enable requests low-end capture, configures one-hand CPU video tracking and completes a match', async ({ page }) => {
    const errors = watchPageErrors(page);
    await stubCamera(page, { results: detected('Right', 8) });
    await page.goto(PRACTICE_A);
    await enable(page);

    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(page.getByText('Detected hand: none', { exact: true })).toBeVisible(); // detections exhausted
    const s = await stub(page);
    expect(s.gumCalls).toEqual([
      { audio: false, video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 24 } } },
    ]);
    expect(s.wasmPath).toBe('/mediapipe/wasm');
    expect(s.options).toEqual({
      baseOptions: { modelAssetPath: '/mediapipe/hand_landmarker.task', delegate: 'CPU' },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    // The guide uses the stream's actual 240x240 size, not the 320x240 ideal.
    await expect(page.getByRole('img', { name: 'Target and live hand guide' })).toHaveAttribute('width', '240');
    await expect(page.locator('video.mirrored-preview')).toBeVisible();
    expect(errors).toEqual([]);
  });

  // Verified on a real webcam (Nov 20, 2026, readout-confirmed): a raised right hand is labelled "Right".
  test("the detector label is the learner's actual hand: Left means the left hand", async ({ page }) => {
    await stubCamera(page, { results: detected('Left', 8) });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByRole('status')).toHaveText('Use the selected hand or change the practice hand');
    await expect(page.getByText('Detected hand: Left hand', { exact: true })).toBeVisible();
  });

  test('leaving practice stops the camera tracks and closes the model', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByText(/^Phase: /)).toBeVisible();
    await page.getByRole('button', { name: 'Back to references', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'FSL Alphabet: A–M' })).toBeVisible();
    expect(await stub(page)).toMatchObject({ liveTracks: 0, closed: 1 });
  });
});

test.describe('camera failures give written advice, Try camera again, and a working self-check', () => {
  const cases = [
    { name: 'permission denied', config: { gum: 'deny' }, advice: 'Camera permission was denied. Allow camera access for this site and try again, or use Camera-Free Self-Check Mode.' },
    { name: 'no camera device', config: { gum: 'notfound' }, advice: 'No camera was found. Connect a camera and try again, or use Camera-Free Self-Check Mode.' },
    { name: 'missing media API', config: { gum: 'missing' }, advice: 'This browser cannot use a camera here. Try another browser, or use Camera-Free Self-Check Mode.' },
    { name: 'video playback failure', config: { play: 'fail' }, advice: 'The camera video could not start playing. Try again, or use Camera-Free Self-Check Mode.' },
    { name: 'model or WASM failure', config: { model: 'fail' }, advice: 'Hand tracking could not run on this device. Try again, or use Camera-Free Self-Check Mode.' },
  ] as const;

  for (const { name, config, advice } of cases) {
    test(name, async ({ page }) => {
      const errors = watchPageErrors(page);
      await stubCamera(page, config);
      await page.goto(PRACTICE_A);
      await enable(page);
      await expect(page.getByRole('status')).toHaveText(advice);
      await expect(tryAgain(page)).toBeVisible();
      expect((await stub(page)).liveTracks).toBe(0);
      await selfCheck(page).click();
      await page.getByRole('button', { name: 'I practiced this reference', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Self-check attempt complete — self-reported');
      expect(errors).toEqual([]);
    });
  }

  test('an inference exception stops the camera and closes the model', async ({ page }) => {
    await stubCamera(page, { inference: 'fail' });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByRole('status')).toHaveText(
      'Hand tracking could not run on this device. Try again, or use Camera-Free Self-Check Mode.',
    );
    expect(await stub(page)).toMatchObject({ liveTracks: 0, closed: 1 });
  });

  test('Try camera again starts the camera once the problem is fixed', async ({ page }) => {
    await stubCamera(page, { gum: 'deny' });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(tryAgain(page)).toBeVisible();
    await setStub(page, { gum: 'ok' });
    await tryAgain(page).click();
    await expect(page.getByText(/^Phase: /)).toBeVisible();
    expect((await stub(page)).liveTracks).toBe(1);
  });
});
