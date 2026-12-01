import { describe, expect, it } from 'vitest';
import { BACKUP_MAX_CHARS, backupFileName, readBackup, toBackup } from './backup';
import { emptyProgress, type ProgressState } from './progress';

// SYNTHETIC_TEST_ONLY: a record using every allow-listed field.
const rich: ProgressState = {
  ...emptyProgress(),
  lessons: { 'alphabet-a-m': [1, 2, 3] },
  cleared: ['alphabet-a-m'],
  signs: { 'alphabet-a': { m: 3, seen: '2026-11-20', due: '2026-11-24' } },
  streak: { current: 4, best: 6, last: '2026-11-20' },
  speedrunBest: { timed: 9, relaxed: 12 },
  barya: 85,
  items: { BROWNOUT_PASS: 1, KAPE: 0, PANDESAL: 2, PAMATO: 0 },
  daily: { day: '2026-11-20', barya: 30, reviewed: true },
  alphabetRun: { done: true, bestMs: 95_000 },
  nickname: 'ANNA',
};
const text = (x: unknown) => JSON.stringify(x);

describe('progress backup file', () => {
  it('wraps the record with what it is and the day it was saved', () => {
    expect(toBackup(rich, '2026-11-20')).toEqual({ app: 'handson', kind: 'progress-backup', v: 1, savedOn: '2026-11-20', progress: rich });
    expect(backupFileName('2026-11-20')).toBe('monkeysign-progress-2026-11-20.json');
  });

  it('reads back every allow-listed field', () => {
    expect(readBackup(text(toBackup(rich, '2026-11-20')))).toEqual({ ok: true, savedOn: '2026-11-20', progress: rich });
  });

  it('drops unknown fields and applies the same caps as the saved record', () => {
    const tampered = { ...toBackup(rich, '2026-11-20'), name: 'Juan', progress: { ...rich, email: 'x@y.z', barya: -5 } };
    const read = readBackup(text(tampered));
    expect(read).toEqual({ ok: true, savedOn: '2026-11-20', progress: { ...rich, barya: 0 } });
  });

  it('refuses text that is not JSON', () => {
    expect(readBackup('hello')).toEqual({ ok: false, error: 'NOT_JSON' });
  });

  it('refuses JSON that is not a MonkeySign progress backup, or a damaged one', () => {
    const good = toBackup(rich, '2026-11-20');
    for (const bad of [
      [],
      { ...good, app: 'other' },
      { ...good, kind: 'settings' },
      { ...good, v: 2 },
      { ...good, savedOn: 'yesterday' },
      { ...good, progress: undefined },
      { ...good, progress: { v: 1 } }, // damaged: the record's required parts are missing
      rich, // a bare record, not a backup file
    ]) {
      expect(readBackup(text(bad)), text(bad).slice(0, 60)).toEqual({ ok: false, error: 'NOT_A_BACKUP' });
    }
  });

  it('refuses a file too big to be a backup before reading it', () => {
    expect(readBackup(' '.repeat(BACKUP_MAX_CHARS + 1))).toEqual({ ok: false, error: 'TOO_BIG' });
  });
});
