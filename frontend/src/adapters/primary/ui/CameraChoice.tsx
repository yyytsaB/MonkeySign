import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CameraOff } from 'lucide-react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { PrivacyNotice } from './PrivacyNotice';
import { CameraHelp, cameraAdvice } from './CameraHelp';
import { Mascot } from './Mascot';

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
}

/**
 * The design's camera offer (Nov 29): a modal dialog with the full bilingual privacy notice before any permission
 * request; Mon covers his eyes (nothing is recorded). Answered or put off, a small pill keeps the way back.
 */
export function CameraChoicePanel({ activity, off, asking, starting, note, onStart, onContinueWithout, onDecideLater, onShow }: CameraChoicePanelProps) {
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
}

/**
 * The one camera consent (the design, Nov 29; user decision: everywhere the camera is chosen): a modal dialog with the
 * full bilingual privacy notice before any permission request; Mon covers his eyes (nothing is recorded).
 */
export function CameraConsentDialog({ title, lead, confirmLabel, declineLabel, starting = false, onConfirm, onDecline, later, onShow }: CameraConsentDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal(); // modal: focus moves in (the confirm button), the page behind waits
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
        <Mascot pose="peek" size={84} motion="peek" />
        <div>
          <h2 id={titleId}>{title}</h2>
          <p>{lead}</p>
        </div>
      </div>
      <div className="dialog-notice">
        <PrivacyNotice onShow={onShow} help={false} />
      </div>
      <div className="dialog-actions">
        <button type="button" className="primary" onClick={onConfirm} disabled={starting} autoFocus>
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
