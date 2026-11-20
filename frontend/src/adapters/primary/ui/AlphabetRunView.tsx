import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import type { PracticeSessionPort, PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';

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

const photoOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;
const handName = (hand: string | null) => (hand === 'LEFT' ? 'Left hand' : hand === 'RIGHT' ? 'Right hand' : 'none');

/**
 * DEV-only check of every letter target: sign A to Z in order; the next letter unlocks only after the
 * current one holds a match. The camera keeps running between letters.
 */
export default function AlphabetRunView({ catalog, practice, cameraVideo }: AlphabetRunViewProps) {
  const letters = useMemo(() => runLetters(catalog), [catalog]);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();
  // The loop reads the live position without re-subscribing on every letter.
  const position = useRef({ index: 0, finished: false });
  const running = snapshot?.camera === 'RUNNING';
  const sign = letters[index];

  useEffect(() => {
    if (letters.length === 0) return;
    setSnapshot(practice.open(letters[0].id));
    return () => practice.close();
  }, [practice, letters]);

  useEffect(() => heading.current?.focus(), []);

  useEffect(() => {
    if (!running) return;
    let frameId = 0;
    const loop = (now: number) => {
      const at = position.current;
      let next = practice.sampleFrame(now);
      if (canvas.current && !at.finished) drawGhostHand(canvas.current, next, letters[at.index]);
      if (next.completed && !at.finished) {
        if (at.index + 1 < letters.length) {
          at.index += 1;
          next = practice.continueWith(letters[at.index].id) ?? next;
          setIndex(at.index);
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
    position.current = { index: 0, finished: false };
    setIndex(0);
    setFinished(false);
    setSnapshot(practice.continueWith(letters[0].id));
  };

  if (!sign) return <p>No camera-scored alphabet letters are available.</p>;
  const signed = letters.slice(0, finished ? letters.length : index).map((s) => s.fslGloss);
  const status = finished ? `All ${letters.length} letters signed in order` : `Sign ${sign.englishMeaning}`;
  const photo = photoOf(sign);

  return (
    <main>
      <h1 ref={heading} tabIndex={-1}>
        Alphabet run
      </h1>
      <p>
        Development check of the unreviewed letter targets: sign each letter from A to Z in order with your right hand.
        The next letter unlocks only after the current letter matches. The camera runs only in this browser; nothing is
        recorded or uploaded.
      </p>
      <p>
        <a href="/">Exit alphabet run</a>
      </p>
      <p>
        Letter {index + 1} of {letters.length}: {sign.fslGloss}
      </p>
      <p role="status">{status}</p>
      <p>Signed so far: {signed.length ? signed.join(' ') : 'none'}</p>
      {!running && (
        <button type="button" onClick={enableCamera}>
          {snapshot?.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
        </button>
      )}{' '}
      <button type="button" onClick={restart} disabled={!running}>
        Restart from A
      </button>
      {running && (
        <>
          <p>Phase: {snapshot.phase}</p>
          <p>Detected hand: {handName(snapshot.detectedHand)}</p>
          <p>{snapshot.handMismatch ? 'Use your right hand.' : (snapshot.advice?.tip ?? '')}</p>
        </>
      )}
      {/* Reference and camera side by side; both mirrored like a mirror so they compare directly. */}
      <p>
        {photo && (
          <img src={photo} alt={`Reference photo for ${sign.englishMeaning}`} width={240} className="mirrored-preview" />
        )}{' '}
        <video ref={cameraVideo} className="mirrored-preview" hidden={!running} autoPlay muted playsInline />{' '}
        {running && <GhostHandCanvas ref={canvas} />}
      </p>
      <p>Guide: dashed line is the target hand, solid line is your hand. The reference photo is shown mirrored.</p>
    </main>
  );
}
