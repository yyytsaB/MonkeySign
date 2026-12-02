import type { Page } from '@playwright/test';
import { framed, letterA } from './practiceFixtures';

// Browser-boundary stubs: getUserMedia returns a real canvas stream and the MediaPipe SDK module is
// replaced by a recorder. The real MediaPipeHandTrackerAdapter and practice service run in between.
export interface StubConfig {
  gum?: 'ok' | 'deny' | 'notfound' | 'busy' | 'missing';
  play?: 'ok' | 'fail';
  model?: 'ok' | 'fail';
  inference?: 'ok' | 'fail';
  results?: unknown[];
  /** Keep returning the last remaining result instead of running out (a hand held still). */
  repeat?: boolean;
  /** IMAGE-mode (file capture) results; the last one repeats. */
  imageResults?: unknown[];
  /** Simulated VIDEO-mode inference cost: each detection blocks the main thread this long. */
  inferenceDelayMs?: number;
  /** Keep the permission prompt / model download pending until `releaseStub` (a slow user or network). */
  holdGum?: boolean;
  holdModel?: boolean;
}
interface StubState {
  config: StubConfig;
  gumCalls: unknown[];
  streams: MediaStream[];
  wasmPath: string | null;
  options: unknown;
  imageOptions: unknown;
  imageDetections: { tag: string; currentTime: number | null }[];
  detections: number;
  /** Per VIDEO detection: the timestamp passed in, the clock on entry, and the decoded frame time. */
  videoDetections: { timestampMs: number; enteredAt: number; currentTime: number; overlapped: boolean; tag: string; size: string }[];
  busy: boolean;
  modelsCreated: number;
  closed: number;
  pending: (() => void)[];
}

const SDK_STUB = `
const s = window.__stub;
export const FilesetResolver = { forVisionTasks: async (path) => ((s.wasmPath = path), { path }) };
export const HandLandmarker = {
  createFromOptions: async (fileset, options) => {
    if (options.runningMode === 'IMAGE') s.imageOptions = options;
    else s.options = options;
    if (s.config.holdModel) await new Promise((release) => s.pending.push(release));
    if (s.config.model === 'fail') throw new Error('model failed to load');
    s.modelsCreated += 1;
    return {
      detect: (media) => {
        s.imageDetections.push({ tag: media.tagName, currentTime: media.tagName === 'VIDEO' ? media.currentTime : null });
        const r = s.config.imageResults;
        return (r.length > 1 ? r.shift() : r[0]) ?? { landmarks: [], worldLandmarks: [], handedness: [] };
      },
      detectForVideo: (media, timestampMs) => {
        const enteredAt = performance.now();
        // The camera picture's time comes from the page's video even when the detector is given a copy of it.
        const video = document.querySelector('video');
        const size = media.tagName === 'VIDEO' ? media.videoWidth + 'x' + media.videoHeight : media.width + 'x' + media.height;
        s.videoDetections.push({ timestampMs, enteredAt, currentTime: video.currentTime, overlapped: s.busy, tag: media.tagName, size });
        s.busy = true;
        s.detections += 1;
        try {
          while (performance.now() - enteredAt < (s.config.inferenceDelayMs ?? 0)) {} // simulated slow CPU
          if (s.config.inference === 'fail') throw new Error('inference failed');
          const r = s.config.results;
          return (s.config.repeat && r.length === 1 ? r[0] : r.shift()) ?? { landmarks: [], worldLandmarks: [], handedness: [] };
        } finally {
          s.busy = false;
        }
      },
      setOptions: async (options) => void Object.assign(s.options, options),
      close: () => void (s.closed += 1),
    };
  },
};`;

export async function stubCamera(page: Page, config: StubConfig) {
  await page.addInitScript((c: StubConfig) => {
    const state: StubState = {
      config: { results: [], imageResults: [], ...c },
      gumCalls: [],
      streams: [],
      wasmPath: null,
      options: null,
      imageOptions: null,
      imageDetections: [],
      detections: 0,
      videoDetections: [],
      busy: false,
      modelsCreated: 0,
      closed: 0,
      pending: [],
    };
    (window as unknown as { __stub: StubState }).__stub = state;
    if (c.gum === 'missing') {
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined });
      return;
    }
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      state.gumCalls.push(constraints);
      if (state.config.holdGum) await new Promise<void>((release) => state.pending.push(release));
      if (state.config.gum === 'deny') throw new DOMException('denied', 'NotAllowedError');
      if (state.config.gum === 'notfound') throw new DOMException('none', 'NotFoundError');
      if (state.config.gum === 'busy') throw new DOMException('in use', 'NotReadableError');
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
export const stub = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __stub: StubState }).__stub;
  return {
    gumCalls: s.gumCalls,
    wasmPath: s.wasmPath,
    options: s.options,
    imageOptions: s.imageOptions,
    imageDetections: s.imageDetections,
    detections: s.detections,
    videoDetections: s.videoDetections,
    modelsCreated: s.modelsCreated,
    closed: s.closed,
    pending: s.pending.length,
    liveTracks: s.streams.flatMap((m) => m.getTracks()).filter((t) => t.readyState === 'live').length,
  };
});
/** Resolves every held permission prompt / model download. */
export const releaseStub = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __stub: StubState }).__stub;
    s.config.holdGum = s.config.holdModel = false;
    s.pending.splice(0).forEach((release) => release());
  });
/** The camera goes away (unplugged or permission revoked): every track ends. */
export const endCameraTracks = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __stub: StubState }).__stub.streams.forEach((m) => m.getTracks().forEach((t) => t.stop())),
  );
export const setStub = (page: Page, config: StubConfig) =>
  page.evaluate((c) => Object.assign((window as unknown as { __stub: StubState }).__stub.config, c), config);

// SYNTHETIC_TEST_ONLY: Letter A's prototype reference, framed, as the detector would report it on the 240x240 stream.
export const framedA = framed(letterA).landmarks;
export const detected = (categoryName: string, count: number) =>
  Array.from({ length: count }, () => ({
    landmarks: [framedA],
    worldLandmarks: [[]],
    handedness: [[{ categoryName, displayName: categoryName, score: 0.95, index: 0 }]],
  }));

