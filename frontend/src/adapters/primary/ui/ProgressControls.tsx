import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** Escape answers an open question like Cancel, and only while it is open. */
function useEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);
}

/**
 * Clear Device Progress on its own card, apart from the backup (the Neon pass 4 design), asked first in place: focus
 * on Cancel; back to the button when the question closes.
 */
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
  return (
    <section aria-labelledby="clear-heading" className={confirming ? 'danger-card is-confirming' : 'danger-card'}>
      <div className="danger-info">
        <span className="danger-icon" aria-hidden="true">
          <Trash2 size={18} />
        </span>
        <div>
          <h3 id="clear-heading">{confirming ? 'Clear Device Progress?' : 'Clear Device Progress'}</h3>
          {confirming ? (
            <p id="clear-warning">This deletes this device's MonkeySign progress, including your nickname. Theme and Classroom Mode stay.</p>
          ) : (
            <p>Deletes lessons, streaks, Barya, store items and nickname on this device. Theme and Classroom Mode stay.</p>
          )}
        </div>
      </div>
      {confirming ? (
        // Keys: the buttons are new elements, so focus really moves (and scrolls into view) between the two states.
        <div key="question" role="group" aria-labelledby="clear-warning" className="confirm-actions">
          <button type="button" className="danger" onClick={() => done(true)}>
            <Trash2 aria-hidden="true" size={16} /> Yes, clear it
          </button>
          <button type="button" ref={cancelButton} onClick={() => done(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div key="actions" className="danger-actions">
          <span role="status">{cleared ? 'Progress cleared on this device' : ''}</span>
          <button type="button" className="danger-outline" ref={clearButton} onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" size={16} /> Clear Device Progress
          </button>
        </div>
      )}
    </section>
  );
}

export interface NicknameLine {
  /** Display form ("Anna"), or null when none is set. */
  name: string | null;
  /** Every alphabet lesson is done. */
  unlocked: boolean;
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
  if (!line.unlocked) return <p className="nickname-line is-locked">Nickname: finish the alphabet lessons (A–M and N–Z) to sign your nickname.</p>;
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
    <p className="nickname-line">
      <span className="status-tag">Nickname: {line.name}</span>
      <button type="button" ref={line.buttonRef} onClick={line.onChoose}>
        Change
      </button>
      <button type="button" ref={removeButton} onClick={() => setRemoving(true)}>
        Remove
      </button>
    </p>
  ) : (
    <p className="nickname-line">
      <span className="status-tag">Nickname: none</span>
      <button type="button" ref={line.buttonRef} onClick={line.onChoose}>
        Choose a nickname
      </button>
    </p>
  );
}
