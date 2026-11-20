import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandednessMode } from '../../../domain/content/catalog.types';
import type { HandTrackerPort, PracticeObservation, TrackerStartFailure } from '../../../ports/outbound/handTrackerPort';

/** Low-end (Celeron) capture request; the browser may deliver a different actual size. */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 24 } },
};
/** Normal start-to-start inference spacing (12.5Hz). The slow-device watchdog arrives later. */
const INTERVAL_MS = 80;
const SAMPLE_SIZE = { width: 32, height: 24 };

/**
 * Detector label -> the learner's actual hand. tasks-vision 1.2.3 labels the subject's own hand for
 * unmirrored input, and we feed unmirrored video, so labels map directly. Confirmed on a real webcam
 * (Nov 20, 2026) with the selected/detected hand readouts: a raised right hand reads "Right".
 */
export function toLearnerHand(label: string | undefined): HandednessMode | null {
  if (label === 'Right') return 'RIGHT';
  if (label === 'Left') return 'LEFT';
  return null;
}

const fail = (reason: TrackerStartFailure) => new Error(reason);
function cameraFailure(error: unknown): Error {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return fail('PERMISSION_DENIED');
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') return fail('NO_CAMERA');
  return fail('UNSUPPORTED');
}

/**
 * Mean Rec.709 luma in [0,1] of a tiny downsample of the current frame; pixels never leave memory.
 * A failed read yields NaN, which frame quality reports as unavailable input (never scoreable).
 */
function meanLuminance(ctx: CanvasRenderingContext2D, video: HTMLVideoElement): number {
  let data: Uint8ClampedArray;
  try {
    ctx.drawImage(video, 0, 0, SAMPLE_SIZE.width, SAMPLE_SIZE.height);
    data = ctx.getImageData(0, 0, SAMPLE_SIZE.width, SAMPLE_SIZE.height).data;
  } catch {
    return Number.NaN;
  }
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  return sum / (data.length / 4) / 255;
}

/** Real camera + MediaPipe Hand Landmarker. The UI owns `video`; the SDK loads only on start(). */
export function createMediaPipeHandTracker(video: HTMLVideoElement): HandTrackerPort {
  let stream: MediaStream | null = null;
  let landmarker: HandLandmarker | null = null;
  let scratch: CanvasRenderingContext2D | null = null;
  let disposed = false;
  let lastVideoTime = -1;
  let lastStartedAt = -Infinity;

  function dispose() {
    disposed = true;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    landmarker?.close();
    landmarker = null;
  }
  /** Each await may outlive the attempt: a disposed tracker cleans up whatever arrived late. */
  const ensureLive = () => {
    if (disposed) {
      dispose();
      throw fail('UNSUPPORTED');
    }
  };

  return {
    async start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw fail('UNSUPPORTED');
        stream = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS).catch((e) => {
          throw cameraFailure(e);
        });
        ensureLive();
        video.srcObject = stream;
        await video.play().catch(() => {
          throw fail('PLAYBACK_FAILED');
        });
        ensureLive();
        landmarker = await import('@mediapipe/tasks-vision')
          .then(async ({ FilesetResolver, HandLandmarker }) =>
            HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks('/mediapipe/wasm'), {
              baseOptions: { modelAssetPath: '/mediapipe/hand_landmarker.task', delegate: 'CPU' },
              runningMode: 'VIDEO',
              numHands: 1,
              minHandDetectionConfidence: 0.5,
              minHandPresenceConfidence: 0.5,
              minTrackingConfidence: 0.5,
            }),
          )
          .catch(() => {
            throw fail('MODEL_FAILED');
          });
        ensureLive();
        const canvas = document.createElement('canvas');
        Object.assign(canvas, SAMPLE_SIZE);
        scratch = canvas.getContext('2d', { willReadFrequently: true });
        if (!scratch || !video.videoWidth || !video.videoHeight) throw fail('PLAYBACK_FAILED');
        return { width: video.videoWidth, height: video.videoHeight };
      } catch (error) {
        dispose();
        throw error instanceof Error && error.message ? error : fail('UNSUPPORTED');
      }
    },

    sampleFrame() {
      if (!landmarker || !scratch || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
      // Only a newly decoded frame, never closer than the start-to-start interval, never overlapping.
      const startedAt = performance.now();
      if (video.currentTime === lastVideoTime || startedAt - lastStartedAt < INTERVAL_MS) return null;
      lastVideoTime = video.currentTime;
      lastStartedAt = startedAt;

      const luminance = { meanLuminance: meanLuminance(scratch, video) };
      const result = landmarker.detectForVideo(video, startedAt);
      const inferenceMs = performance.now() - startedAt;
      const points = result.landmarks[0];
      const observation: PracticeObservation = {
        timestampMs: startedAt,
        inferenceMs,
        frame: points
          ? { width: video.videoWidth, height: video.videoHeight, landmarks: points.map(({ x, y, z }) => ({ x, y, z })) }
          : null,
        handedness: points ? toLearnerHand(result.handedness[0]?.[0]?.categoryName) : null,
        luminance,
      };
      return observation;
    },

    dispose,
  };
}
