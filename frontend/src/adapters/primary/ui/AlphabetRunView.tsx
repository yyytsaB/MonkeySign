import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { FslSignItem, HandednessMode } from '../../../domain/content/catalog.types';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import type { PracticeSessionPort, PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';
import { PrivacyNotice } from './PrivacyNotice';
import { cameraAdvice } from './CameraHelp';

export interface AlphabetRunViewProps {
  catalog: CatalogQueryPort;
  practice: PracticeSessionPort;
  /** Live camera element handed to the camera adapter by the composition root. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
}

/** Camera-scored alphabet letters in catalog order (A to Z). */
const runLetters = (catalog: CatalogQueryPort) =>
  catalog
    .loadFslCatalog()
    .modules.flatMap((m) => m.signs)
    .filter((s) => s.category === 'ALPHABET' && s.targetPose);

/** Re-render only when something shown changes; the canvas draws every frame on its own. */
const sameShown = (a: PracticeSnapshot, b: PracticeSnapshot) =>
  a.signId === b.signId &&
  a.camera === b.camera &&
  a.phase === b.phase &&
  a.detectedHand === b.detectedHand &&
  a.handMismatch === b.handMismatch &&
  a.advice?.code === b.advice?.code;

/** After each match: time to read the next photo and change the hand before scoring resumes. */
const GET_READY_MS = 1500;

const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
const CAMERA_PAUSED = 'Camera paused. Select Enable camera to continue.';

const photoOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;
const handName = (hand: HandednessMode | null) => (hand === 'LEFT' ? 'Left hand' : hand === 'RIGHT' ? 'Right hand' : 'none');

/**
 * Hosted team check of every letter target (reachable only via ?alphabetRun=1): sign A to Z in order; the next letter unlocks only after the
 * current one holds a match. The camera keeps running between letters.
 */
export default function AlphabetRunView({ catalog, practice, cameraVideo }: AlphabetRunViewProps) {
  const letters = useMemo(() => runLetters(catalog), [catalog]);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [gettingReady, setGettingReady] = useState(false);
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();
  // The loop reads the live position without re-subscribing on every letter.
  const position = useRef({ index: 0, finished: false, readyAt: 0 });
  const running = snapshot?.camera === 'RUNNING';
  const sign = letters[index];

  useEffect(() => {
    if (letters.length === 0) return;
    setSnapshot(practice.open(letters[0].id));
    return () => practice.close();
  }, [practice, letters]);

  useEffect(() => heading.current?.focus(), []);

  // A hidden or unloading page stops the camera; coming back needs Enable camera (never auto-restarts).
  useEffect(() => {
    if (letters.length === 0) return;
    const interrupt = () => setSnapshot(practice.interrupt());
    const onVisibility = () => document.visibilityState === 'hidden' && interrupt();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', interrupt);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', interrupt);
    };
  }, [practice, letters]);

  useEffect(() => {
    if (!running) return;
    let frameId = 0;
    const loop = (now: number) => {
      const at = position.current;
      // Nothing is sampled or scored during the get-ready pause, so a held previous letter cannot carry over.
      if (now < at.readyAt) {
        frameId = requestAnimationFrame(loop);
        return;
      }
      if (at.readyAt) {
        at.readyAt = 0; // the pause just ended: one state update, not one per frame
        setGettingReady(false);
      }
      let next = practice.sampleFrame(now);
      if (canvas.current && !at.finished) drawGhostHand(canvas.current, next, letters[at.index]);
      if (next.completed && !at.finished) {
        if (at.index + 1 < letters.length) {
          at.index += 1;
          at.readyAt = now + GET_READY_MS;
          next = practice.continueWith(letters[at.index].id) ?? next;
          setIndex(at.index);
          setGettingReady(true);
        } else {
          at.finished = true;
          setFinished(true);
        }
      }
      setSnapshot((shown) => (shown && sameShown(shown, next) ? shown : next));
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [running, practice, letters]);

  const enableCamera = async () => setSnapshot(await practice.enableCamera());
  const restart = () => {
    position.current = { index: 0, finished: false, readyAt: performance.now() + GET_READY_MS };
    setIndex(0);
    setGettingReady(true);
    setFinished(false);
    setSnapshot(practice.continueWith(letters[0].id));
  };

  const header = (
    <header className="app-header">
      <p>Filipino Sign Language (FSL)</p>
      <a href="/">Exit alphabet run</a>
    </header>
  );
  if (!sign) {
    return (
      <>
        {header}
        <main>
          <h1 ref={heading} tabIndex={-1}>
            Alphabet run
          </h1>
          <p>No camera-scored alphabet letters are available.</p>
        </main>
      </>
    );
  }
  const signed = letters.slice(0, finished ? letters.length : index).map((s) => s.fslGloss);
  const previous = letters[index - 1];
  const status = finished
    ? `All ${letters.length} letters signed in order`
    : snapshot?.camera === 'FAILED'
      ? cameraAdvice(snapshot.cameraFailure)
      : snapshot?.camera === 'STOPPED'
        ? CAMERA_PAUSED
        : gettingReady
          ? `${previous ? `${previous.englishMeaning} matched. ` : ''}Get ready for ${sign.englishMeaning}`
          : `Sign ${sign.englishMeaning}`;
  const photo = photoOf(sign);

  return (
    <>
      {header}
      <main>
        <h1 ref={heading} tabIndex={-1}>
          Alphabet run
        </h1>
        <p>
          <strong>{PROTOTYPE_BADGE}</strong>
        </p>
        {/* Instructions and the notice are needed before permission; while signing, the comparison comes first. */}
        {!running && (
          <>
            <p>
              Sign each letter from A to Z in order with your right hand. Hold each letter still for 2 seconds to lock
              it in; the next letter unlocks only after that, with a short pause to get ready. The letter targets are
              unreviewed prototypes.
            </p>
            <PrivacyNotice heading="h2" onShow={practice.prepareCamera} cameraFailed={snapshot?.camera === 'FAILED'} />
            <p>
              <a href="/?module=alphabet-a-m">Practise the alphabet without a camera</a>
            </p>
          </>
        )}
        <progress aria-label="Alphabet progress" value={signed.length} max={letters.length} />
        <p>
          Letter {index + 1} of {letters.length}: {sign.fslGloss}
        </p>
        <p>Signed so far: {signed.length ? signed.join(' ') : 'none'}</p>
        {running && (
          <>
            <p>Phase: {snapshot.phase}</p>
            <p>Detected hand: {handName(snapshot.detectedHand)}</p>
            <p aria-live="polite">{snapshot.handMismatch ? 'Use your right hand.' : (snapshot.advice?.tip ?? '')}</p>
          </>
        )}
        {/* Reference and camera side by side (stacked on narrow screens); both mirrored so they compare directly. */}
        <div className="compare">
          {photo && (
            <img src={photo} alt={`Reference photo for ${sign.englishMeaning}`} width={240} className="mirrored-preview" />
          )}
          <div className="camera-stage">
            <video ref={cameraVideo} className="mirrored-preview" hidden={!running} autoPlay muted playsInline />
            {running && <GhostHandCanvas ref={canvas} />}
          </div>
        </div>
        <p>Guide: dashed line is the target hand, solid line is your hand. The reference photo is shown mirrored.</p>
        <div className="step-actions">
          <p role="status">{status}</p>
          {!running && (
            <button type="button" onClick={enableCamera}>
              {snapshot?.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
            </button>
          )}{' '}
          <button type="button" onClick={restart} disabled={!running}>
            Restart from A
          </button>
        </div>
      </main>
    </>
  );
}
