import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CameraOff } from 'lucide-react';
import type { FslSignItem, HandednessMode } from '../../../domain/content/catalog.types';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { PrivacyNotice } from './PrivacyNotice';
import { CameraHelp, cameraAdvice } from './CameraHelp';
import { PeekMon } from './Mascot';

/**
 * The camera offered once at the start of a lesson or review (user request, Nov 23): started only by an explicit
 * click, opened on one camera-scorable sign (`warmSign`) and carried on by LessonCamera (`alreadyOpen`). A camera
 * that cannot start leaves the activity camera-free with a note. "Without the camera" is the caller's visit memory;
 * "Decide later" only closes the offer (the camera stays available step by step, each with its own notice).
 */
export function useCameraChoice(
  practice: PracticeSessionPort,
  warmSign: FslSignItem | undefined,
  onCameraOffChange: (off: boolean) => void,
  focusAfter: () => void,
) {
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [note, setNote] = useState('');
  const [putOff, setPutOff] = useState(false);
  // Focus moves on only once the offer's dialog has closed (a modal's page behind cannot take focus).
  const [refocus, setRefocus] = useState(0);
  const focusAfterRef = useRef(focusAfter);
  useEffect(() => {
    focusAfterRef.current = focusAfter;
  });
  useEffect(() => {
    if (refocus) focusAfterRef.current();
  }, [refocus]);
  const moveFocus = () => setRefocus((n) => n + 1);
  const start = async () => {
    if (!warmSign) return;
    setStarting(true);
    setNote('');
    practice.open(warmSign.id);
    const next = await practice.enableCamera();
    setStarting(false);
    const ok = next.camera === 'RUNNING';
    setStarted(ok);
    setNote(ok ? '' : cameraAdvice(next.cameraFailure, 'carry on without it'));
    onCameraOffChange(!ok);
    moveFocus();
  };
  const continueWithout = () => {
    onCameraOffChange(true);
    moveFocus();
  };
  const decideLater = () => {
    setPutOff(true);
    moveFocus();
  };
  // Once running (from the start panel or a step's Enable camera), the activity counts the camera as on.
  const onRunningChange = useCallback((now: boolean) => {
    setRunning(now);
    if (now) setStarted(true);
  }, []);
  return {
    started,
    on: started || running,
    starting,
    note,
    /** The offer is still open (not answered, not put off). */
    asking: !putOff,
    start,
    continueWithout,
    decideLater,
    onRunningChange,
    prepare: practice.prepareCamera,
  };
}

export interface CameraChoicePanelProps {
  /** "lesson" or "review": names the offer and the camera's state. */
  activity: string;
  off: boolean;
  /** The offer is still open: the dialog (with the privacy notice) shows. */
  asking: boolean;
  starting: boolean;
  note: string;
  onStart: () => void;
  onContinueWithout: () => void;
  onDecideLater: () => void;
  /** Gets the hand tracker ready while the offer and its privacy notice show. */
  onShow?: () => void;
  /** Asks which hand the learner signs with (remembered for every camera). */
  hands?: HandChoice;
}

/**
 * The design's camera offer (Nov 29): a modal dialog with the full bilingual privacy notice before any permission
 * request; Mon covers his eyes (nothing is recorded). Answered or put off, a small pill keeps the way back.
 */
export function CameraChoicePanel({ activity, off, asking, starting, note, onStart, onContinueWithout, onDecideLater, onShow, hands }: CameraChoicePanelProps) {
  if (asking && !off)
    return (
      <CameraConsentDialog
        title={`Use the camera in this ${activity}?`}
        lead="It checks your signing as you go. Without it, signing steps become picture picks; you can turn it on later."
        confirmLabel="Use the camera"
        declineLabel="Continue without the camera"
        starting={starting}
        onConfirm={onStart}
        onDecline={onContinueWithout}
        later={{ label: 'Decide later', onClick: onDecideLater }}
        onShow={onShow}
        hands={hands}
      />
    );
  return (
    <section aria-label={`Camera for this ${activity}`} className="camera-pill">
      <p className="camera-pill-row">
        <CameraOff aria-hidden="true" size={16} />
        <span>{off ? 'Camera off' : 'Camera not on'}</span>
        <span className="visually-hidden">{off ? ' for this visit. Signing steps are picture picks.' : ' yet.'}</span>
        <button type="button" onClick={onStart} disabled={starting}>
          {starting ? 'Starting camera…' : 'Turn camera on'}
        </button>
      </p>
      {note && (
        <div className="camera-pill-note">
          <p>{note}</p>
          <CameraHelp open />
        </div>
      )}
    </section>
  );
}

export interface CameraConsentDialogProps {
  title: string;
  /** One line under the title: what the camera does here. */
  lead: string;
  confirmLabel: string;
  declineLabel: string;
  starting?: boolean;
  onConfirm: () => void;
  onDecline: () => void;
  /** A quiet third way out ("Decide later"); Escape takes it, or else the decline. */
  later?: { label: string; onClick: () => void };
  /** Gets the hand tracker ready while the notice is read. */
  onShow?: () => void;
  /** Asks which hand the learner signs with (user request after the HCI demo, Dec 3): remembered for every camera. */
  hands?: HandChoice;
}

/** The remembered signing hand: read when the dialog opens, saved as soon as it is changed. */
export type HandChoice = Pick<PracticeSessionPort, 'preferredHand' | 'preferHand'>;

/**
 * Which hand the learner signs with, asked with the camera notice: left-handed learners no longer have to find
 * "Practice with left hand" on every screen. Two radio buttons; the change is saved at once.
 */
function HandQuestion({ hands }: { hands: HandChoice }) {
  const [hand, setHand] = useState<HandednessMode>(() => hands.preferredHand());
  const name = useId();
  const choose = (next: HandednessMode) => {
    setHand(next);
    hands.preferHand(next);
  };
  return (
    <fieldset className="hand-question">
      <legend>Which hand do you sign with?</legend>
      <div className="hand-options">
        {(['RIGHT', 'LEFT'] as const).map((h) => (
          <label key={h} className="hand-option">
            <input type="radio" name={name} checked={hand === h} onChange={() => choose(h)} />
            {h === 'RIGHT' ? 'Right hand' : 'Left hand'}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The one camera consent (the design, Nov 29; user decision: everywhere the camera is chosen): a modal dialog with the
 * full bilingual privacy notice before any permission request; Mon covers his eyes (nothing is recorded).
 */
export function CameraConsentDialog({ title, lead, confirmLabel, declineLabel, starting = false, onConfirm, onDecline, later, onShow, hands }: CameraConsentDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) {
      d.showModal(); // modal: the page behind waits
      confirm.current?.focus(); // the confirm button, not the hand question above it
    }
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="camera-dialog"
      aria-labelledby={titleId}
      // Escape answers the dialog only; it must not also close the screen behind.
      onCancel={(event) => {
        event.preventDefault();
        (later?.onClick ?? onDecline)();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation();
      }}
    >
      <div className="dialog-head">
        <PeekMon size={84} />
        <div>
          <h2 id={titleId}>{title}</h2>
          <p>{lead}</p>
        </div>
      </div>
      <div className="dialog-notice">
        <PrivacyNotice onShow={onShow} help={false} />
      </div>
      {hands && <HandQuestion hands={hands} />}
      <div className="dialog-actions">
        <button ref={confirm} type="button" className="primary" onClick={onConfirm} disabled={starting} autoFocus>
          {starting ? 'Starting camera…' : confirmLabel}
        </button>
        <button type="button" onClick={onDecline}>
          {declineLabel}
        </button>
      </div>
      {/* Help (and "later") sit apart from the two answers (proximity: they are not a third answer). */}
      <div className="dialog-foot">
        <CameraHelp />
        {later && (
          <button type="button" className="link-button" onClick={later.onClick}>
            {later.label}
          </button>
        )}
      </div>
    </dialog>
  );
}
