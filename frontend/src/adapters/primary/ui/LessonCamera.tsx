import { Info, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { MascotEvent } from '../../../domain/lesson/mascotLines';
import type { PracticeSessionPort, PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';
import { MotionFallbackControls, partLine } from './MotionFallbackControls';
import { guideLegend, TWO_HAND_NOTICE } from './ghostHandGeometry';
import { CAMERA_PAUSED, CameraHelp, cameraAdvice } from './CameraHelp';
import { CameraConsentDialog } from './CameraChoice';

/** What the camera checks now: an intro's optional "Try it", or a scored "sign it" step. */
export interface CameraTarget {
  sign: FslSignItem;
  purpose: 'TRY' | 'SIGN_IT';
  /**
   * Which ask this is (a prompt, a step, a letter of a word). A new value starts a fresh check even for the same sign:
   * a repeated letter (SANAOL then LODI) or the same sign asked twice in a row would otherwise stay matched.
   */
  attempt?: string | number;
}

export interface LessonCameraProps {
  practice: PracticeSessionPort;
  /** Live camera element handed to the camera adapter by the composition root. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** Null between camera activities; the camera keeps running for the rest of the lesson. */
  target: CameraTarget | null;
  /** The reference photo beside the camera, with the target hand on the guide (Try it, or "sign it" after Show me). */
  reference: { src: string; alt: string } | null;
  /** The honest "prototype reference" label under the camera's status (Try it of an unreviewed sign). */
  prototypeNote?: boolean;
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
  /**
   * Where the activity shows Mon (a lesson's bottom bar): the camera hands its mascot line up instead of writing its
   * own, so Mon speaks from one place (user audit, Nov 29). Null when he has nothing to say.
   */
  onMascotLine?: (line: string | null) => void;
}

export const TRY_DONE = 'Matched — practice only, not scored (prototype target)';
const SELF_CHECK_DONE = 'Self-check — self-reported, not scored';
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

function cameraLine(s: PracticeSnapshot, purpose: CameraTarget['purpose'], parts?: readonly [string, string]) {
  if (s.completed) return purpose === 'TRY' ? TRY_DONE : 'Matched';
  if (s.handMismatch) return 'Use the selected hand, or change the practice hand.';
  // A compound sign, its hand in view: which part to hold now (GOOD, then MORNING).
  if (s.advice?.code === 'READY') return partLine(s, parts) ?? s.advice.tip;
  return s.advice?.tip ?? 'Show your hand to the camera.';
}

/** A compound sign's instruction: each part named, each held (the one-movement wording would mislead). */
const partsInstruction = (purpose: CameraTarget['purpose'], [first, second]: readonly [string, string]) =>
  purpose === 'TRY'
    ? `Copy the sign from the reference: hold ${first}, then ${second}. Practice only — not scored.`
    : `Sign it from memory: hold ${first}, then ${second}.`;

/**
 * The lesson's one camera: opened at the first activity, asked for permission once, carried from sign to sign
 * with continueWith, paused when the page is hidden, and closed (camera stopped) when the lesson unmounts.
 * Signs the camera cannot score get a self-rating instead (practice only).
 */
export function LessonCamera(props: LessonCameraProps) {
  const { practice, cameraVideo, target, reference, onMatched, mascotLine, onReadyChange, alreadyOpen = false, onRunningChange, onMascotLine, prototypeNote = false } = props;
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
  const attempt = target?.attempt;
  if (alreadyOpen) opened.current = true;
  useEffect(() => {
    if (!signId) return;
    // The lesson's camera stays on through self-check signs, ready for the next camera sign.
    const next = opened.current ? practice.continueWith(signId, { keepCamera: true }) : practice.open(signId);
    opened.current = opened.current || next !== undefined;
    setSnapshot(next);
    focusHeading.current = purpose === 'TRY';
  }, [practice, signId, purpose, attempt]);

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
  const parts = sign?.targetMotion?.parts;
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

  // The privacy notice is read once per screen, in the consent dialog, before the first permission request.
  const [consented, setConsented] = useState(alreadyOpen);
  const [asking, setAsking] = useState(false);
  const enableCamera = async () => {
    setAsking(false);
    setConsented(true);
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
  const monLine = target && running && reaction && mascotLine ? mascotLine(reaction) : null;
  useEffect(() => {
    onMascotLine?.(monLine);
  }, [monLine, onMascotLine]);
  useEffect(() => () => onMascotLine?.(null), [onMascotLine]);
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
          {/* While the camera runs, the design shows only the frames: the heading (the focus target) and Try it's
              instruction stay for screen readers; "sign it" keeps its instruction visible under the prompt. */}
          <h3 ref={heading} tabIndex={-1} className={running ? 'visually-hidden' : undefined}>
            Camera check
          </h3>
          <p className={`camera-instruction${running && target.purpose === 'TRY' ? ' visually-hidden' : ''}`}>
            {parts && snapshot.mode === 'MOTION'
              ? partsInstruction(target.purpose, parts)
              : INSTRUCTION[target.purpose === 'TRY' ? 'TRY' : 'SIGN'][snapshot.mode === 'MOTION' ? 'MOTION' : 'HOLD']}
          </p>
          {!running && (
            <div className="camera-enable">
              {snapshot.camera === 'FAILED' && <p>{cameraAdvice(snapshot.cameraFailure)}</p>}
              {snapshot.camera === 'STOPPED' && <p>{CAMERA_PAUSED}</p>}
              <button type="button" className="primary" onClick={() => (consented ? enableCamera() : setAsking(true))} disabled={starting}>
                {starting ? 'Starting camera…' : snapshot.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
              </button>
              <CameraHelp open={snapshot.camera === 'FAILED'} />
              {asking && (
                <CameraConsentDialog
                  title="Turn on the camera?"
                  lead="It checks your signing here. Nothing is recorded or saved."
                  confirmLabel="Use the camera"
                  declineLabel="Not now"
                  starting={starting}
                  onConfirm={enableCamera}
                  onDecline={() => setAsking(false)}
                  onShow={practice.prepareCamera}
                  hands={practice}
                />
              )}
            </div>
          )}
        </>
      )}
      {/* The design (Nov 29): the reference photo and the camera side by side, centred, before any status line. The
          camera stage is mounted for the whole activity so the camera adapter keeps its element between steps. */}
      <div className="compare">
        {target && reference && !selfCheck && (
          <div className="compare-item">
            <p className="compare-label" aria-hidden="true">
              Reference photo <span>Mirrored, like the camera</span>
            </p>
            <img src={reference.src} alt={reference.alt} width={300} className="mirrored-preview" />
          </div>
        )}
        <div className="compare-item" hidden={!target || !running || selfCheck}>
          <p className="compare-label" aria-hidden="true">
            Your camera <span>Browser only · not recorded</span>
          </p>
          <div className="camera-stage">
            <video ref={cameraVideo} className="mirrored-preview" hidden={!target || !running} autoPlay muted playsInline />
            {target && running && <GhostHandCanvas ref={canvas} />}
            {target && running && (
              <>
                <span className="cam-chip" aria-hidden="true">
                  <ShieldCheck size={12} /> Mirrored · Not recorded
                </span>
                <span className="cam-legend" aria-hidden="true">
                  {target.purpose === 'TRY' || reference ? (
                    <span>
                      <span className="legend-dash" /> Target hand
                    </span>
                  ) : (
                    <span />
                  )}
                  <span>
                    <span className="legend-solid" /> Your hand
                  </span>
                </span>
              </>
            )}
          </div>
        </div>
      </div>
      {target && snapshot && !selfCheck && running && (
        <div className="camera-status-row">
          <div className="camera-status-main">
            <p id="camera-status" aria-live="polite">
              {cameraLine(snapshot, target.purpose, parts)}
            </p>
            {!snapshot.completed && (snapshot.mode !== 'MOTION' || parts) && (
              <>
                <p className="hold-text">Hold progress: {Math.round(snapshot.holdProgress * 100)}%</p>
                <progress className="hold-bar" aria-hidden="true" value={Math.round(snapshot.holdProgress * 100)} max={100} />
              </>
            )}
          </div>
          {/* Without a place for Mon (quizzes, games), the camera writes his line itself. */}
          {!onMascotLine && (
            <p className="mascot-line" aria-live="polite">
              {monLine ? `Mascot: ${monLine}` : ''}
            </p>
          )}
          {snapshot.slowDevice && snapshot.mode === 'MOTION' && !snapshot.completed && (
            <p aria-live="polite">This device is processing slowly. If the movement is hard to complete, use Static Pose Fallback.</p>
          )}
          {target.sign.otherHand && <p>{TWO_HAND_NOTICE}</p>}
          <div className="camera-status-actions">
            {/* A compound sign's part line is the status line above, so the controls do not repeat it. */}
            <MotionFallbackControls
              snapshot={snapshot}
              onUseStaticFallback={() => setSnapshot(practice.useStaticFallback())}
              onBackToMotion={() => setSnapshot(practice.retry())}
            />
            <button
              type="button"
              className="hand-toggle"
              aria-pressed={snapshot.practiceHand === 'LEFT'}
              onClick={() => setSnapshot(practice.setPracticeHand(snapshot.practiceHand === 'LEFT' ? 'RIGHT' : 'LEFT'))}
            >
              Practice with left hand
            </button>
            {target.purpose === 'TRY' && snapshot.completed && (
              <button type="button" onClick={() => setSnapshot(practice.retry())}>
                Try again
              </button>
            )}
          </div>
          <p className="visually-hidden">
            {guideLegend(snapshot.mode)}
            {reference ? ' The reference photo is shown mirrored, like the camera.' : ''}
          </p>
        </div>
      )}
      {target && running && !selfCheck && prototypeNote && (
        <p className="prototype-badge">
          <Info aria-hidden="true" size={13} /> Prototype reference — pending FSL educator review
        </p>
      )}
    </div>
  );
}
