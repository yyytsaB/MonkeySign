import type { HandednessMode, RawLandmarkFrame } from '../../../domain/content/catalog.types';

/**
 * File captures are stored in the unmirrored view, like live camera captures:
 * a horizontally mirrored source has its x flipped back (y, z and size are unchanged).
 */
export const unmirrorFrame = (frame: RawLandmarkFrame, mirrored: boolean): RawLandmarkFrame =>
  mirrored ? { ...frame, landmarks: frame.landmarks.map((p) => ({ ...p, x: 1 - p.x })) } : frame;

/** The detector labels the hand as seen; a mirrored source shows the signer's other hand. */
export const sourceHand = (detected: HandednessMode | null, mirrored: boolean): HandednessMode | null => {
  if (!detected || !mirrored) return detected;
  return detected === 'RIGHT' ? 'LEFT' : 'RIGHT';
};

/** A video frame's title carries its media time so a reviewer can find the same frame. */
export const titleAtMediaTime = (title: string, mediaTimeS: number | null): string =>
  mediaTimeS === null ? title : `${title} @ ${mediaTimeS.toFixed(2)}s`;
