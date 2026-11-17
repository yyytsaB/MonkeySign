// SYNTHETIC_TEST_ONLY: mathematical fixtures from the M1 spec. They depict no FSL sign
// and must never be used as teaching references.
import type { Landmark, RawLandmarkFrame } from '../content/catalog.types';

const pts = (pairs: readonly (readonly [number, number])[]): Landmark[] => pairs.map(([x, y]) => ({ x, y, z: 0 }));

/** Fixture P (800x800): flat open hand, palm length .125, thumb pointing left. */
export const FIXTURE_P: RawLandmarkFrame = {
  width: 800,
  height: 800,
  landmarks: pts([
    [0.5, 0.75],
    [0.375, 0.75], [0.25, 0.75], [0.125, 0.75], [0, 0.75],
    [0.375, 0.625], [0.375, 0.5], [0.375, 0.375], [0.375, 0.25],
    [0.5, 0.625], [0.5, 0.5], [0.5, 0.375], [0.5, 0.25],
    [0.625, 0.625], [0.625, 0.5], [0.625, 0.375], [0.625, 0.25],
    [0.75, 0.625], [0.75, 0.5], [0.75, 0.375], [0.75, 0.25],
  ]),
};

/** Environment fixture E (800x800): fully framed, projected palm length .1. */
export const FIXTURE_E: RawLandmarkFrame = {
  width: 800,
  height: 800,
  landmarks: pts([
    [0.5, 0.7],
    [0.45, 0.65], [0.4, 0.6], [0.35, 0.55], [0.3, 0.5],
    [0.45, 0.6], [0.45, 0.5], [0.45, 0.4], [0.45, 0.3],
    [0.5, 0.6], [0.5, 0.5], [0.5, 0.4], [0.5, 0.3],
    [0.55, 0.6], [0.55, 0.5], [0.55, 0.4], [0.55, 0.3],
    [0.6, 0.6], [0.6, 0.5], [0.6, 0.4], [0.6, 0.3],
  ]),
};

/** Applies a per-point transform, returning a new frame (test helper only). */
export const mapFrame = (
  frame: RawLandmarkFrame,
  fn: (p: Landmark, i: number) => Landmark,
  size: { width: number; height: number } = frame,
): RawLandmarkFrame => ({ width: size.width, height: size.height, landmarks: frame.landmarks.map(fn) });
