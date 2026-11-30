import { Camera, Check, Undo2 } from 'lucide-react';
import { ActivityTopBar } from './ActivityTopBar';
import { Mascot } from './Mascot';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import { displayNickname, NICKNAME_MAX, NICKNAME_MIN } from '../../../domain/progress/nickname';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { CameraHelp, cameraAdvice } from './CameraHelp';
import { LessonCamera } from './LessonCamera';
import { LetterSlots } from './LetterSlots';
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

/** OFF: tiles add letters. ASK: the privacy notice before the camera. ON: a tile picks the letter, the camera checks it. */
type CameraMode = 'OFF' | 'ASK' | 'STARTING' | 'ON';

const photoOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION');

/**
 * Spell an optional nickname in FSL letters, then confirm it. Kept only on this device. With the camera, the learner
 * picks each letter first and then signs it: the camera checks one known letter (it does not recognise letters, and
 * look-alikes are lenient), and a double letter is simply picked and signed again.
 */
export default function NicknameView({ letters, practice, cameraVideo, onSave, onBack }: NicknameViewProps) {
  const [word, setWord] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [camera, setCamera] = useState<CameraMode>('OFF');
  const [cameraNote, setCameraNote] = useState('');
  const [picked, setPicked] = useState<FslSignItem | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const pickHeading = useRef<HTMLHeadingElement>(null);
  // Focus starts on the heading, moves to the question when Done asks it, and back to the heading on Start over.
  useEffect(() => {
    if (confirming) question.current?.focus();
    else heading.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (camera === 'ON') pickHeading.current?.focus();
  }, [camera]);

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
    setPicked(null);
    setCamera('OFF');
  };
  // Stable while one letter is checked, so the camera loop keeps running. A match adds it; the next pick starts afresh.
  const matched = useCallback(() => {
    if (!picked) return;
    setWord((w) => (w.length < NICKNAME_MAX ? w + picked.fslGloss : w));
    setPicked(null);
  }, [picked]);

  const full = word.length >= NICKNAME_MAX;
  const signing = camera === 'ON';
  const pickedPhoto = picked && photoOf(picked);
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
              lead="Pick a letter, then sign it: it is added when the camera matches it. Prototype letters, pending FSL educator review."
              confirmLabel="Use the camera"
              declineLabel="Pick the letters instead"
              starting={camera === 'STARTING'}
              onConfirm={startCamera}
              onDecline={useTiles}
              onShow={practice.prepareCamera}
            />
          )}
          {signing && (
            <>
              <h3 ref={pickHeading} tabIndex={-1}>
                Pick the next letter, then sign it
              </h3>
              <p>{picked ? `Now sign ${picked.fslGloss} to the camera.` : 'Pick a letter below.'}</p>
              <button type="button" onClick={useTiles}>
                Pick the letters instead
              </button>
            </>
          )}
          <div className="choices letter-tiles" role="group" aria-label={signing ? 'Letter to sign' : 'Letter tiles'}>
            {letters.map((sign) => {
              const picture = photoOf(sign);
              return (
                <button
                  key={sign.id}
                  type="button"
                  disabled={full}
                  aria-pressed={signing ? picked?.id === sign.id : undefined}
                  onClick={() => (signing ? setPicked(sign) : setWord(word + sign.fslGloss))}
                >
                  {picture && <img src={picture.src} alt="" width={72} />}
                  <span>{sign.fslGloss}</span>
                </button>
              );
            })}
          </div>
          {/* The actions in a bar along the bottom (the design): the camera on the left, Undo and Done on the right. */}
          <div className="nickname-bar">
            <div className="nickname-bar-inner">
              {camera === 'OFF' ? (
                <button type="button" onClick={() => setCamera('ASK')}>
                  <Camera aria-hidden="true" size={18} /> Sign the letters with the camera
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
      {/* Mounted for the whole screen (it closes the camera when it unmounts); it checks a letter only while signing. */}
      <LessonCamera
        practice={practice}
        cameraVideo={cameraVideo}
        target={signing && picked && !full ? { sign: picked, purpose: 'SIGN_IT' } : null}
        reference={signing && picked && pickedPhoto ? { src: pickedPhoto.src, alt: `Reference photo for ${picked.englishMeaning}` } : null}
        onMatched={matched}
        alreadyOpen={signing}
      />
    </section>
  );
}
