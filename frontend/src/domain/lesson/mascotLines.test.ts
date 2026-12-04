import { describe, expect, it } from 'vitest';
import type { EnvironmentCode } from '../pose/environmentCheck';
import { mascotLine, type MascotEvent, type MascotTone } from './mascotLines';

const codes: EnvironmentCode[] = ['INVALID_INPUT', 'LOW_LIGHT', 'NO_HAND', 'HAND_CLIPPED', 'HAND_TOO_FAR', 'READY', 'SHOW_BOTH_HANDS'];
const events: MascotEvent[] = [
  ...codes.map((code): MascotEvent => ({ kind: 'ENVIRONMENT', code })),
  { kind: 'MISMATCH' },
  { kind: 'WRONG_HAND' },
  { kind: 'CORRECT' },
  { kind: 'WRONG' },
  { kind: 'COMPLETED' },
  { kind: 'AWAY' },
  { kind: 'STORE_HELLO' },
  { kind: 'STORE_THANKS' },
  { kind: 'GAMES_HELLO' },
  { kind: 'WELCOME_HELLO' },
  { kind: 'REVIEW_HELLO' },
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

  it('returns the expected Pinoy and Classroom copy', () => {
    expect(mascotLine({ kind: 'ENVIRONMENT', code: 'LOW_LIGHT' }, 'PINOY')).toBe('Pabuksan naman ng ilaw mo.');
    expect(mascotLine({ kind: 'ENVIRONMENT', code: 'LOW_LIGHT' }, 'CLASSROOM')).toBe(
      'The room is too dark. Please move to a brighter area.',
    );
    expect(mascotLine({ kind: 'CORRECT' }, 'CLASSROOM')).toBe('Correct.');
  });

  it("greets in the Sari-Sari Store and thanks you for buying (Mon's speech bubble in the store)", () => {
    expect(mascotLine({ kind: 'STORE_HELLO' }, 'PINOY')).toBe("Ano'ng bibilhin mo?");
    expect(mascotLine({ kind: 'STORE_HELLO' }, 'CLASSROOM')).toBe('What would you like to buy?');
    expect(mascotLine({ kind: 'STORE_THANKS' }, 'PINOY')).toBe('Salamat po!');
    expect(mascotLine({ kind: 'STORE_THANKS' }, 'CLASSROOM')).toBe('Thank you for your purchase.');
  });

  it('cheers on the Games page and says hello on the first welcome screen', () => {
    expect(mascotLine({ kind: 'GAMES_HELLO' }, 'PINOY')).toBe('Tara, laro tayo!');
    expect(mascotLine({ kind: 'GAMES_HELLO' }, 'CLASSROOM')).toBe('Choose an activity to practise.');
    expect(mascotLine({ kind: 'WELCOME_HELLO' }, 'PINOY')).toBe('Kumusta! Ready to sign?');
    expect(mascotLine({ kind: 'WELCOME_HELLO' }, 'CLASSROOM')).toBe('Welcome! Ready to sign?');
  });

  it('asks if you are ready at the start of the Daily Review', () => {
    expect(mascotLine({ kind: 'REVIEW_HELLO' }, 'PINOY')).toBe('Handa ka na?');
    expect(mascotLine({ kind: 'REVIEW_HELLO' }, 'CLASSROOM')).toBe('Ready to begin?');
  });
});
