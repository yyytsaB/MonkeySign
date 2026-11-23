import { describe, expect, it } from 'vitest';
import type { EnvironmentCode } from '../pose/environmentCheck';
import { mascotLine, type MascotEvent, type MascotTone } from './mascotLines';

const codes: EnvironmentCode[] = ['INVALID_INPUT', 'LOW_LIGHT', 'NO_HAND', 'HAND_CLIPPED', 'HAND_TOO_FAR', 'READY'];
const events: MascotEvent[] = [
  ...codes.map((code): MascotEvent => ({ kind: 'ENVIRONMENT', code })),
  { kind: 'MISMATCH' },
  { kind: 'WRONG_HAND' },
  { kind: 'CORRECT' },
  { kind: 'WRONG' },
  { kind: 'COMPLETED' },
  { kind: 'AWAY' },
];
const tones: MascotTone[] = ['PINOY', 'CLASSROOM'];
// Tagalog/Taglish banter from the Pinoy lines; none of it may leak into the formal tone.
const BANTER = /\b(huy|boss|naman|galing|sablay|petmalu|solid|game|gang|ayan|mali|uy|bawi|kamay|kita|lapit|ilaw|subukan)\b/i;

describe('mascotLine', () => {
  it.each(events.flatMap((e) => tones.map((t) => [e, t] as const)))('has a line for %o in %s tone', (event, tone) => {
    expect(mascotLine(event, tone).trim()).not.toBe('');
  });

  it('keeps Classroom Mode formal: no Pinoy banter, and different from the Pinoy line', () => {
    for (const event of events) {
      const formal = mascotLine(event, 'CLASSROOM');
      expect(formal).not.toMatch(BANTER);
      expect(formal).not.toBe(mascotLine(event, 'PINOY'));
    }
  });

  it('uses the draft copy (Appendix A)', () => {
    expect(mascotLine({ kind: 'ENVIRONMENT', code: 'LOW_LIGHT' }, 'PINOY')).toBe('Pabuksan naman ng ilaw mo.');
    expect(mascotLine({ kind: 'ENVIRONMENT', code: 'LOW_LIGHT' }, 'CLASSROOM')).toBe(
      'The room is too dark. Please move to a brighter area.',
    );
    expect(mascotLine({ kind: 'CORRECT' }, 'CLASSROOM')).toBe('Correct.');
  });
});
