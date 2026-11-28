import { useEffect, useRef, useState } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import { displayNickname, NICKNAME_MAX, NICKNAME_MIN } from '../../../domain/progress/nickname';

export interface NicknameViewProps {
  /** The alphabet's letter signs, A to Z. */
  letters: readonly FslSignItem[];
  /** Saves the letters ("ANNA"); the app then leaves the screen. */
  onSave: (letters: string) => void;
  /** Leaves without saving: any old nickname stays. */
  onBack: () => void;
}

/** Spell an optional nickname in FSL letters, one tile at a time, then confirm it. Kept only on this device. */
export default function NicknameView({ letters, onSave, onBack }: NicknameViewProps) {
  const [word, setWord] = useState('');
  const [confirming, setConfirming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  // Focus starts on the heading, moves to the question when Done asks it, and back to the heading on Start over.
  useEffect(() => {
    if (confirming) question.current?.focus();
    else heading.current?.focus();
  }, [confirming]);

  const full = word.length >= NICKNAME_MAX;
  return (
    <section aria-labelledby="nickname-heading">
      <h2 id="nickname-heading" ref={heading} tabIndex={-1}>
        Choose a nickname
      </h2>
      <button type="button" onClick={onBack}>
        Back
      </button>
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
          <p>
            Fingerspell a nickname for HandsOn to greet you by: pick its letters one at a time ({NICKNAME_MIN} to {NICKNAME_MAX}{' '}
            letters). It is saved only on this device, never sent anywhere.
          </p>
          <p role="status">Your nickname so far: {word ? word.split('').join(' · ') : 'nothing yet'}</p>
          {full && <p>{NICKNAME_MAX} letters is the most.</p>}
          <div className="choices" role="group" aria-label="Letter tiles">
            {letters.map((sign) => {
              const picture = sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION');
              return (
                <button key={sign.id} type="button" disabled={full} onClick={() => setWord(word + sign.fslGloss)}>
                  {picture && <img src={picture.src} alt="" width={72} />}
                  <span>{sign.fslGloss}</span>
                </button>
              );
            })}
          </div>
          <p>
            <button type="button" disabled={!word} onClick={() => setWord(word.slice(0, -1))}>
              Undo last letter
            </button>{' '}
            <button type="button" disabled={word.length < NICKNAME_MIN} onClick={() => setConfirming(true)}>
              Done
            </button>
          </p>
        </>
      )}
    </section>
  );
}
