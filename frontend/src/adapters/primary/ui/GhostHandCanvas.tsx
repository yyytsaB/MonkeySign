import type { Ref } from 'react';
import type { FslSignItem, Landmark, TargetPoseSpec } from '../../../domain/content/catalog.types';
import { FINGER_CHAINS, normalizeLandmarks } from '../../../domain/pose/poseMath';
import type { PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { motionArrow, targetGuide, type Point2D } from './ghostHandGeometry';

const EMPTY_SIZE = { width: 320, height: 240 };
const DASHED = [6, 4];
const DASH_DOT = [8, 3, 2, 3];

/** Stroke styles per theme: target and live never share a colour, and dashes carry meaning without colour. */
function strokes(phase: PracticeSnapshot['phase'], highContrast: boolean) {
  const matched = phase === 'MATCHED' || phase === 'COMPLETED';
  if (!highContrast) {
    return { target: '#111827', live: matched ? '#15803d' : '#1d4ed8', liveDash: [], liveWidth: matched ? 4 : 2 };
  }
  if (matched) return { target: '#00ffff', live: '#00ff00', liveDash: [], liveWidth: 4 };
  if (phase === 'TRACKING_MOTION') return { target: '#00ffff', live: '#ffffff', liveDash: DASH_DOT, liveWidth: 2 };
  return { target: '#00ffff', live: '#ffff00', liveDash: [], liveWidth: 2 };
}

function drawSkeleton(ctx: CanvasRenderingContext2D, points: readonly Point2D[], color: string, dash: number[], width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  for (const chain of FINGER_CHAINS) {
    ctx.moveTo(points[chain[0]].x, points[chain[0]].y);
    for (const i of chain.slice(1)) ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.stroke();
}

const canonical = (pose: TargetPoseSpec): readonly Landmark[] => normalizeLandmarks(pose.frame, pose.handedness).points;

/** Draws the latest target and live skeletons. Called from the practice loop, never from React state. */
export function drawGhostHand(canvas: HTMLCanvasElement, snapshot: PracticeSnapshot, sign: FslSignItem) {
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
  drawSkeleton(ctx, targetGuide(canonical(target), live, snapshot.practiceHand, canvas), style.target, DASHED, 2);
  if (motion) {
    const arrow = motionArrow(live, motion, snapshot.practiceHand, canvas);
    ctx.setLineDash(DASHED);
    ctx.beginPath();
    ctx.moveTo(arrow.from.x, arrow.from.y);
    ctx.lineTo(arrow.to.x, arrow.to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(arrow.to.x, arrow.to.y, 4, 0, 2 * Math.PI);
    ctx.fillStyle = style.target;
    ctx.fill();
  }
  const livePoints = live.landmarks.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height }));
  drawSkeleton(ctx, livePoints, style.live, style.liveDash, style.liveWidth);
}

export function GhostHandCanvas({ ref }: { ref: Ref<HTMLCanvasElement> }) {
  return (
    <canvas ref={ref} className="mirrored-preview" role="img" aria-label="Target and live hand guide" {...EMPTY_SIZE}>
      Target and live hand guide: follow the written phase and advice.
    </canvas>
  );
}
