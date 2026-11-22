import type { PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';

interface MotionFallbackControlsProps {
  snapshot: PracticeSnapshot;
  onUseStaticFallback: () => void;
  onBackToMotion: () => void;
}

/**
 * The learner's own switch between the motion check and Static Pose Fallback (user decision, Nov 22, 2026: the
 * fallback is never forced). Shows failed movement tries and what to do in each mode, beside the mode heading.
 */
export function MotionFallbackControls({ snapshot, onUseStaticFallback, onBackToMotion }: MotionFallbackControlsProps) {
  if (snapshot.completed) return null;
  if (snapshot.mode === 'MOTION') {
    return (
      <>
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
