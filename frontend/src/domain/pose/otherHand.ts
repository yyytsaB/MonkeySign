import type { HandednessMode, OtherHandSpec, RawLandmarkFrame } from '../content/catalog.types';
import { normalizeLandmarks, palmLength, scorePoseSimilarity, toCommonUnits } from './poseMath';

/** One hand as the tracker saw it, with the learner's actual hand. */
export interface SeenHand {
  frame: RawLandmarkFrame;
  handedness: HandednessMode;
}

/** The other hand of a two-hand sign against one keyframe: in place with the right shape, the wrong shape, or misplaced. */
export type OtherHandCheck = 'MATCH' | 'SHAPE' | 'PLACE';

/**
 * Splits the hands in view into the practice hand (`main`) and the other hand. A hand labelled like the main one, or
 * not labelled, is never the other hand, so two hands read with the same label leave the other hand missing.
 */
export function pickHands(
  hands: readonly { frame: RawLandmarkFrame; handedness: HandednessMode | null }[],
  practiceHand: HandednessMode,
): { main: SeenHand | null; other: SeenHand | null } {
  const labelled = (hand: HandednessMode) => (hands.find((h) => h.handedness === hand) as SeenHand | undefined) ?? null;
  return { main: labelled(practiceHand), other: labelled(practiceHand === 'RIGHT' ? 'LEFT' : 'RIGHT') };
}

/**
 * Checks the other hand against the sign's START or END keyframe: its handshape (mirrored like any hand) and where its
 * wrist sits from the main wrist, in the main hand's palm units, mirrored for a LEFT main hand. Throws on bad frames.
 */
export function checkOtherHand(main: SeenHand, other: SeenHand, spec: OtherHandSpec, keyframe: 'START' | 'END'): OtherHandCheck {
  const target = keyframe === 'START' ? spec.startPose : spec.endPose;
  const offset = keyframe === 'START' ? spec.startOffset : spec.endOffset;
  const shape = scorePoseSimilarity(normalizeLandmarks(other.frame, other.handedness), normalizeLandmarks(target.frame, target.handedness));
  if (!shape.passes) return 'SHAPE';
  const q = toCommonUnits(main.frame);
  const wrist = toCommonUnits(other.frame)[0];
  const palm = palmLength(q);
  const mirror = main.handedness === 'LEFT' ? -1 : 1;
  const dx = (mirror * (wrist.x - q[0].x)) / palm;
  const dy = (wrist.y - q[0].y) / palm;
  return Math.hypot(dx - offset.dx, dy - offset.dy) <= spec.offsetTolerancePalmUnits ? 'MATCH' : 'PLACE';
}
