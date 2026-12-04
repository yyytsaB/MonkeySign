import type { PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';

interface MotionFallbackControlsProps {
  snapshot: PracticeSnapshot;
  onUseStaticFallback: () => void;
  onBackToMotion: () => void;
  /** A compound sign's two words (the sign's `targetMotion.parts`): says which part to hold now. */
  parts?: readonly [string, string];
}

/**
 * A compound sign's progress for the status line (user request after the HCI demo, Dec 4: GOOD, then MORNING, each
 * held; GOOD stays done). Null once matched, outside the motion check, or for any other sign.
 */
export function partLine(snapshot: PracticeSnapshot, parts: readonly [string, string] | undefined): string | null {
  if (!parts || snapshot.mode !== 'MOTION' || snapshot.completed) return null;
  return snapshot.phase === 'TRACKING_MOTION' ? `${parts[0]} done. Now sign ${parts[1]} and hold it still.` : `Sign ${parts[0]} and hold it still.`;
}

/**
 * The learner's own switch between the motion check and Static Pose Fallback (user decision, Nov 22, 2026: the
 * fallback is never forced). Shows failed movement tries and what to do in each mode, beside the mode heading.
 */
export function MotionFallbackControls({ snapshot, onUseStaticFallback, onBackToMotion, parts }: MotionFallbackControlsProps) {
  if (snapshot.completed) return null;
  if (snapshot.mode === 'MOTION') {
    const part = partLine(snapshot, parts);
    return (
      <>
        {part && <p aria-live="polite">{part}</p>}
        {snapshot.readyToMove && <p aria-live="polite">Ready — now make the movement.</p>}
        {snapshot.failedMotionAttempts > 0 && (
          <p aria-live="polite">
            Failed movement tries: {snapshot.failedMotionAttempts}. Having trouble with the movement? Use Static Pose Fallback.
          </p>
        )}
        <button type="button" onClick={onUseStaticFallback}>
          Use Static Pose Fallback
        </button>
      </>
    );
  }
  if (snapshot.mode === 'STATIC_FALLBACK' && snapshot.fallbackReason === 'MANUAL_TOGGLE') {
    return (
      <>
        <p>Static Pose Fallback: hold the target pose still — no movement needed.</p>
        <button type="button" onClick={onBackToMotion}>
          Back to the motion check
        </button>
      </>
    );
  }
  return null;
}
