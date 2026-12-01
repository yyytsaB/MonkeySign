import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { PracticeSessionPort, PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { CAMERA_PAUSED } from './CameraHelp';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';

export interface NicknameCameraProps {
  practice: PracticeSessionPort;
  /** Live camera element handed to the camera adapter by the composition root: mounted for the whole screen. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** The letters it can read, A to Z. */
  letters: readonly FslSignItem[];
  /** The camera was started (after the notice): read letters until it is turned off. */
  on: boolean;
  /** Each finished read, once: one sign id, or two to four letters too close to call. */
  onRead: (ids: readonly string[]) => void;
  /** The status while a ready hand is not holding a letter (what was added, what to do next). */
  idleLine: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** The quick check (Was that M or N?), beside the camera (under it on a narrow screen). */
  children?: ReactNode;
}

/** Re-render only when something shown changes; the guide canvas draws every frame on its own. */
const sameShown = (a: PracticeSnapshot, b: PracticeSnapshot) =>
  a.camera === b.camera &&
  a.handMismatch === b.handMismatch &&
  a.practiceHand === b.practiceHand &&
  a.advice?.code === b.advice?.code &&
  a.reading?.read === b.reading?.read &&
  Math.round(a.holdProgress * 10) === Math.round(b.holdProgress * 10);

function statusLine(s: PracticeSnapshot, idle: string) {
  if (s.handMismatch) return 'Use the selected hand, or change the practice hand.';
  if (!s.advice) return 'Show your hand to the camera.';
  if (s.advice.code !== 'READY') return s.advice.tip;
  return s.holdProgress > 0 && !s.reading?.read ? 'Hold it still…' : idle;
}

/**
 * The nickname's camera (user decision, Dec 1): it reads whichever letter the learner holds, with no letter picked
 * first. Paused when the page is hidden (Enable camera resumes), and closed when the screen unmounts.
 */
export function NicknameCamera({ practice, cameraVideo, letters, on, onRead, idleLine, headingRef, children }: NicknameCameraProps) {
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();
  const [starting, setStarting] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  }, [onRead]);

  useEffect(() => () => practice.close(), [practice]); // leaving the screen stops the camera

  useEffect(() => {
    setSnapshot(on ? practice.readLetters(letters.map((l) => l.id)) : undefined);
  }, [on, practice, letters]);

  // A hidden or unloading page stops the camera; coming back needs Enable camera (never auto-restarts).
  useEffect(() => {
    if (!on) return;
    const interrupt = () => setSnapshot(practice.interrupt());
    const onVisibility = () => document.visibilityState === 'hidden' && interrupt();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', interrupt);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', interrupt);
    };
  }, [on, practice]);

  const running = on && snapshot?.camera === 'RUNNING';
  useEffect(() => {
    if (!running) return;
    let frameId = 0;
    let reported = false;
    const loop = (now: number) => {
      const next = practice.sampleFrame(now);
      if (canvas.current) drawGhostHand(canvas.current, next, letters[0], false);
      setSnapshot((shown) => (shown && sameShown(shown, next) ? shown : next));
      const done = next.reading?.read ?? null;
      if (done && !reported) read.current(done);
      reported = done !== null;
      if (next.camera === 'RUNNING') frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [running, practice, letters]);

  const resume = async () => {
    setStarting(true);
    try {
      setSnapshot(await practice.enableCamera());
      headingRef.current?.focus();
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="lesson-camera nickname-camera" hidden={!on}>
      <h3 ref={headingRef} tabIndex={-1}>
        Sign each letter
      </h3>
      <p className="camera-instruction">
        Hold each letter still: it is added when the camera reads it. For a double letter, lower your hand, then sign it
        again.
      </p>
      {on && snapshot && !running && (
        <div className="camera-enable">
          <p>{CAMERA_PAUSED}</p>
          <button type="button" className="primary" onClick={resume} disabled={starting}>
            {starting ? 'Starting camera…' : 'Enable camera'}
          </button>
        </div>
      )}
      <div className="compare">
        <div className="compare-item" hidden={!running}>
          <p className="compare-label" aria-hidden="true">
            Your camera <span>Browser only · not recorded</span>
          </p>
          <div className="camera-stage">
            <video ref={cameraVideo} className="mirrored-preview" hidden={!running} autoPlay muted playsInline />
            {running && <GhostHandCanvas ref={canvas} />}
            {running && (
              <span className="cam-chip" aria-hidden="true">
                <ShieldCheck size={12} /> Mirrored · Not recorded
              </span>
            )}
          </div>
        </div>
        {running && children}
      </div>
      {running && snapshot && (
        <div className="camera-status-row">
          <div className="camera-status-main">
            <p id="camera-status" aria-live="polite">
              {statusLine(snapshot, idleLine)}
            </p>
            <p className="hold-text">Hold progress: {Math.round(snapshot.holdProgress * 100)}%</p>
            <progress className="hold-bar" aria-hidden="true" value={Math.round(snapshot.holdProgress * 100)} max={100} />
          </div>
          <div className="camera-status-actions">
            <button
              type="button"
              className="hand-toggle"
              aria-pressed={snapshot.practiceHand === 'LEFT'}
              onClick={() => setSnapshot(practice.setPracticeHand(snapshot.practiceHand === 'LEFT' ? 'RIGHT' : 'LEFT'))}
            >
              {snapshot.practiceHand === 'LEFT' ? 'Practice with right hand' : 'Practice with left hand'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
