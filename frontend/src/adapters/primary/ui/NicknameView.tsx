import { Camera, Check, LayoutGrid, Undo2 } from 'lucide-react';
import { ActivityTopBar } from './ActivityTopBar';
import { Mascot } from './Mascot';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import { displayNickname, NICKNAME_MAX, NICKNAME_MIN } from '../../../domain/progress/nickname';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { CameraHelp, cameraAdvice } from './CameraHelp';
import { LetterSlots } from './LetterSlots';
import { NicknameCamera } from './NicknameCamera';
import { CameraConsentDialog } from './CameraChoice';

export interface NicknameViewProps {
  /** The alphabet's letter signs, A to Z. */
  letters: readonly FslSignItem[];
  /** Camera letter checks (the lessons' practice session, with its longer hold). */
  practice: PracticeSessionPort;
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** Saves the letters ("ANNA"); the app then leaves the screen. */
  onSave: (letters: string) => void;
  /** Leaves without saving: any old nickname stays. */
  onBack: () => void;
}

/** OFF: tiles add letters. ASK: the privacy notice before the camera. ON: the camera reads each signed letter. */
type CameraMode = 'OFF' | 'ASK' | 'STARTING' | 'ON';

const photoOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION');

/** "M or N", "R, U or V". */
const orList = (glosses: readonly string[]) => `${glosses.slice(0, -1).join(', ')} or ${glosses[glosses.length - 1]}`;

/**
 * Spell an optional nickname in FSL letters, then confirm it. Kept only on this device. With the camera there is
 * nothing to pick (user decision, Dec 1: the learner has mastered A to Z): the camera reads each held letter, Mon asks
 * when look-alikes are too close to call, Undo fixes a misread, and a double letter is signed again after a drop.
 */
export default function NicknameView({ letters, practice, cameraVideo, onSave, onBack }: NicknameViewProps) {
  const [word, setWord] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [camera, setCamera] = useState<CameraMode>('OFF');
  const [cameraNote, setCameraNote] = useState('');
  // Letters too close to call: Mon asks which one was meant.
  const [choices, setChoices] = useState<readonly FslSignItem[] | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const signHeading = useRef<HTMLHeadingElement>(null);
  const choiceQuestion = useRef<HTMLParagraphElement>(null);
  // Focus starts on the heading, moves to the question when Done asks it, and back to the heading on Start over.
  useEffect(() => {
    if (confirming) question.current?.focus();
    else heading.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (camera === 'ON') signHeading.current?.focus();
  }, [camera]);
  useEffect(() => {
    if (choices) choiceQuestion.current?.focus();
  }, [choices]);

  const startCamera = async () => {
    setCamera('STARTING');
    setCameraNote('');
    practice.open(letters[0].id);
    const next = await practice.enableCamera();
    if (next.camera === 'RUNNING') return setCamera('ON');
    practice.close();
    setCamera('OFF');
    setCameraNote(cameraAdvice(next.cameraFailure, 'pick the letters instead'));
  };
  const useTiles = () => {
    if (camera === 'ON') practice.close(); // back to the tiles: the camera stops
    setChoices(null);
    setAdded(null);
    setCamera('OFF');
  };
  const add = useCallback((letter: FslSignItem) => {
    setWord((w) => (w.length < NICKNAME_MAX ? w + letter.fslGloss : w));
    setAdded(letter.fslGloss);
  }, []);
  // A read letter is added at once; look-alikes too close to call wait for the learner's choice.
  const onRead = useCallback(
    (ids: readonly string[]) => {
      const read = ids.flatMap((id) => letters.filter((l) => l.id === id));
      if (read.length === 1) {
        add(read[0]);
        practice.continueReading();
      } else setChoices(read);
    },
    [letters, practice, add],
  );
  const choose = (letter: FslSignItem | null) => {
    if (letter) add(letter);
    setChoices(null);
    practice.continueReading();
    signHeading.current?.focus();
  };

  const full = word.length >= NICKNAME_MAX;
  const signing = camera === 'ON';
  const asked = choices && orList(choices.map((c) => c.fslGloss));
  return (
    <section aria-labelledby="nickname-heading" className="lesson-screen nickname-screen">
      <ActivityTopBar large headingId="nickname-heading" headingRef={heading} title="Choose a nickname" leaveLabel="Back" onLeave={onBack} />
      {confirming ? (
        <div role="group" aria-labelledby="nickname-question">
          <p id="nickname-question" ref={question} tabIndex={-1}>
            Call you <strong>{displayNickname(word)}</strong>? It is saved only on this device.
          </p>
          <button type="button" onClick={() => onSave(word)}>
            Yes, save it
          </button>{' '}
          <button
            type="button"
            onClick={() => {
              setWord('');
              setConfirming(false);
            }}
          >
            Start over
          </button>{' '}
          <button type="button" onClick={onBack}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          <p className="nickname-intro">
            Fingerspell a nickname for Mon to greet you by, one letter at a time ({NICKNAME_MIN} to {NICKNAME_MAX}{' '}
            letters). It is saved only on this device, never sent anywhere.
          </p>
          {/* The Neon pass 4 design: Mon beside the letter slots and a count of letters. */}
          <div className="nickname-slots">
            <Mascot pose="sign" size={68} />
            <LetterSlots word={word} done={word.length} total={Math.min(NICKNAME_MAX, word.length + 2)} />
            <span className="nickname-count">
              {word.length} / {NICKNAME_MAX} letters
            </span>
          </div>
          <p role="status" className="visually-hidden">
            Your nickname so far: {word ? word.split('').join(' · ') : 'nothing yet'}
          </p>
          {full && <p>{NICKNAME_MAX} letters is the most.</p>}
          {camera === 'OFF' && cameraNote && (
            <>
              <p>{cameraNote}</p>
              <CameraHelp open />
            </>
          )}
          {(camera === 'ASK' || camera === 'STARTING') && (
            <CameraConsentDialog
              title="Sign the letters with the camera?"
              lead="Sign each letter and hold it still: it is added when the camera reads it. Prototype letters, pending FSL educator review."
              confirmLabel="Use the camera"
              declineLabel="Pick the letters instead"
              starting={camera === 'STARTING'}
              onConfirm={startCamera}
              onDecline={useTiles}
              onShow={practice.prepareCamera}
              hands={practice}
            />
          )}
          {!signing && (
            <div className="choices letter-tiles" role="group" aria-label="Letter tiles">
              {letters.map((sign) => (
                <LetterTile key={sign.id} sign={sign} disabled={full} onClick={() => setWord(word + sign.fslGloss)} />
              ))}
            </div>
          )}
          {/* Mounted while spelling (it closes the camera when it unmounts); it reads letters only in camera mode. */}
          <NicknameCamera
            practice={practice}
            cameraVideo={cameraVideo}
            letters={letters}
            on={signing}
            onRead={onRead}
            headingRef={signHeading}
            idleLine={
              choices
                ? 'Choose the letter you signed, or Neither.'
                : full
                  ? `${NICKNAME_MAX} letters is the most. Select Done.`
                  : added
                    ? `Added ${added}. Sign the next letter.`
                    : 'Sign a letter and hold it still.'
            }
          >
            {choices && (
              <div className="read-check" role="group" aria-labelledby="read-check-question">
                <div className="read-check-ask">
                  <Mascot pose="think" size={56} />
                  <p id="read-check-question" ref={choiceQuestion} tabIndex={-1}>
                    Was that {asked}?
                  </p>
                </div>
                <div className="choices letter-tiles">
                  {choices.map((sign) => (
                    <LetterTile key={sign.id} sign={sign} disabled={full} onClick={() => choose(sign)} />
                  ))}
                  <button type="button" className="read-check-neither" onClick={() => choose(null)}>
                    Neither
                  </button>
                </div>
              </div>
            )}
          </NicknameCamera>
          {/* The actions in a bar along the bottom (the design): the camera on the left, Undo and Done on the right. */}
          <div className="nickname-bar">
            <div className="nickname-bar-inner">
              {camera === 'OFF' ? (
                <button type="button" onClick={() => setCamera('ASK')}>
                  <Camera aria-hidden="true" size={18} /> Sign the letters with the camera
                </button>
              ) : signing ? (
                <button type="button" onClick={useTiles}>
                  <LayoutGrid aria-hidden="true" size={18} /> Pick the letters instead
                </button>
              ) : (
                <span />
              )}
              <span className="nickname-bar-actions">
                <button type="button" disabled={!word} onClick={() => setWord(word.slice(0, -1))}>
                  <Undo2 aria-hidden="true" size={18} /> Undo last letter
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={word.length < NICKNAME_MIN}
                  onClick={() => {
                    useTiles(); // the confirm question closes the camera; Start over begins with the tiles
                    setConfirming(true);
                  }}
                >
                  <Check aria-hidden="true" size={18} /> Done
                </button>
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/** A letter's tile: its reference photo and the letter. */
function LetterTile({ sign, disabled, onClick }: { sign: FslSignItem; disabled: boolean; onClick: () => void }) {
  const picture = photoOf(sign);
  return (
    <button type="button" disabled={disabled} onClick={onClick}>
      {picture && <img src={picture.src} alt="" width={72} />}
      <span>{sign.fslGloss}</span>
    </button>
  );
}
