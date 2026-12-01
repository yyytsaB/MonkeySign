import type { RawLandmarkFrame as Frame } from '../../../src/domain/content/catalog.types';
import { J_TAKES, Z_TAKES } from '../../../src/domain/pose/letterMotionSamples.testdata';

// J and Z are signed with a movement: the team's real webcam captures of each held point (numbers only).
const MOVING: Readonly<Record<string, readonly Frame[]>> = { J: J_TAKES[0], Z: Z_TAKES[2] };

const blend = (a: Frame, b: Frame, t: number): Frame => ({
  ...a,
  landmarks: a.landmarks.map((p, i) => ({ x: p.x + (b.landmarks[i].x - p.x) * t, y: p.y + (b.landmarks[i].y - p.y) * t, z: p.z + (b.landmarks[i].z - p.z) * t })),
});

/**
 * The frames (80 ms apart) that sign `gloss`: `count` copies of its held target pose, or, for a moving letter (J, Z),
 * a 400 ms settle on the start, a straight-line trace through each held point (480 ms a stroke), then the end held.
 */
export function letterFrames(gloss: string, target: Frame, count: number): Frame[] {
  const points = MOVING[gloss];
  if (!points) return Array.from({ length: count }, () => target);
  const end = points[points.length - 1];
  const strokes = points.slice(1).flatMap((to, s) => [1, 2, 3, 4, 5, 6].map((k) => blend(points[s], to, k / 6)));
  return [...Array.from({ length: 6 }, () => points[0]), ...strokes, end, end];
}
