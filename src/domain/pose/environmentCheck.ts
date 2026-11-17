import type { RawLandmarkFrame } from '../content/catalog.types';
import { normalizeLandmarks } from './poseMath';

export interface FrameLuminance {
  meanLuminance: number; // [0,1], mean Rec.709 luma supplied by the camera adapter
}
export type EnvironmentCode = 'INVALID_INPUT' | 'LOW_LIGHT' | 'NO_HAND' | 'HAND_CLIPPED' | 'HAND_TOO_FAR' | 'READY';
export interface EnvironmentStatus {
  code: EnvironmentCode;
  canScore: boolean;
  tip: string;
}

const MIN_LUMINANCE = 0.2;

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
  return status('READY', 'Ready to practice.');
}
