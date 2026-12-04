import type { Ref } from 'react';
import type { FslSignItem, Landmark, TargetPoseSpec } from '../../../domain/content/catalog.types';
import { FINGER_CHAINS, normalizeLandmarks } from '../../../domain/pose/poseMath';
import type { PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { motionPath, otherTargetGuide, targetGuide, type Point2D } from './ghostHandGeometry';

const EMPTY_SIZE = { width: 320, height: 240 };
const DASHED = [6, 4];
const DASH_DOT = [8, 3, 2, 3];

const OUTLINE = '#000000';

/**
 * Stroke styles per theme: target and live never share a colour, and dashes carry meaning without colour. Lines are
 * drawn over the live camera picture, so the standard theme uses light, bright colours on a dark outline.
 */
function strokes(phase: PracticeSnapshot['phase'], highContrast: boolean) {
  const matched = phase === 'MATCHED' || phase === 'COMPLETED';
  if (!highContrast) {
    if (matched) return { target: '#ffffff', live: '#22c55e', liveDash: [], liveWidth: 4 };
    if (phase === 'TRACKING_MOTION') return { target: '#ffffff', live: '#38bdf8', liveDash: DASH_DOT, liveWidth: 3 };
    return { target: '#ffffff', live: '#facc15', liveDash: [], liveWidth: 3 };
  }
  if (matched) return { target: '#00ffff', live: '#00ff00', liveDash: [], liveWidth: 4 };
  if (phase === 'TRACKING_MOTION') return { target: '#00ffff', live: '#ffffff', liveDash: DASH_DOT, liveWidth: 2 };
  return { target: '#00ffff', live: '#ffff00', liveDash: [], liveWidth: 2 };
}

/** One hand's bones: a wider dark outline first, so the colour stays visible over any camera picture. */
function drawSkeleton(ctx: CanvasRenderingContext2D, points: readonly Point2D[], color: string, dash: number[], width: number) {
  ctx.setLineDash(dash);
  ctx.beginPath();
  for (const chain of FINGER_CHAINS) {
    ctx.moveTo(points[chain[0]].x, points[chain[0]].y);
    for (const i of chain.slice(1)) ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = width + 3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** A dot on every joint of the live hand. */
function drawJoints(ctx: CanvasRenderingContext2D, points: readonly Point2D[], color: string) {
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  for (const p of points) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, 2 * Math.PI);
    ctx.fill();
  }
}

const canonical = (pose: TargetPoseSpec): readonly Landmark[] => normalizeLandmarks(pose.frame, pose.handedness).points;

/**
 * Draws the latest target and live skeletons. Called from the practice loop, never from React state. `showTarget`
 * false draws only the learner's hand (a "sign it" from memory, where the target would give the answer away).
 */
export function drawGhostHand(canvas: HTMLCanvasElement, snapshot: PracticeSnapshot, sign: FslSignItem, showTarget = true) {
  const live = snapshot.latestFrame;
  const size = snapshot.sourceSize ?? EMPTY_SIZE;
  if (canvas.width !== size.width) canvas.width = size.width;
  if (canvas.height !== size.height) canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!live || !sign.targetPose) return; // no usable hand: the written phase asks to place one

  const style = strokes(snapshot.phase, document.documentElement.dataset.theme === 'high-contrast');
  const motion = snapshot.mode === 'MOTION' ? sign.targetMotion : null;
  const target = motion ? (snapshot.phase === 'TRACKING_MOTION' ? motion.endPose : motion.startPose) : sign.targetPose;
  // Once the sign is completed only the learner's hand remains, so the target is never mistaken for it.
  const guiding = showTarget && snapshot.phase !== 'COMPLETED';
  if (guiding) {
    drawSkeleton(ctx, targetGuide(canonical(target), live, snapshot.practiceHand, canvas), style.target, DASHED, 2);
  }
  // A two-hand sign: the other target hand at its place beside the learner's main hand (start, or end while moving).
  const other = sign.otherHand;
  if (other && guiding) {
    const atEnd = !motion || snapshot.phase === 'TRACKING_MOTION';
    const [pose, offset] = atEnd ? [other.endPose, other.endOffset] : [other.startPose, other.startOffset];
    drawSkeleton(ctx, otherTargetGuide(canonical(pose), offset, live, snapshot.practiceHand, canvas), style.target, DASHED, 2);
  }
  // The movement arrow (none for a sign brought in toward the body: depth cannot be drawn).
  const [from, ...corners] = motion && guiding ? motionPath(live, motion, snapshot.practiceHand, canvas) : [];
  const to = corners.at(-1);
  if (from && to) {
    ctx.setLineDash(DASHED);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    for (const p of corners) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(to.x, to.y, 4, 0, 2 * Math.PI);
    ctx.fillStyle = style.target;
    ctx.fill();
  }
  for (const hand of [live, snapshot.latestOtherFrame]) {
    if (!hand) continue;
    const livePoints = hand.landmarks.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height }));
    drawSkeleton(ctx, livePoints, style.live, style.liveDash, style.liveWidth);
    drawJoints(ctx, livePoints, style.live);
  }
}

export function GhostHandCanvas({ ref }: { ref: Ref<HTMLCanvasElement> }) {
  return (
    <canvas ref={ref} className="mirrored-preview" role="img" aria-label="Target and live hand guide" {...EMPTY_SIZE}>
      Target and live hand guide: follow the written phase and advice.
    </canvas>
  );
}
