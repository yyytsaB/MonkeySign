import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandednessMode } from '../../../domain/content/catalog.types';
import type { HandTrackerPort, PracticeObservation, TrackerStartFailure } from '../../../ports/outbound/handTrackerPort';
import { createLuminanceSampler, loadHandLandmarker, meanLuminance } from './handLandmarkerLoader';

/** Low-end (Celeron) capture request; the browser may deliver a different actual size. */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 24 } },
};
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
  // NotReadableError: the camera exists but another app (Zoom, Meet...) holds it.
  if (name === 'NotReadableError') return fail('CAMERA_BUSY');
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return fail('NO_CAMERA');
  return fail('UNSUPPORTED');
}

/** Real camera + MediaPipe Hand Landmarker. The UI owns `video`; the SDK loads only on start(). */
export function createMediaPipeHandTracker(video: HTMLVideoElement): HandTrackerPort {
  let stream: MediaStream | null = null;
  let landmarker: HandLandmarker | null = null;
  let scratch: CanvasRenderingContext2D | null = null;
  /**
   * The picture exactly as displayed. When the camera's own shape differs from the requested 320x240 (e.g. a 16:9
   * laptop camera), the browser crops it; the video shows (and drawImage copies) the cropped frame, but the detector,
   * given the video element itself, measured the full uncropped frame, so the drawn hand landed off the real one.
   * Detecting on this copy keeps the detector and the screen identical (verified with a 16:9 fake webcam).
   */
  let shown: CanvasRenderingContext2D | null = null;
  let disposed = false;
  let lastVideoTime = -1;
  let lastStartedAt = -Infinity;
  /** Hands asked for, and hands the detector is set to; `switching` while setOptions is still applying. */
  let wantedHands: 1 | 2 = 1;
  let maxHands: 1 | 2 = 1;
  let switching = false;

  function dispose() {
    disposed = true;
    stream?.getTracks().forEach((t) => t.stop());
    // The video element is shared: a late-disposed earlier start must not detach a newer owner's stream.
    if (stream && video.srcObject === stream) video.srcObject = null;
    stream = null;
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
        landmarker = await loadHandLandmarker('VIDEO').catch(() => {
          throw fail('MODEL_FAILED');
        });
        ensureLive();
        scratch = createLuminanceSampler();
        shown = document.createElement('canvas').getContext('2d');
        if (!scratch || !shown || !video.videoWidth || !video.videoHeight) throw fail('PLAYBACK_FAILED');
        return { width: video.videoWidth, height: video.videoHeight };
      } catch (error) {
        dispose();
        throw error instanceof Error && error.message ? error : fail('UNSUPPORTED');
      }
    },

    /** `intervalMs` comes from the practice service's slow-device watchdog (80ms, or 125ms when slow). */
    sampleFrame(_nowMs, intervalMs) {
      if (stream?.getTracks().some((t) => t.readyState === 'ended')) throw new Error('TRACK_ENDED');
      if (!landmarker || !scratch || !shown || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
      // A new hand count applies asynchronously; no detection runs with a half-applied setting.
      if (switching) return null;
      if (wantedHands !== maxHands) {
        const next = wantedHands;
        switching = true;
        landmarker
          .setOptions({ numHands: next })
          .then(() => (maxHands = next), () => (wantedHands = maxHands))
          .then(() => (switching = false));
        return null;
      }
      // Only a newly decoded frame, never closer than the start-to-start interval, never overlapping or catching up.
      const startedAt = performance.now();
      if (video.currentTime === lastVideoTime || startedAt - lastStartedAt < intervalMs) return null;
      lastVideoTime = video.currentTime;
      lastStartedAt = startedAt;

      const luminance = { meanLuminance: meanLuminance(scratch, video) };
      const { videoWidth: width, videoHeight: height } = video;
      if (shown.canvas.width !== width) shown.canvas.width = width;
      if (shown.canvas.height !== height) shown.canvas.height = height;
      shown.drawImage(video, 0, 0, width, height);
      const result = landmarker.detectForVideo(shown.canvas, startedAt);
      const inferenceMs = performance.now() - startedAt;
      const toFrame = (hand: { x: number; y: number; z: number }[]) => ({ width, height, landmarks: hand.map(({ x, y, z }) => ({ x, y, z })) });
      const points = result.landmarks[0];
      const observation: PracticeObservation = {
        timestampMs: startedAt,
        inferenceMs,
        frame: points ? toFrame(points) : null,
        handedness: points ? toLearnerHand(result.handedness[0]?.[0]?.categoryName) : null,
        luminance,
        ...(maxHands === 2 && {
          hands: result.landmarks.map((hand, i) => ({ frame: toFrame(hand), handedness: toLearnerHand(result.handedness[i]?.[0]?.categoryName) })),
        }),
      };
      return observation;
    },

    setMaxHands(count) {
      wantedHands = count;
    },

    dispose,
  };
}
