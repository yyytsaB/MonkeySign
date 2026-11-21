import type { HandednessMode, Landmark, MotionTrajectorySpec, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { toCommonUnits } from '../../../domain/pose/poseMath';

export interface Point2D {
  x: number;
  y: number;
}
type Size = { width: number; height: number };
type ArrowSpec = Pick<MotionTrajectorySpec, 'trackedPointIndex' | 'expectedDisplacement'>;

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

/** Arrow from the tracked live point along the expected displacement, scaled by the live palm. */
export function motionArrow(live: RawLandmarkFrame, spec: ArrowSpec, hand: HandednessMode, canvas: Size) {
  const tracked = live.landmarks[spec.trackedPointIndex];
  const { dx, dy } = spec.expectedDisplacement;
  return {
    from: { x: tracked.x * canvas.width, y: tracked.y * canvas.height },
    to: offsetPixel(tracked, dx, dy, live, hand, canvas),
  };
}

/** Written legend for the guide strokes (never colour alone); motion adds the dash-dot tracking line and the arrow. */
export const guideLegend = (mode: 'MOTION' | 'STATIC_FALLBACK' | 'SELF_CHECK') =>
  mode === 'MOTION'
    ? 'Guide: dashed line is the target hand; your hand is a solid line, or dash-dot while your movement is tracked; the dashed arrow shows the movement to make.'
    : 'Guide: dashed line is the target hand, solid line is your hand.';
