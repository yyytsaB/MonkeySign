/**
 * The progress backup file: the saved record, labelled, so a learner can move it to another device by hand. Nothing
 * personal is in it (the record is allow-listed). Reading a file applies the same rules as loading the saved record.
 */
import { isLocalDate, readProgress, type LocalDate, type ProgressState } from './progress';

export interface ProgressBackup {
  app: 'handson';
  kind: 'progress-backup';
  v: 1;
  savedOn: LocalDate;
  progress: ProgressState;
}
export type BackupError = 'NOT_JSON' | 'NOT_A_BACKUP' | 'TOO_BIG';
export type BackupRead = { ok: true; savedOn: LocalDate; progress: ProgressState } | { ok: false; error: BackupError };

/** A real backup is a few KB; anything far bigger is not one and is not parsed. */
export const BACKUP_MAX_CHARS = 64 * 1024;

export const toBackup = (progress: ProgressState, savedOn: LocalDate): ProgressBackup => ({
  app: 'handson',
  kind: 'progress-backup',
  v: 1,
  savedOn,
  progress,
});

export const backupFileName = (savedOn: LocalDate) => `monkeysign-progress-${savedOn}.json`;

export function readBackup(text: string): BackupRead {
  if (text.length > BACKUP_MAX_CHARS) return { ok: false, error: 'TOO_BIG' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'NOT_JSON' };
  }
  const file = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const progress = readProgress(file.progress);
  if (file.app !== 'handson' || file.kind !== 'progress-backup' || file.v !== 1 || !isLocalDate(file.savedOn) || !progress) {
    return { ok: false, error: 'NOT_A_BACKUP' };
  }
  return { ok: true, savedOn: file.savedOn, progress };
}
