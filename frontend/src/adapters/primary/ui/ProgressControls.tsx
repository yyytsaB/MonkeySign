import { useEffect, useRef, useState } from 'react';
import type { MascotTone } from '../../../domain/lesson/mascotLines';

/** Escape answers an open question like Cancel, and only while it is open. */
function useEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);
}

/** Clear Device Progress, asked first (focus on Cancel; back to the button when the question closes). */
export function ClearProgress({ onClear }: { onClear: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const clearButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
    else if (wasConfirming.current) clearButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  const [cancel] = useState(() => () => setConfirming(false));
  useEscape(confirming, cancel);
  const done = (didClear: boolean) => {
    if (didClear) onClear();
    setCleared(didClear);
    setConfirming(false);
  };
  return confirming ? (
    <div role="group" aria-labelledby="clear-warning" className="confirm">
      <p id="clear-warning">This deletes this device's HandsOn progress, including your nickname. Theme and Classroom Mode stay.</p>
      <button type="button" className="danger" onClick={() => done(true)}>
        Yes, clear it
      </button>{' '}
      <button type="button" ref={cancelButton} onClick={() => done(false)}>
        Cancel
      </button>
    </div>
  ) : (
    <p className="clear-line">
      <button type="button" className="danger-outline" ref={clearButton} onClick={() => setConfirming(true)}>
        Clear Device Progress
      </button>{' '}
      <span role="status">{cleared ? 'Progress cleared on this device' : ''}</span>
    </p>
  );
}

export interface NicknameLine {
  /** Display form ("Anna"), or null when none is set. */
  name: string | null;
  /** Every alphabet lesson is done. */
  unlocked: boolean;
  tone: MascotTone;
  onChoose: () => void;
  /** Choose a nickname / Change: focus returns here from the screen. */
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  onRemove: () => void;
}

/** "Nickname: none — Choose a nickname", or "Nickname: Anna — Change · Remove" (Remove asks first). */
export function NicknameLineView({ line }: { line: NicknameLine }) {
  const [removing, setRemoving] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  // Focus: Cancel when the question opens; back to Remove on Cancel, or to Choose a nickname once removed.
  const asked = useRef(false);
  useEffect(() => {
    if (removing) cancelButton.current?.focus();
    else if (asked.current) (removeButton.current ?? line.buttonRef.current)?.focus();
    asked.current = removing;
  }, [removing, line.buttonRef]);
  const [cancel] = useState(() => () => setRemoving(false));
  useEscape(removing, cancel);
  if (!line.unlocked) return <p>Nickname: finish the alphabet lessons (A–M and N–Z) to sign your nickname.</p>;
  if (removing)
    return (
      <div role="group" aria-labelledby="nickname-remove-question" className="confirm">
        <p id="nickname-remove-question">Remove your nickname from this device?</p>
        <button
          type="button"
          className="danger"
          onClick={() => {
            line.onRemove();
            setRemoving(false);
          }}
        >
          Yes, remove it
        </button>{' '}
        <button type="button" ref={cancelButton} onClick={() => setRemoving(false)}>
          Cancel
        </button>
      </div>
    );
  return line.name ? (
    <p>
      Nickname: {line.name} —{' '}
      <button type="button" ref={line.buttonRef} onClick={line.onChoose}>
        Change
      </button>{' '}
      <button type="button" ref={removeButton} onClick={() => setRemoving(true)}>
        Remove
      </button>
    </p>
  ) : (
    <p>
      Nickname: none —{' '}
      <button type="button" ref={line.buttonRef} onClick={line.onChoose}>
        Choose a nickname
      </button>
    </p>
  );
}
