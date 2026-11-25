import type { HandLandmarker } from '@mediapipe/tasks-vision';

const SAMPLE_SIZE = { width: 32, height: 24 };

/**
 * Lazily imports the pinned SDK and builds a one-hand CPU landmarker from the local model and WASM.
 * Nothing is fetched until this is first called.
 */
const buildHandLandmarker = (runningMode: 'VIDEO' | 'IMAGE'): Promise<HandLandmarker> =>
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

/** The tracker built ahead of Enable camera, until the first camera start takes it. */
let warmed: Promise<HandLandmarker> | null = null;
let warmedOnce = false;

/**
 * Starts downloading and building one VIDEO tracker while a camera offer (the privacy notice) shows, so Enable camera
 * does not wait ~22 MB. Once per page; never with Data Saver on (prepaid data stays the learner's choice). Never asks
 * for the camera; a failure stays silent (the next camera start builds and reports its own).
 */
export function warmHandLandmarker(): void {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (warmedOnce || connection?.saveData) return;
  warmedOnce = true;
  warmed = buildHandLandmarker('VIDEO');
  warmed.catch(() => {}); // not unhandled while nobody has taken it yet
}

/** A VIDEO load takes the warmed tracker once (or builds anew if warming failed); everything else builds its own. */
export function loadHandLandmarker(runningMode: 'VIDEO' | 'IMAGE'): Promise<HandLandmarker> {
  const ready = runningMode === 'VIDEO' ? warmed : null;
  if (!ready) return buildHandLandmarker(runningMode);
  warmed = null;
  return ready.catch(() => buildHandLandmarker(runningMode));
}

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
