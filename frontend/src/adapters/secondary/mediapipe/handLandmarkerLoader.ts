import type { HandLandmarker } from '@mediapipe/tasks-vision';

const SAMPLE_SIZE = { width: 32, height: 24 };

/**
 * Lazily imports the pinned SDK and builds a one-hand CPU landmarker from the local model and WASM.
 * Nothing is fetched until this is first called.
 */
export const loadHandLandmarker = (runningMode: 'VIDEO' | 'IMAGE'): Promise<HandLandmarker> =>
  import('@mediapipe/tasks-vision').then(async ({ FilesetResolver, HandLandmarker }) =>
    HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks('/mediapipe/wasm'), {
      baseOptions: { modelAssetPath: '/mediapipe/hand_landmarker.task', delegate: 'CPU' },
      runningMode,
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    }),
  );

/** A tiny scratch canvas for luminance sampling, or null if 2D canvas is unavailable. */
export function createLuminanceSampler(): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, SAMPLE_SIZE);
  return canvas.getContext('2d', { willReadFrequently: true });
}

/**
 * Mean Rec.709 luma in [0,1] of a tiny downsample of the source; pixels never leave memory.
 * A failed read yields NaN, which frame quality reports as unavailable input (never scoreable).
 */
export function meanLuminance(ctx: CanvasRenderingContext2D, source: CanvasImageSource): number {
  let data: Uint8ClampedArray;
  try {
    ctx.drawImage(source, 0, 0, SAMPLE_SIZE.width, SAMPLE_SIZE.height);
    data = ctx.getImageData(0, 0, SAMPLE_SIZE.width, SAMPLE_SIZE.height).data;
  } catch {
    return Number.NaN;
  }
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  return sum / (data.length / 4) / 255;
}
