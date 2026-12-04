import type { HandednessMode, Landmark, MotionTrajectorySpec, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { toCommonUnits } from '../../../domain/pose/poseMath';

export interface Point2D {
  x: number;
  y: number;
}
type Size = { width: number; height: number };
type PathSpec = Pick<MotionTrajectorySpec, 'trackedPointIndex' | 'expectedDisplacement' | 'segments' | 'toAndFro' | 'towardBody'>;

/** Live 3D palm length (wrist to middle base) in common width units. */
function livePalm(live: RawLandmarkFrame): number {
  const q = toCommonUnits(live);
  return Math.hypot(q[9].x - q[0].x, q[9].y - q[0].y, q[9].z - q[0].z);
}

/** Canvas pixel for a canonical palm-unit offset (px, py) from an image-normalized anchor. */
function offsetPixel(anchor: Landmark, px: number, py: number, live: RawLandmarkFrame, hand: HandednessMode, canvas: Size) {
  const scale = livePalm(live);
  const x = anchor.x + (hand === 'LEFT' ? -px : px) * scale;
  const y = anchor.y + (py * scale * live.width) / live.height;
  return { x: x * canvas.width, y: y * canvas.height };
}

/** Canonical target points registered at the live wrist and live palm scale; no rotation. */
export const targetGuide = (canonical: readonly Landmark[], live: RawLandmarkFrame, hand: HandednessMode, canvas: Size): Point2D[] =>
  canonical.map((p) => offsetPixel(live.landmarks[0], p.x, p.y, live, hand, canvas));

/**
 * The other target hand of a two-hand sign: placed at its offset (main-hand palm units) from the live main wrist, and
 * drawn as the opposite hand of the practice hand.
 */
export function otherTargetGuide(
  canonical: readonly Landmark[],
  offset: { dx: number; dy: number },
  live: RawLandmarkFrame,
  hand: HandednessMode,
  canvas: Size,
): Point2D[] {
  const at = offsetPixel(live.landmarks[0], offset.dx, offset.dy, live, hand, { width: 1, height: 1 });
  const anchor = { x: at.x, y: at.y, z: 0 };
  return canonical.map((p) => offsetPixel(anchor, p.x, p.y, live, hand === 'LEFT' ? 'RIGHT' : 'LEFT', canvas));
}

/** A to-and-fro sign's guide: a wave out, back past the start and home again; or one small loop. */
function toAndFroStrokes({ dx, dy }: { dx: number; dy: number }, pattern: 'SIDE_TO_SIDE' | 'CIRCLES') {
  if (pattern === 'SIDE_TO_SIDE') return [{ dx, dy }, { dx: -2 * dx, dy: -2 * dy }, { dx, dy }];
  return [{ dx, dy }, { dx: -dy, dy: dx }, { dx: -dx, dy: -dy }, { dx: dy, dy: -dx }];
}

/**
 * The movement to make, from the tracked live point, scaled by the live palm: one line along the expected
 * displacement, one line per stroke of a multi-stroke movement (a Z), each starting where the last one ends, or a
 * to-and-fro sign's wave or loop.
 */
export function motionPath(live: RawLandmarkFrame, spec: PathSpec, hand: HandednessMode, canvas: Size): Point2D[] {
  const tracked = live.landmarks[spec.trackedPointIndex];
  // Toward the body is depth, which a line on the picture cannot show: no arrow (the instruction says it).
  if (spec.towardBody) return [{ x: tracked.x * canvas.width, y: tracked.y * canvas.height }];
  const strokes = spec.toAndFro
    ? toAndFroStrokes(spec.expectedDisplacement, spec.toAndFro.pattern)
    : (spec.segments?.map((s) => s.expectedDisplacement) ?? [spec.expectedDisplacement]);
  let px = 0;
  let py = 0;
  const corners = strokes.map(({ dx, dy }) => offsetPixel(tracked, (px += dx), (py += dy), live, hand, canvas));
  return [{ x: tracked.x * canvas.width, y: tracked.y * canvas.height }, ...corners];
}

/** Shown on two-hand signs (team lead, Dec 2, 2026): tracking two hands costs ~1.5x per check on a low-end laptop. */
export const TWO_HAND_NOTICE =
  'This sign uses both hands. Tracking two hands takes more work, so the camera check may lag on some devices.';

/** Written legend for the guide strokes (never colour alone); motion adds the dash-dot tracking line and the arrow. */
export const guideLegend = (mode: 'MOTION' | 'STATIC_FALLBACK' | 'SELF_CHECK') =>
  mode === 'MOTION'
    ? 'Guide: dashed line is the target hand; your hand is a solid line, or dash-dot while your movement is tracked; the dashed arrow shows the movement to make.'
    : 'Guide: dashed line is the target hand, solid line is your hand.';
