import { Download, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BackupError } from '../../../domain/progress/backup';
import type { ProgressSummary } from '../../../domain/progress/review';
import type { ProgressPort } from '../../../ports/inbound/progressPort';

/** Big enough for any real backup in any encoding; a bigger file is cut here so it is refused as too big, unread. */
const READ_LIMIT_BYTES = 300_000;
const NOT_A_BACKUP = 'This file is not a MonkeySign progress backup, or it is damaged. Nothing was changed.';
const REFUSED: Record<BackupError, string> = {
  NOT_JSON: NOT_A_BACKUP,
  NOT_A_BACKUP,
  TOO_BIG: 'This file is too big to be a MonkeySign progress backup. Nothing was changed.',
};
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const line = (s: ProgressSummary) => `streak ${days(s.streak)}, ${s.mastered} of ${s.total} signs mastered, ${s.barya} Barya`;

type Pending = { text: string; savedOn: string; backup: ProgressSummary; device: ProgressSummary };

/**
 * Download my progress / Restore progress (Your progress panel). The file goes only where the learner saves it; a
 * restore shows what it brings back and asks first. `onRestored` makes the home page re-read progress.
 */
export function ProgressBackup({ progress, onRestored }: { progress: ProgressPort; onRestored: () => void }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  // Focus moves to Cancel when the question opens, and back to Restore progress when it closes.
  const wasAsking = useRef(false);
  useEffect(() => {
    if (pending) cancelButton.current?.focus();
    else if (wasAsking.current) restoreButton.current?.focus();
    wasAsking.current = pending !== null;
  }, [pending]);
  // Escape answers the question like Cancel, and only while it is open.
  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPending(null);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pending]);

  const download = () => {
    const { fileName, text } = progress.backup();
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Revoked a second later, not at once: some browsers cancel the download if the file's address goes away too soon.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage(`Download started: ${fileName}. Keep it somewhere safe; it holds no personal details.`);
  };

  const chosen = async (file: File | undefined) => {
    if (picker.current) picker.current.value = ''; // the same file can be chosen again
    if (!file) return;
    const text = await file.slice(0, READ_LIMIT_BYTES).text();
    const preview = progress.previewRestore(text);
    if (!preview.ok) {
      setMessage(REFUSED[preview.error]);
      return;
    }
    setMessage('');
    setPending({ text, savedOn: preview.savedOn, backup: preview.backup, device: preview.device });
  };

  const restore = () => {
    if (!pending) return;
    const result = progress.restore(pending.text);
    setMessage(result.ok ? `Progress restored from the backup of ${pending.savedOn}.` : REFUSED[result.error]);
    setPending(null);
    if (result.ok) onRestored();
  };

  return (
    <>
      {pending ? (
        <div role="group" aria-labelledby="restore-question" className="confirm">
          <p id="restore-question">Restore the backup from {pending.savedOn}?</p>
          <p>Backup: {line(pending.backup)}.</p>
          <p>This device now: {line(pending.device)}.</p>
          <p>Restoring replaces this device&apos;s progress. Theme and Classroom Mode stay.</p>
          <button type="button" onClick={restore}>
            Yes, restore it
          </button>{' '}
          <button type="button" ref={cancelButton} onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      ) : (
        <p className="backup-buttons">
          <button type="button" className="primary" onClick={download}>
            <Download aria-hidden="true" size={16} /> Download my progress
          </button>
          <button type="button" ref={restoreButton} onClick={() => picker.current?.click()}>
            <Upload aria-hidden="true" size={16} /> Restore progress
          </button>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => void chosen(event.target.files?.[0])}
          />
        </p>
      )}
      <p id="backup-message" aria-live="polite">
        {message}
      </p>
    </>
  );
}
