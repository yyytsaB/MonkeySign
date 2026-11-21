import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem, HandednessMode } from '../../../domain/content/catalog.types';
import type { PracticeSessionPort, PracticeSnapshot, SelfRating } from '../../../ports/inbound/practiceSessionPort';
import type { TrackerStartFailure } from '../../../ports/outbound/handTrackerPort';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';
import { guideLegend } from './ghostHandGeometry';
import { PoseRecorder, type DevRecorder } from './PoseRecorder';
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

const NOTICE_EN =
  'Camera runs only in this browser. No camera video or images are recorded, saved, or uploaded. If you are under 18, ask a parent, guardian, or teacher before enabling the camera, or choose Camera-Free Self-Check Mode. No name, age, email, or account is needed.';
const NOTICE_FIL =
  'Sa browser na ito lamang pinoproseso ang kamera. Walang video o larawan mula sa kamera ang nire-record, sine-save, o ina-upload. Kung wala ka pang 18 taong gulang, magpaalam muna sa magulang, tagapag-alaga, o guro bago buksan ang kamera, o piliin ang Camera-Free Self-Check Mode. Hindi kailangan ang pangalan, edad, email, o account.';
const NON_MANUAL_NOTE =
  'This sign relies on facial expressions and other non-manual grammar, which are not automatically scored. Compare yourself with the captioned reference instead.';
const SELF_CHECK_DONE = 'Self-check attempt complete — self-reported';
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';
const CAMERA_PAUSED = 'Camera paused. Select Enable camera to continue.';
const EXPERIMENTAL_MATCH = 'Experimental pose match complete';
const FALLBACK_NOTICE: Record<PracticeSnapshot['fallbackReason'], string> = {
  NONE: '',
  THREE_STRIKES: 'Motion verification switched to Static Pose Fallback after 3 attempts.',
  UNCALIBRATED_MOTION: 'Motion for this sign is not calibrated yet, so Static Pose Fallback is active.',
  SLOW_DEVICE: 'This device is processing slowly, so Static Pose Fallback is active.',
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
  if (snapshot.camera === 'FAILED') return CAMERA_ADVICE[snapshot.cameraFailure ?? 'UNSUPPORTED'];
  if (snapshot.camera === 'STOPPED') return CAMERA_PAUSED;
  if (snapshot.handMismatch) return 'Use the selected hand or change the practice hand';
  return FALLBACK_NOTICE[snapshot.fallbackReason];
}

const CAMERA_ADVICE: Record<TrackerStartFailure, string> = {
  PERMISSION_DENIED: 'Camera permission was denied. Allow camera access for this site and try again, or use Camera-Free Self-Check Mode.',
  NO_CAMERA: 'No camera was found. Connect a camera and try again, or use Camera-Free Self-Check Mode.',
  UNSUPPORTED: 'This browser cannot use a camera here. Try another browser, or use Camera-Free Self-Check Mode.',
  PLAYBACK_FAILED: 'The camera video could not start playing. Try again, or use Camera-Free Self-Check Mode.',
  MODEL_FAILED: 'Hand tracking could not run on this device. Try again, or use Camera-Free Self-Check Mode.',
};

/** Non-blocking watchdog notice; never claims a scored result. */
const slowNotice = (s: PracticeSnapshot) =>
  s.fallbackReason === 'SLOW_DEVICE'
    ? 'This device is processing slowly. Static Pose Fallback is active — or you can switch to Camera-Free Self-Check Mode.'
    : 'This device is processing slowly. You can switch to Camera-Free Self-Check Mode.';

const handName = (hand: HandednessMode) => (hand === 'LEFT' ? 'Left hand' : 'Right hand');

const modeLabel = (s: PracticeSnapshot) =>
  s.mode === 'MOTION' ? 'Motion Verification' : s.fallbackReason === 'NONE' ? 'Static Pose' : 'Static Pose Fallback';

/** Fields whose change is worth a React render; everything else stays in the loop. */
const VISIBLE_FIELDS = ['mode', 'fallbackReason', 'camera', 'cameraFailure', 'phase', 'practiceHand', 'detectedHand', 'handMismatch', 'completed', 'slowDevice'] as const;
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
  const enableCamera = async () => {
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
      <section aria-labelledby="practice-heading">
        <h2 id="practice-heading" ref={heading} tabIndex={-1}>
          Practice unavailable
        </h2>
        <p>This sign is not available for practice.</p>
        <button type="button" onClick={onBack}>
          Back to references
        </button>
      </section>
    );
  }

  const selfCheck = snapshot?.mode === 'SELF_CHECK';
  return (
    <section aria-labelledby="practice-heading">
      <h2 id="practice-heading" ref={heading} tabIndex={-1}>
        Practice {sign.englishMeaning}
      </h2>
      <button type="button" onClick={onBack}>
        Back to references
      </button>
      {/* Near the top so results, advice and "Camera paused" stay visible on small or zoomed screens. */}
      <p role="status">{statusText(snapshot, sign)}</p>

      {snapshot && !selfCheck && (
        <>
          <h3>Minor &amp; Guardian Privacy Notice</h3>
          <p>{NOTICE_EN}</p>
          <p lang="fil">{NOTICE_FIL}</p>
          {!running && (
            <button type="button" onClick={enableCamera} disabled={starting}>
              {starting ? 'Starting camera…' : snapshot.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
            </button>
          )}{' '}
          <button type="button" onClick={switchToSelfCheck}>
            Switch to Self-Check Mode (No Camera)
          </button>{' '}
          <button type="button" aria-pressed={snapshot.practiceHand === 'LEFT'} onClick={toggleLeftHand}>
            Practice with left hand
          </button>
          <p>Selected practice hand: {handName(snapshot.practiceHand)}</p>
          {running && (
            <>
              <h3 ref={modeHeading} tabIndex={-1}>
                {modeLabel(snapshot)}
              </h3>
              <p>Phase: {snapshot.phase}</p>
              <p>Detected hand: {snapshot.detectedHand ? handName(snapshot.detectedHand) : 'none'}</p>
              {snapshot.advice && <p aria-live="polite">{snapshot.advice.tip}</p>}
              {snapshot.slowDevice && <p aria-live="polite">{slowNotice(snapshot)}</p>}
              {snapshot.mode !== 'MOTION' && <p>Hold progress: {Math.round(snapshot.holdProgress * 100)}%</p>}
              {snapshot.mode === 'MOTION' && (
                <button type="button" onClick={useStaticFallback}>
                  Use Static Pose Fallback
                </button>
              )}
              {snapshot.completed && (
                <button type="button" ref={retryButton} onClick={retry}>
                  Retry
                </button>
              )}
            </>
          )}
          {/* Before the camera runs this is an empty 320x240 guide; it draws once frames arrive. */}
          <p>{guideLegend(snapshot.mode)}</p>
          <GhostHandCanvas ref={canvas} />
          {/* Present before Enable so the camera adapter has its element; shown only while running. */}
          <video ref={cameraVideo} className="mirrored-preview" hidden={!running} autoPlay muted playsInline />
        </>
      )}

      {snapshot && selfCheck && (
        <>
          <h3 ref={selfCheckHeading} tabIndex={-1}>
            Camera-Free Self-Check Mode
          </h3>
          {!snapshot.cameraEligible && <p>{NON_MANUAL_NOTE}</p>}
          <p>Watch the captioned reference below, practice the sign, then rate your attempt.</p>
          {snapshot.completed ? (
            <button type="button" ref={retryButton} onClick={retry}>
              Retry
            </button>
          ) : (
            <>
              <button type="button" onClick={() => rate('PRACTICED')}>
                I practiced this reference
              </button>{' '}
              <button type="button" onClick={() => rate('NEEDS_PRACTICE')}>
                I need more practice
              </button>
            </>
          )}
        </>
      )}

      {/* The literal DEV check keeps the recorder out of production bundles. */}
      {import.meta.env.DEV && devRecorder && <PoseRecorder recorder={devRecorder} sign={sign} snapshot={snapshot} latest={() => latest.current} />}

      <SignCard sign={sign} />
    </section>
  );
}
