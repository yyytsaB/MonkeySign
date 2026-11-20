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
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') return fail('NO_CAMERA');
  return fail('UNSUPPORTED');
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
        if (!scratch || !video.videoWidth || !video.videoHeight) throw fail('PLAYBACK_FAILED');
        return { width: video.videoWidth, height: video.videoHeight };
      } catch (error) {
        dispose();
        throw error instanceof Error && error.message ? error : fail('UNSUPPORTED');
      }
    },

    /** `intervalMs` comes from the practice service's slow-device watchdog (80ms, or 125ms when slow). */
    sampleFrame(_nowMs, intervalMs) {
      if (stream?.getTracks().some((t) => t.readyState === 'ended')) throw new Error('TRACK_ENDED');
      if (!landmarker || !scratch || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
      // Only a newly decoded frame, never closer than the start-to-start interval, never overlapping or catching up.
      const startedAt = performance.now();
      if (video.currentTime === lastVideoTime || startedAt - lastStartedAt < intervalMs) return null;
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
