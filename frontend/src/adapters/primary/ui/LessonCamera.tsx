import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { MascotEvent } from '../../../domain/lesson/mascotLines';
import type { PracticeSessionPort, PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';
import { MotionFallbackControls } from './MotionFallbackControls';
import { guideLegend } from './ghostHandGeometry';
import { PrivacyNotice } from './PrivacyNotice';
import { cameraAdvice } from './CameraHelp';

/** What the camera checks now: an intro's optional "Try it", or a scored "sign it" step. */
export interface CameraTarget {
  sign: FslSignItem;
  purpose: 'TRY' | 'SIGN_IT';
}

export interface LessonCameraProps {
  practice: PracticeSessionPort;
  /** Live camera element handed to the camera adapter by the composition root. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** Null between camera activities; the camera keeps running for the rest of the lesson. */
  target: CameraTarget | null;
  /** The reference photo beside the camera, with the target hand on the guide (Try it, or "sign it" after Show me). */
  reference: { src: string; alt: string } | null;
  /** A "sign it" target was matched. */
  onMatched: () => void;
  /** The mascot's line for a camera event, in the learner's tone (none in module quizzes). */
  mascotLine?: (event: MascotEvent) => string;
  /** Told whether the camera is running with a ready, scoreable view of the hand (the Speedrun and Boss Fight timers wait otherwise). */
  onReadyChange?: (ready: boolean) => void;
  /** The camera was already started for this lesson (its start card): carry it on instead of opening afresh. */
  alreadyOpen?: boolean;
  /** Told whether the camera is running (shown or not). */
  onRunningChange?: (running: boolean) => void;
}

export const TRY_DONE = 'Matched — practice only, not scored (prototype target)';
const SELF_CHECK_DONE = 'Self-check — self-reported, not scored';
const CAMERA_PAUSED = 'Camera paused. Select Enable camera to continue.';
/** The mascot waits this long before teasing a handshape that does not match: the learner may still be forming it. */
const MISMATCH_DELAY_MS = 3000;

/** Re-render only when something shown changes; the guide canvas draws every frame on its own. */
const sameShown = (a: PracticeSnapshot, b: PracticeSnapshot) =>
  a.signId === b.signId &&
  a.camera === b.camera &&
  a.completed === b.completed &&
  a.handMismatch === b.handMismatch &&
  a.practiceHand === b.practiceHand &&
  a.mode === b.mode &&
  a.fallbackReason === b.fallbackReason &&
  a.failedMotionAttempts === b.failedMotionAttempts &&
  a.readyToMove === b.readyToMove &&
  a.slowDevice === b.slowDevice &&
  a.advice?.code === b.advice?.code &&
  Math.round(a.holdProgress * 10) === Math.round(b.holdProgress * 10);

/** What the mascot reacts to while a check runs: the hand used, the framing, then the handshape. */
function cameraEvent(s: PracticeSnapshot): MascotEvent | null {
  if (s.completed || !s.advice) return null;
  if (s.handMismatch) return { kind: 'WRONG_HAND' };
  if (s.advice.code !== 'READY') return { kind: 'ENVIRONMENT', code: s.advice.code };
  return s.holdProgress > 0 ? { kind: 'ENVIRONMENT', code: 'READY' } : { kind: 'MISMATCH' };
}

/** What to do, by purpose (practice Try it, or a scored sign it) and by check (movement, or a held pose). */
const INSTRUCTION = {
  TRY: {
    MOTION: 'Copy the sign from the reference, movement included. Practice only — not scored.',
    HOLD: 'Copy the sign from the reference and hold it still. Practice only — not scored.',
  },
  SIGN: { MOTION: 'Sign it from memory, movement included.', HOLD: 'Sign it from memory and hold it still.' },
} as const;

function cameraLine(s: PracticeSnapshot, purpose: CameraTarget['purpose']) {
  if (s.completed) return purpose === 'TRY' ? TRY_DONE : 'Matched';
  if (s.handMismatch) return 'Use the selected hand, or change the practice hand.';
  return s.advice?.tip ?? 'Show your hand to the camera.';
}

/**
 * The lesson's one camera: opened at the first activity, asked for permission once, carried from sign to sign
 * with continueWith, paused when the page is hidden, and closed (camera stopped) when the lesson unmounts.
 * Signs the camera cannot score get a self-rating instead (practice only).
 */
export function LessonCamera(props: LessonCameraProps) {
  const { practice, cameraVideo, target, reference, onMatched, mascotLine, onReadyChange, alreadyOpen = false, onRunningChange } = props;
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();
  const [starting, setStarting] = useState(false);
  const opened = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const matched = useRef(onMatched);
  useEffect(() => {
    matched.current = onMatched;
  }, [onMatched]);
  // Focus moves to the check once its heading has rendered (Try it removes the button that was used).
  const focusHeading = useRef(false);
  useEffect(() => {
    if (!focusHeading.current || !heading.current) return;
    focusHeading.current = false;
    heading.current.focus();
  });

  useEffect(
    () => () => {
      practice.close(); // leaving the lesson stops the camera
      opened.current = false;
    },
    [practice],
  );

  // A new activity: a fresh attempt for its sign, keeping a running camera. Try it moves focus to the check.
  const signId = target?.sign.id;
  const purpose = target?.purpose;
  if (alreadyOpen) opened.current = true;
  useEffect(() => {
    if (!signId) return;
    // The lesson's camera stays on through self-check signs, ready for the next camera sign.
    const next = opened.current ? practice.continueWith(signId, { keepCamera: true }) : practice.open(signId);
    opened.current = opened.current || next !== undefined;
    setSnapshot(next);
    focusHeading.current = purpose === 'TRY';
  }, [practice, signId, purpose]);

  // A hidden or unloading page stops the camera; coming back needs Enable camera (never auto-restarts).
  useEffect(() => {
    const interrupt = () => opened.current && setSnapshot(practice.interrupt());
    const onVisibility = () => document.visibilityState === 'hidden' && interrupt();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', interrupt);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', interrupt);
    };
  }, [practice]);

  const running = snapshot?.camera === 'RUNNING';
  useEffect(() => {
    onRunningChange?.(running);
  }, [running, onRunningChange]);
  const checking = Boolean(target) && running && !snapshot?.completed;
  const ready = running && snapshot?.advice?.code === 'READY' && !snapshot?.handMismatch;
  useEffect(() => {
    onReadyChange?.(ready);
  }, [ready, onReadyChange]);
  // The target hand is drawn when the answer is already shown (Try it, or after Show me); otherwise only the learner's.
  const showTarget = useRef(false);
  showTarget.current = target?.purpose === 'TRY' || reference !== null;
  const sign = target?.sign;
  useEffect(() => {
    if (!checking || !sign) return;
    let frameId = 0;
    const loop = (now: number) => {
      const next = practice.sampleFrame(now);
      if (canvas.current) drawGhostHand(canvas.current, next, sign, showTarget.current);
      setSnapshot((shown) => (shown && sameShown(shown, next) ? shown : next));
      if (next.completed) {
        if (purpose === 'SIGN_IT') matched.current();
        return; // the result stays; the loop stops until the next activity
      }
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [checking, practice, sign, purpose]);

  const enableCamera = async () => {
    setStarting(true);
    try {
      const next = await practice.enableCamera();
      setSnapshot(next);
      if (next.camera === 'RUNNING') heading.current?.focus();
    } finally {
      setStarting(false);
    }
  };

  const selfCheck = snapshot?.mode === 'SELF_CHECK';
  const event = snapshot ? cameraEvent(snapshot) : null;
  const mismatching = event?.kind === 'MISMATCH';
  // Restarts whenever the hand stops not-matching (framing advice, a hold, a new sign).
  const [mismatchShown, setMismatchShown] = useState(false);
  useEffect(() => {
    setMismatchShown(false);
    if (!mismatching) return;
    const timer = setTimeout(() => setMismatchShown(true), MISMATCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [mismatching, signId]);
  const reaction = mismatching && !mismatchShown ? null : event;
  return (
    <div className="lesson-camera" hidden={!target}>
      {target && snapshot && selfCheck && (
        <>
          <h3 ref={heading} tabIndex={-1}>
            Self-check
          </h3>
          <p>This sign is not scored by the camera. Copy the reference above, then rate yourself. Practice only.</p>
          <p id="camera-status" aria-live="polite">
            {snapshot.completed ? SELF_CHECK_DONE : ''}
          </p>
          {!snapshot.completed && (
            <>
              <button type="button" onClick={() => setSnapshot(practice.rateSelfCheck('PRACTICED'))}>
                I practiced this reference
              </button>{' '}
              <button type="button" onClick={() => setSnapshot(practice.rateSelfCheck('NEEDS_PRACTICE'))}>
                I need more practice
              </button>
            </>
          )}
        </>
      )}
      {target && snapshot && !selfCheck && (
        <>
          <h3 ref={heading} tabIndex={-1}>
            Camera check
          </h3>
          <p>
            {INSTRUCTION[target.purpose === 'TRY' ? 'TRY' : 'SIGN'][snapshot.mode === 'MOTION' ? 'MOTION' : 'HOLD']}
          </p>
          {!running && (
            <>
              {snapshot.camera === 'FAILED' && <p>{cameraAdvice(snapshot.cameraFailure)}</p>}
              {snapshot.camera === 'STOPPED' && <p>{CAMERA_PAUSED}</p>}
              <PrivacyNotice onShow={practice.prepareCamera} cameraFailed={snapshot.camera === 'FAILED'} />
              <button type="button" onClick={enableCamera} disabled={starting}>
                {starting ? 'Starting camera…' : snapshot.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
              </button>
            </>
          )}
          {running && (
            <>
              <p id="camera-status" aria-live="polite">
                {cameraLine(snapshot, target.purpose)}
              </p>
              <p className="mascot-line" aria-live="polite">
                {reaction && mascotLine ? `Mascot: ${mascotLine(reaction)}` : ''}
              </p>
              {!snapshot.completed && snapshot.mode !== 'MOTION' && <p>Hold progress: {Math.round(snapshot.holdProgress * 100)}%</p>}
              {snapshot.slowDevice && snapshot.mode === 'MOTION' && !snapshot.completed && (
                <p aria-live="polite">This device is processing slowly. If the movement is hard to complete, use Static Pose Fallback.</p>
              )}
              <MotionFallbackControls
                snapshot={snapshot}
                onUseStaticFallback={() => setSnapshot(practice.useStaticFallback())}
                onBackToMotion={() => setSnapshot(practice.retry())}
              />{' '}
              <button
                type="button"
                aria-pressed={snapshot.practiceHand === 'LEFT'}
                onClick={() => setSnapshot(practice.setPracticeHand(snapshot.practiceHand === 'LEFT' ? 'RIGHT' : 'LEFT'))}
              >
                Practice with left hand
              </button>
              {target.purpose === 'TRY' && snapshot.completed && (
                <>
                  {' '}
                  <button type="button" onClick={() => setSnapshot(practice.retry())}>
                    Try again
                  </button>
                </>
              )}
            </>
          )}
          {reference && (
            <p>
              {running ? `${guideLegend(snapshot.mode)} ` : ''}The reference photo is shown mirrored, like the camera.
            </p>
          )}
        </>
      )}
      {/* Reference, camera and guide side by side (stacked on narrow screens), as in the alphabet run. */}
      <div className="compare">
        {target && reference && !selfCheck && <img src={reference.src} alt={reference.alt} width={240} className="mirrored-preview" />}
        {/* Mounted for the whole lesson so the camera adapter keeps its element between steps. */}
        <div className="camera-stage">
          <video ref={cameraVideo} className="mirrored-preview" hidden={!target || !running} autoPlay muted playsInline />
          {target && running && <GhostHandCanvas ref={canvas} />}
        </div>
      </div>
    </div>
  );
}
