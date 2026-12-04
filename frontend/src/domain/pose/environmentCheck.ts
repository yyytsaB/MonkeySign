import type { RawLandmarkFrame } from '../content/catalog.types';
import { normalizeLandmarks } from './poseMath';

export interface FrameLuminance {
  meanLuminance: number; // [0,1], mean Rec.709 luma supplied by the camera adapter
}
export type EnvironmentCode = 'INVALID_INPUT' | 'LOW_LIGHT' | 'NO_HAND' | 'HAND_CLIPPED' | 'HAND_TOO_FAR' | 'READY' | 'SHOW_BOTH_HANDS';
export interface EnvironmentStatus {
  code: EnvironmentCode;
  canScore: boolean;
  tip: string;
}

const MIN_LUMINANCE = 0.2;
const BORDER_MARGIN = 0.02;
const MIN_PALM_WIDTH_UNITS = 0.06;

const status = (code: EnvironmentCode, tip: string): EnvironmentStatus => ({ code, canScore: code === 'READY', tip });

/** True when the frame is structurally and geometrically usable (reuses PoseMath's rules). */
function isValidGeometry(frame: RawLandmarkFrame): boolean {
  try {
    normalizeLandmarks(frame, 'RIGHT');
    return true;
  } catch {
    return false;
  }
}

/** Advisory pre-scoring check. Never throws: bad data becomes INVALID_INPUT. */
export function evaluateFrameQuality(luminanceStats: FrameLuminance, landmarks: RawLandmarkFrame | null): EnvironmentStatus {
  const luminance = luminanceStats?.meanLuminance;
  const validLuminance = typeof luminance === 'number' && luminance >= 0 && luminance <= 1;
  if (!validLuminance || landmarks === undefined || (landmarks !== null && !isValidGeometry(landmarks))) {
    return status('INVALID_INPUT', 'Camera data is unavailable. Try again or switch to Self-Check Mode.');
  }
  if (luminance < MIN_LUMINANCE) return status('LOW_LIGHT', 'Move to a brighter area.');
  if (landmarks === null) return status('NO_HAND', 'Place one hand in view.');
  const clipped = landmarks.landmarks.some(
    (p) => p.x <= BORDER_MARGIN || p.x >= 1 - BORDER_MARGIN || p.y <= BORDER_MARGIN || p.y >= 1 - BORDER_MARGIN,
  );
  if (clipped) return status('HAND_CLIPPED', 'Move your whole hand inside the frame.');
  // The hand's size in the picture, in image-width units (depth is ignored on purpose): the longer of the palm's length
  // (wrist to middle base) and its width across the knuckles (index base to little-finger base). A hand that folds or
  // points toward the camera foreshortens one of them, never both: YES folding down was called too far mid-movement
  // (user review after the HCI demo, Dec 3, 2026).
  const p = landmarks.landmarks;
  const span = (a: number, b: number) => Math.hypot(p[b].x - p[a].x, ((p[b].y - p[a].y) * landmarks.height) / landmarks.width);
  const size = Math.max(span(0, 9), span(5, 17));
  if (size < MIN_PALM_WIDTH_UNITS) return status('HAND_TOO_FAR', 'Move your hand closer to the camera.');
  return status('READY', 'Ready to practice.');
}

/** Two-hand signs: a ready (or missing) main hand without the other hand in view asks for both hands instead. */
export function requireBothHands(quality: EnvironmentStatus, otherInView: boolean): EnvironmentStatus {
  if (otherInView || (quality.code !== 'READY' && quality.code !== 'NO_HAND')) return quality;
  return status('SHOW_BOTH_HANDS', 'Show both hands to the camera.');
}
