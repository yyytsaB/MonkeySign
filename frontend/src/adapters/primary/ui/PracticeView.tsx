import { Camera, Check, EyeOff, Hand, RotateCcw, ShieldCheck } from 'lucide-react';
import { PeekMon } from './Mascot';
import { ActivityTopBar } from './ActivityTopBar';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem, HandednessMode } from '../../../domain/content/catalog.types';
import type { PracticeSessionPort, PracticeSnapshot, SelfRating } from '../../../ports/inbound/practiceSessionPort';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';
import { guideLegend, TWO_HAND_NOTICE } from './ghostHandGeometry';
import { MotionFallbackControls } from './MotionFallbackControls';
import { PoseRecorder, type DevRecorder } from './PoseRecorder';
import { CameraConsentDialog } from './CameraChoice';
import { CameraHelp } from './CameraHelp';
import { CAMERA_PAUSED, cameraAdvice } from './CameraHelp';
import { SignCard } from './SignReference';

export interface PracticeViewProps {
  practice: PracticeSessionPort;
  /** Undefined when the requested sign is unknown or filtered out. */
  sign: FslSignItem | undefined;
  /** Live camera element handed to the camera adapter by the composition root. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** DEV + ?devRecord=1 only. */
  devRecorder?: DevRecorder;
  onBack: () => void;
}

const NON_MANUAL_NOTE =
  'This sign relies on facial expressions and other non-manual grammar, which are not automatically scored. Compare yourself with the captioned reference instead.';
const SELF_CHECK_DONE = 'Self-check attempt complete — self-reported';
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';
const EXPERIMENTAL_MATCH = 'Match complete — a practice check, not a test of fluency';
const FALLBACK_NOTICE: Record<PracticeSnapshot['fallbackReason'], string> = {
  NONE: '',
  UNCALIBRATED_MOTION: 'Motion for this sign is not calibrated yet, so Static Pose Fallback is active.',
  MANUAL_TOGGLE: 'Static Pose Fallback is active.',
};

/** One written status line: completion first, then what the learner should change. */
function statusText(snapshot: PracticeSnapshot | undefined, sign: FslSignItem): string {
  if (!snapshot) return '';
  if (snapshot.mode === 'SELF_CHECK') return snapshot.completed ? SELF_CHECK_DONE : '';
  if (snapshot.completed) {
    const match = sign.creditSource.verificationStatus === 'PROTOTYPE_SEED' ? PROTOTYPE_MATCH : EXPERIMENTAL_MATCH;
    // The result stays latched, but the learner still needs to know the camera stopped.
    return snapshot.camera === 'STOPPED' ? `${match}. ${CAMERA_PAUSED}` : match;
  }
  if (snapshot.camera === 'FAILED') return cameraAdvice(snapshot.cameraFailure, 'use Camera-Free Self-Check Mode');
  if (snapshot.camera === 'STOPPED') return CAMERA_PAUSED;
  if (snapshot.handMismatch) return 'Use the selected hand or change the practice hand';
  return FALLBACK_NOTICE[snapshot.fallbackReason];
}

/** Non-blocking watchdog notice; never claims a scored result. */
const slowNotice = (s: PracticeSnapshot) =>
  s.mode === 'MOTION'
    ? 'This device is processing slowly. If the movement is hard to complete, use Static Pose Fallback — or switch to Camera-Free Self-Check Mode.'
    : 'This device is processing slowly. You can switch to Camera-Free Self-Check Mode.';

const handName = (hand: HandednessMode) => (hand === 'LEFT' ? 'Left hand' : 'Right hand');

const modeLabel = (s: PracticeSnapshot) =>
  s.mode === 'MOTION' ? 'Motion Verification' : s.fallbackReason === 'NONE' ? 'Static Pose' : 'Static Pose Fallback';

/** Movement steps for a motion sign whose reference is a still photo (e.g. J and Z), surfaced directly in Self-Check. */
const motionGuideFor = (sign: FslSignItem): string | null => {
  if (sign.scoringMode !== 'MOTION_SEQUENCE' || sign.referenceMedia.some((m) => m.type === 'VIDEO')) return null;
  const note = sign.fslUsageNote.trim();
  if (!note) return null;
  const match = /Camera check:\s*(.+)$/i.exec(note);
  const steps = match ? match[1].trim() : note;
  return steps ? `${steps[0].toUpperCase()}${steps.slice(1)}` : null;
};

/** Fields whose change is worth a React render; everything else stays in the loop. */
const VISIBLE_FIELDS = ['mode', 'fallbackReason', 'camera', 'cameraFailure', 'phase', 'practiceHand', 'detectedHand', 'handMismatch', 'completed', 'slowDevice', 'failedMotionAttempts', 'readyToMove'] as const;
/** Numeric readouts (hold progress) re-render at most 5 times a second. */
const NUMBERS_EVERY_MS = 200;
const sameVisible = (a: PracticeSnapshot, b: PracticeSnapshot) =>
  VISIBLE_FIELDS.every((k) => a[k] === b[k]) && a.advice?.code === b.advice?.code;

export default function PracticeView({ practice, sign, cameraVideo, devRecorder, onBack }: PracticeViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();
  // Newest loop sample; React state only re-renders on visible changes.
  const latest = useRef<PracticeSnapshot | undefined>(undefined);
  const numbersShownAt = useRef(0);
  const [starting, setStarting] = useState(false);
  const running = snapshot?.camera === 'RUNNING';

  // One attempt per mounted sign; closing on unmount also survives StrictMode's double mount.
  useEffect(() => {
    setSnapshot(sign && practice.open(sign.id));
    return () => practice.close();
  }, [practice, sign]);

  useEffect(() => heading.current?.focus(), []);

  // After an action removes the control just used, focus moves to what comes next (keyboard users never land on <body>).
  const modeHeading = useRef<HTMLHeadingElement>(null);
  const selfCheckHeading = useRef<HTMLHeadingElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<RefObject<HTMLElement | null> | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    target?.current?.focus();
  });

  // A hidden or unloading page stops the camera; coming back needs an explicit Enable (never auto-restarts).
  useEffect(() => {
    if (!sign) return; // unavailable sign: no attempt to interrupt
    const interrupt = () => setSnapshot(practice.interrupt());
    const onVisibility = () => document.visibilityState === 'hidden' && interrupt();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', interrupt);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', interrupt);
    };
  }, [practice, sign]);

  // One rAF loop while the camera runs: sample, draw, and re-render only on visible changes.
  useEffect(() => {
    if (!running || !sign) return;
    let frameId = 0;
    const loop = (now: number) => {
      const next = practice.sampleFrame(now);
      latest.current = next;
      if (canvas.current) drawGhostHand(canvas.current, next, sign);
      const numbersDue = now - numbersShownAt.current >= NUMBERS_EVERY_MS;
      setSnapshot((shown) => {
        if (shown && sameVisible(shown, next) && (!numbersDue || shown.holdProgress === next.holdProgress)) return shown;
        numbersShownAt.current = now;
        return next;
      });
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frameId);
      // Stopped: clear the guide rather than leave a stale live hand on it.
      const c = canvas.current;
      c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    };
  }, [running, practice, sign]);

  const act = (next: PracticeSnapshot, focus: RefObject<HTMLElement | null> | null) => {
    focusNext.current = focus;
    setSnapshot(next);
  };
  const switchToSelfCheck = () => act(practice.switchToSelfCheck(), selfCheckHeading);
  const rate = (rating: SelfRating) => act(practice.rateSelfCheck(rating), retryButton);
  const retry = () => act(practice.retry(), snapshot?.mode === 'SELF_CHECK' ? selfCheckHeading : modeHeading);
  // The privacy notice is read once, in the consent dialog, before the first permission request.
  const [consented, setConsented] = useState(false);
  const [asking, setAsking] = useState(false);
  // The hand tracker downloads while the learner looks at the page (S1: ready by the time the camera starts).
  const cameraSign = Boolean(snapshot && snapshot.mode !== 'SELF_CHECK' && snapshot.cameraEligible !== false);
  useEffect(() => {
    if (cameraSign) practice.prepareCamera(); // never for a self-check sign: no camera is offered there
  }, [practice, cameraSign]);
  const enableCamera = async () => {
    setAsking(false);
    setConsented(true);
    setStarting(true); // one start at a time: the button waits for this one to finish
    try {
      const next = await practice.enableCamera();
      act(next, next.camera === 'RUNNING' ? modeHeading : null); // on failure the button stays, relabelled, with focus
    } finally {
      setStarting(false);
    }
  };
  const toggleLeftHand = () => setSnapshot(practice.setPracticeHand(snapshot?.practiceHand === 'LEFT' ? 'RIGHT' : 'LEFT'));
  const useStaticFallback = () => act(practice.useStaticFallback(), modeHeading);

  if (!sign) {
    return (
      <section aria-labelledby="practice-heading" className="lesson-screen">
        <ActivityTopBar large headingId="practice-heading" headingRef={heading} title="Practice unavailable" leaveLabel="Back to references" onLeave={onBack} />
        <p>This sign is not available for practice.</p>
      </section>
    );
  }

  const selfCheck = snapshot?.mode === 'SELF_CHECK';
  const hasVideo = sign.referenceMedia.some((m) => m.type === 'VIDEO');
  const motionGuide = motionGuideFor(sign);
  const reference = <SignCard sign={sign} variant="reference" />;
  return (
    <section aria-labelledby="practice-heading" className="practice-page lesson-screen">
      <ActivityTopBar large headingId="practice-heading" headingRef={heading} title={`Practice ${sign.englishMeaning}`} leaveLabel="Back to references" onLeave={onBack} />
      {/* Near the top so results, advice and "Camera paused" stay visible on small or zoomed screens. */}
      <p role="status" className="practice-status">
        {statusText(snapshot, sign)}
      </p>

      {/* The Neon pass 4 split: the camera stage first and the reference beside it; with no camera, the reference
          (often a captioned video) first and the self-check beside it: watch, practise, rate. */}
      <div className={selfCheck ? 'practice-split is-self-check' : 'practice-split'}>
      {selfCheck && reference}
      {snapshot && !selfCheck && (
        <section aria-label="Camera practice" className="stage-card">
          <p className="stage-lead">
            <ShieldCheck aria-hidden="true" size={16} /> The camera checks your sign in this browser. Nothing is recorded or saved.
          </p>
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
          <div className="camera-stage">
            {/* Present before Enable so the camera adapter has its element; shown only while running. */}
            <video ref={cameraVideo} className="mirrored-preview" hidden={!running} autoPlay muted playsInline />
            <GhostHandCanvas ref={canvas} />
            {/* Before the camera runs: Mon covers his eyes over the empty guide (decoration; the button says it). */}
            {!running && (
              <span className="camera-placeholder" aria-hidden="true">
                <PeekMon size={96} />
                <span>Your camera shows here once you turn it on.</span>
              </span>
            )}
          </div>
          <p className="guide-bar">
            <span>{guideLegend(snapshot.mode)}</span>
            <span className="hand-status">Selected practice hand: {handName(snapshot.practiceHand)}</span>
          </p>
          {sign.otherHand && snapshot.mode !== 'SELF_CHECK' && <p>{TWO_HAND_NOTICE}</p>}
          {running && (
            <div className="practice-live">
              <h3 ref={modeHeading} tabIndex={-1}>
                {modeLabel(snapshot)}
              </h3>
              <p>Phase: {snapshot.phase}</p>
              <p>Detected hand: {snapshot.detectedHand ? handName(snapshot.detectedHand) : 'none'}</p>
              {snapshot.advice && <p aria-live="polite">{snapshot.advice.tip}</p>}
              {snapshot.slowDevice && <p aria-live="polite">{slowNotice(snapshot)}</p>}
              {(snapshot.mode !== 'MOTION' || sign.targetMotion?.parts) && <p>Hold progress: {Math.round(snapshot.holdProgress * 100)}%</p>}
              <MotionFallbackControls snapshot={snapshot} onUseStaticFallback={useStaticFallback} onBackToMotion={retry} parts={sign.targetMotion?.parts} />
              {snapshot.completed && (
                <button type="button" ref={retryButton} onClick={retry}>
                  Retry
                </button>
              )}
            </div>
          )}
          <div className="stage-actions">
            {!running && (
              <button type="button" className="primary" onClick={() => (consented ? enableCamera() : setAsking(true))} disabled={starting}>
                <Camera aria-hidden="true" size={18} />
                {starting ? 'Starting camera…' : snapshot.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
              </button>
            )}
            <button type="button" className="hand-toggle" aria-pressed={snapshot.practiceHand === 'LEFT'} onClick={toggleLeftHand}>
              <Hand aria-hidden="true" size={18} /> Practice with left hand
            </button>
          </div>
          <div className="stage-foot">
            <button type="button" onClick={switchToSelfCheck}>
              Switch to Self-Check Mode (No Camera)
            </button>
            <CameraHelp open={snapshot.camera === 'FAILED'} />
          </div>
        </section>
      )}

      {snapshot && selfCheck && (
        <section aria-labelledby="self-check-heading" className="stage-card self-check-card">
          <p className="self-check-kicker">
            <EyeOff aria-hidden="true" size={15} /> Self-check · No camera required
          </p>
          <h3 id="self-check-heading" ref={selfCheckHeading} tabIndex={-1}>
            Camera-Free Self-Check Mode
          </h3>
          {!snapshot.cameraEligible && <p>{NON_MANUAL_NOTE}</p>}
          <p className="self-check-step">
            {hasVideo
              ? 'Watch the captioned reference, practice the sign, then rate your attempt.'
              : motionGuide
                ? 'Follow the movement steps and reference photo, practice the sign, then rate your attempt.'
                : 'Study the reference photo, practice the sign, then rate your attempt.'}
          </p>
          {motionGuide && (
            <p className="self-check-motion">
              <strong>Movement steps:</strong> {motionGuide}
            </p>
          )}
          {snapshot.completed ? (
            <button type="button" ref={retryButton} onClick={retry}>
              Retry
            </button>
          ) : (
            <div className="self-check-rating">
              <button type="button" className="success" onClick={() => rate('PRACTICED')}>
                <Check aria-hidden="true" size={18} /> I practiced this reference
              </button>
              <button type="button" onClick={() => rate('NEEDS_PRACTICE')}>
                <RotateCcw aria-hidden="true" size={18} /> I need more practice
              </button>
            </div>
          )}
        </section>
      )}
      {!selfCheck && reference}
      </div>

      {/* The literal DEV check keeps the recorder out of production bundles. */}
      {import.meta.env.DEV && devRecorder && <PoseRecorder recorder={devRecorder} sign={sign} snapshot={snapshot} latest={() => latest.current} />}
    </section>
  );
}
