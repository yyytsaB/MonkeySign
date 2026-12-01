import type { EnvironmentCode } from '../pose/environmentCheck';

/** Pinoy banter (the default) or the formal Classroom / Serious Mode. */
export type MascotTone = 'PINOY' | 'CLASSROOM';

/** Something the mascot reacts to: camera framing, the handshape or hand used, an answer, or a finished lesson. */
export type MascotEvent =
  | { kind: 'ENVIRONMENT'; code: EnvironmentCode }
  | { kind: 'MISMATCH' }
  | { kind: 'WRONG_HAND' }
  | { kind: 'CORRECT' }
  | { kind: 'WRONG' }
  | { kind: 'COMPLETED' }
  /** Back after 2+ days without an activity (the "bored" mascot; art comes with the Figma pass). */
  | { kind: 'AWAY' }
  /** Mon behind the Sari-Sari Store's counter: his greeting, and his thanks after a purchase. */
  | { kind: 'STORE_HELLO' }
  | { kind: 'STORE_THANKS' }
  /** Beside the Games page title, and on the first welcome screen. */
  | { kind: 'GAMES_HELLO' }
  | { kind: 'WELCOME_HELLO' }
  /** At the start of the Daily Review, behind the camera question. */
  | { kind: 'REVIEW_HELLO' };

type Key = EnvironmentCode | Exclude<MascotEvent['kind'], 'ENVIRONMENT'>;

/**
 * DRAFT COPY (spec Appendix A) for the team to edit. Humor teases setup and clumsiness only, never FSL or the
 * Deaf community; the written advice and the prototype labels are always shown separately.
 */
const LINES: Record<Key, Record<MascotTone, string>> = {
  NO_HAND: { PINOY: 'Asan na kamay mo? Ipakita mo naman sa camera.', CLASSROOM: 'Please place one hand in view of the camera.' },
  LOW_LIGHT: { PINOY: 'Pabuksan naman ng ilaw mo.', CLASSROOM: 'The room is too dark. Please move to a brighter area.' },
  HAND_CLIPPED: {
    PINOY: 'Huy, naputol daliri mo sa frame!',
    CLASSROOM: 'Part of your hand is outside the frame. Please move it fully into view.',
  },
  HAND_TOO_FAR: {
    PINOY: 'Layo mo konti kamay mo, lapit ka naman.',
    CLASSROOM: 'Your hand is too far away. Please move it closer to the camera.',
  },
  INVALID_INPUT: {
    PINOY: 'Nagloloko yata camera, subukan ulit.',
    CLASSROOM: 'The camera data could not be read. Please try again or use Self-Check Mode.',
  },
  READY: { PINOY: 'Ayan, kita na kita! Game na.', CLASSROOM: 'Ready. Please begin.' },
  SHOW_BOTH_HANDS: {
    PINOY: "Dalawang kamay 'to! Ipakita mo pareho sa camera.",
    CLASSROOM: 'This sign uses both hands. Please show both hands to the camera.',
  },
  MISMATCH: {
    PINOY: "Mali, FSL ba 'yan o gang gang ka lang?",
    CLASSROOM: 'The handshape does not match yet. Compare it with the reference and try again.',
  },
  WRONG_HAND: { PINOY: "Kabilang kamay yata 'yan, boss.", CLASSROOM: 'Please use the selected hand, or change the practice hand.' },
  CORRECT: { PINOY: "Uy, galing! Tama 'yan.", CLASSROOM: 'Correct.' },
  WRONG: { PINOY: 'Sablay! Bawi ka next.', CLASSROOM: 'Incorrect. The correct answer is shown.' },
  COMPLETED: { PINOY: 'Solid! Tapos na, petmalu ka.', CLASSROOM: 'Complete. Well done.' },
  AWAY: {
    PINOY: 'Huy, na-bore ako dito! Tara, review tayo ng signs mo.',
    CLASSROOM: 'Welcome back. A short review will help you remember your signs.',
  },
  STORE_HELLO: { PINOY: "Ano'ng bibilhin mo?", CLASSROOM: 'What would you like to buy?' },
  STORE_THANKS: { PINOY: 'Salamat po!', CLASSROOM: 'Thank you for your purchase.' },
  GAMES_HELLO: { PINOY: 'Tara, laro tayo!', CLASSROOM: 'Choose an activity to practise.' },
  WELCOME_HELLO: { PINOY: 'Kumusta! Ready to sign?', CLASSROOM: 'Welcome! Ready to sign?' },
  REVIEW_HELLO: { PINOY: 'Handa ka na?', CLASSROOM: 'Ready to begin?' },
};

/** The mascot's one line for an event, in the chosen tone. */
export const mascotLine = (event: MascotEvent, tone: MascotTone): string =>
  LINES[event.kind === 'ENVIRONMENT' ? event.code : event.kind][tone];
