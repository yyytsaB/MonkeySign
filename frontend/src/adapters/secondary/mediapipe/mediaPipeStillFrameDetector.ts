import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandednessMode, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import type { FrameLuminance } from '../../../domain/pose/environmentCheck';
import { createLuminanceSampler, loadHandLandmarker, meanLuminance } from './handLandmarkerLoader';
import { toLearnerHand } from './mediaPipeHandTrackerAdapter';

export interface StillFrameDetection {
  /** Raw image landmarks of the first hand at the file's natural size, or null when none was found. */
  frame: RawLandmarkFrame | null;
  /** The detector's hand as seen in the (possibly mirrored) file. */
  detectedHand: HandednessMode | null;
  luminance: FrameLuminance;
}

/**
 * DEV-only: one IMAGE-mode detection on a chosen still image or paused video frame.
 * Separate from the live camera tracker; the landmarker loads on first use and closes on dispose.
 */
export function createMediaPipeStillFrameDetector() {
  let landmarker: Promise<HandLandmarker> | null = null;

  return {
    async detect(media: HTMLImageElement | HTMLVideoElement): Promise<StillFrameDetection> {
      const width = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
      const height = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
      const scratch = createLuminanceSampler();
      const luminance = { meanLuminance: scratch ? meanLuminance(scratch, media) : Number.NaN };
      const pending = (landmarker ??= loadHandLandmarker('IMAGE'));
      const result = await pending.catch((error) => {
        if (landmarker === pending) landmarker = null; // a later file may retry the load
        throw error;
      });
      if (landmarker !== pending) throw new Error('DISPOSED'); // closed while loading
      const detection = result.detect(media);
      const points = detection.landmarks[0];
      return {
        frame: points && width && height ? { width, height, landmarks: points.map(({ x, y, z }) => ({ x, y, z })) } : null,
        detectedHand: points ? toLearnerHand(detection.handedness[0]?.[0]?.categoryName) : null,
        luminance,
      };
    },
    /** Closes the landmarker, including one still loading; a later detect() loads a fresh one. */
    dispose() {
      landmarker?.then((l) => l.close(), () => undefined);
      landmarker = null;
    },
  };
}
