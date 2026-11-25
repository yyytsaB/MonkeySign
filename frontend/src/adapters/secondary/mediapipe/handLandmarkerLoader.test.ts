import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The pinned SDK is replaced by a counter: each build is a distinct object; `failNext` makes the next build reject.
const sdk = vi.hoisted(() => ({ built: [] as { runningMode: string }[], failNext: false }));
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: async () => ({}) },
  HandLandmarker: {
    createFromOptions: async (_fileset: unknown, options: { runningMode: string }) => {
      if (sdk.failNext) {
        sdk.failNext = false;
        throw new Error('model failed to load');
      }
      const landmarker = { runningMode: options.runningMode };
      sdk.built.push(landmarker);
      return landmarker;
    },
  },
}));

/** A fresh module per test: the warmed tracker is page-wide state. */
const loader = async () => {
  vi.resetModules();
  return import('./handLandmarkerLoader');
};

beforeEach(() => {
  sdk.built = [];
  sdk.failNext = false;
  vi.stubGlobal('navigator', {});
});
afterEach(() => vi.unstubAllGlobals());

describe('warming the hand tracker before Enable camera', () => {
  it('the first VIDEO load takes the warmed tracker; later loads build their own', async () => {
    const { warmHandLandmarker, loadHandLandmarker } = await loader();
    warmHandLandmarker();
    await vi.waitFor(() => expect(sdk.built).toHaveLength(1));
    expect(await loadHandLandmarker('VIDEO')).toBe(sdk.built[0]);
    expect(sdk.built).toHaveLength(1);
    expect(await loadHandLandmarker('VIDEO')).toBe(sdk.built[1]);
  });

  it('warms once per page, even after the warmed tracker was used', async () => {
    const { warmHandLandmarker, loadHandLandmarker } = await loader();
    warmHandLandmarker();
    warmHandLandmarker();
    await loadHandLandmarker('VIDEO');
    warmHandLandmarker();
    await new Promise((r) => setTimeout(r, 0));
    expect(sdk.built).toHaveLength(1);
  });

  it('an IMAGE load (file capture) never takes the warmed VIDEO tracker', async () => {
    const { warmHandLandmarker, loadHandLandmarker } = await loader();
    warmHandLandmarker();
    const image = await loadHandLandmarker('IMAGE');
    expect(image).toMatchObject({ runningMode: 'IMAGE' });
    expect(await loadHandLandmarker('VIDEO')).toMatchObject({ runningMode: 'VIDEO' });
    expect(sdk.built).toHaveLength(2);
  });

  it('a failed warm-up is silent and the next load builds normally', async () => {
    const { warmHandLandmarker, loadHandLandmarker } = await loader();
    sdk.failNext = true;
    warmHandLandmarker();
    expect(await loadHandLandmarker('VIDEO')).toMatchObject({ runningMode: 'VIDEO' });
    expect(sdk.built).toHaveLength(1);
  });

  it('downloads nothing when the browser asks to save data', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const { warmHandLandmarker } = await loader();
    warmHandLandmarker();
    await new Promise((r) => setTimeout(r, 0));
    expect(sdk.built).toHaveLength(0);
  });
});
