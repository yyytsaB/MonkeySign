import { describe, expect, it } from 'vitest';
import { FIXTURE_E, FIXTURE_P, mapFrame } from './poseFixtures.testdata';
import type { HoldConfig } from './poseHoldMachine';
import { normalizeLandmarks } from './poseMath';
import {
  advanceLetterReader,
  continueLetterReader,
  INITIAL_LETTER_READER,
  matchLetters,
  RELEASE_MS,
  type LetterReaderState,
  type LetterTarget,
} from './letterReader';

// SYNTHETIC_TEST_ONLY poses stand in for letters: P and E (two flat hands, the thumb out or angled) are told apart,
// two letters sharing one pose are as close as letters get, and FOLDED (fingers bent down) matches neither.
const P = normalizeLandmarks(FIXTURE_P, 'RIGHT');
const E = normalizeLandmarks(FIXTURE_E, 'RIGHT');
const FOLDED = normalizeLandmarks(
  mapFrame(FIXTURE_P, (p, i) => (i > 4 && i % 4 !== 1 ? { ...p, y: 0.625 + (0.625 - p.y) / 2 } : p)),
  'RIGHT',
);
const target = (id: string, pose = P): LetterTarget => ({ id, pose });
const LETTERS = [target('P'), target('E', E)];
const HOLD: HoldConfig = { passThreshold: 0.85, minimumFingerAgreement: 0.75, holdDurationMs: 1200, graceDurationMs: 150 };

describe('matchLetters', () => {
  it('names the one letter a held pose matches', () => {
    const match = matchLetters(P, LETTERS)!;
    expect(match.close).toEqual(['P']);
    expect(match.best.passes).toBe(true);
    expect(matchLetters(E, LETTERS)!.close).toEqual(['E']);
  });

  it('keeps letters scoring too close to call together, best first, at most four', () => {
    expect(matchLetters(P, [target('E', E), target('M'), target('N')])!.close).toEqual(['M', 'N']);
    expect(matchLetters(P, ['A', 'M', 'N', 'S', 'T', 'X'].map((id) => target(id)))!.close).toEqual(['A', 'M', 'N', 'S']);
  });

  it('names no letter when none passes, and nothing without targets', () => {
    const match = matchLetters(FOLDED, LETTERS)!;
    expect(match.close).toEqual([]);
    expect(match.best.passes).toBe(false);
    expect(matchLetters(P, [])).toBeNull();
  });
});

/** Feeds samples 80 ms apart (a pose, or null for no hand) from `at`, like the camera's cadence. */
function feed(state: LetterReaderState, pose: typeof P | null, ms: number, at: { t: number }, letters = LETTERS) {
  for (let elapsed = 0; elapsed < ms; elapsed += 80) {
    at.t += 80;
    state = advanceLetterReader(state, pose ? matchLetters(pose, letters) : null, pose ? 80 : 0, at.t, HOLD);
  }
  return state;
}

describe('advanceLetterReader', () => {
  it('reads a letter once it is held for the whole hold, and keeps the read until continued', () => {
    const at = { t: 0 };
    let state = feed(INITIAL_LETTER_READER, P, 1040, at);
    expect(state.read).toBeNull();
    state = feed(state, P, 160, at);
    expect(state.read).toEqual(['P']);
    state = feed(state, E, 2000, at); // a latched read takes no other letter
    expect(state.read).toEqual(['P']);
    expect(continueLetterReader(state).read).toBeNull();
  });

  it('reads letters too close to call together, for the learner to choose', () => {
    const at = { t: 0 };
    expect(feed(INITIAL_LETTER_READER, P, 1200, at, [target('M'), target('N')]).read).toEqual(['M', 'N']);
  });

  it('a letter still held after its read is not read twice; dropping the hand lets it count again (a double letter)', () => {
    const at = { t: 0 };
    let state = continueLetterReader(feed(INITIAL_LETTER_READER, P, 1200, at));
    state = feed(state, P, 3000, at);
    expect(state.read).toBeNull();
    expect(state.hold.matchingMs).toBe(0);
    state = feed(state, null, RELEASE_MS + 80, at);
    state = feed(state, P, 1200, at);
    expect(state.read).toEqual(['P']);
  });

  it('a drop shorter than the release time does not count as a new letter', () => {
    const at = { t: 0 };
    let state = continueLetterReader(feed(INITIAL_LETTER_READER, P, 1200, at));
    state = feed(state, null, 160, at);
    state = feed(state, P, 2000, at);
    expect(state.read).toBeNull();
  });

  it('the hand dropped while a read is being answered counts too', () => {
    const at = { t: 0 };
    let state = feed(INITIAL_LETTER_READER, P, 1200, at);
    state = continueLetterReader(feed(state, null, RELEASE_MS + 80, at));
    expect(feed(state, P, 1200, at).read).toEqual(['P']);
  });

  it('a different letter is read straight after, without a drop', () => {
    const at = { t: 0 };
    const state = continueLetterReader(feed(INITIAL_LETTER_READER, P, 1200, at));
    expect(feed(state, E, 1200, at).read).toEqual(['E']);
  });

  it('changing letters mid-hold starts the hold again', () => {
    const at = { t: 0 };
    let state = feed(INITIAL_LETTER_READER, P, 640, at);
    state = feed(state, E, 640, at);
    expect(state.read).toBeNull();
    state = feed(state, E, 640, at);
    expect(state.read).toEqual(['E']);
  });
});
