import { describe, expect, it } from 'vitest';
import {
  advanceAlphabetRun,
  alphabetRunResult,
  currentLetter,
  FINALE_MAX_SKIPS,
  startAlphabetRun,
  type AlphabetRunState,
} from './alphabetRun';

// All times are injected (ms); nothing here reads a real clock.
const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];
const match = (s: AlphabetRunState, nowMs: number) => advanceAlphabetRun(s, { matched: currentLetter(s)! }, nowMs);
const skip = (s: AlphabetRunState, nowMs: number) => advanceAlphabetRun(s, { skip: true }, nowMs);

describe('startAlphabetRun', () => {
  it('starts on the first letter, in the order given', () => {
    const s = startAlphabetRun(LETTERS, 1000, { cueCards: true });
    expect(currentLetter(s)).toBe('a');
    expect(s).toMatchObject({ index: 0, signed: [], skipped: [], cueCards: true, startMs: 1000, finished: false });
  });

  it.each([[[]], [['a', 'a']], [['a', '']]])('refuses an unusable letter list %j', (letters) => {
    expect(() => startAlphabetRun(letters, 0, { cueCards: true })).toThrow(new RangeError('INVALID_ALPHABET_RUN'));
  });

  it('refuses a clock that is not a number', () => {
    expect(() => startAlphabetRun(LETTERS, NaN, { cueCards: false })).toThrow(new RangeError('INVALID_ALPHABET_RUN'));
  });
});

describe('advanceAlphabetRun', () => {
  const start = startAlphabetRun(LETTERS, 0, { cueCards: true });

  it('moves to the next letter on a match of the current letter', () => {
    const s = match(start, 500);
    expect(currentLetter(s)).toBe('b');
    expect(s.signed).toEqual(['a']);
  });

  it('ignores a match of any other letter (a late match from the previous letter)', () => {
    expect(advanceAlphabetRun(start, { matched: 'b' }, 500)).toBe(start);
  });

  it('moves on and lists the letter on a skip', () => {
    const s = skip(match(start, 100), 200);
    expect(currentLetter(s)).toBe('c');
    expect(s.signed).toEqual(['a']);
    expect(s.skipped).toEqual(['b']);
  });

  it('finishes after the last letter and stops the clock there', () => {
    let s = start;
    for (let i = 0; i < LETTERS.length; i++) s = match(s, (i + 1) * 1000);
    expect(s.finished).toBe(true);
    expect(currentLetter(s)).toBeUndefined();
    expect(s.endMs).toBe(6000);
    expect(match(s, 9000)).toBe(s);
    expect(skip(s, 9000)).toBe(s);
  });
});

describe('alphabetRunResult', () => {
  const run = (cueCards: boolean, skips: number, endMs = 90_000) => {
    let s = startAlphabetRun(LETTERS, 10_000, { cueCards });
    LETTERS.forEach((_, i) => {
      s = i < skips ? skip(s, endMs) : match(s, endMs);
    });
    return alphabetRunResult(s)!;
  };

  it('reports signed, skipped, time and mode', () => {
    expect(run(true, 2)).toEqual({
      total: 6,
      signed: 4,
      skipped: ['a', 'b'],
      timeMs: 80_000,
      cueCards: true,
      cleared: true,
      bestTimeCounts: false,
    });
  });

  it(`clears the finale with at most ${FINALE_MAX_SKIPS} skips`, () => {
    expect(FINALE_MAX_SKIPS).toBe(3);
    expect(run(true, 3).cleared).toBe(true);
    expect(run(true, 4).cleared).toBe(false);
  });

  it('counts for the best time only with no cue cards and no skips', () => {
    expect(run(false, 0).bestTimeCounts).toBe(true);
    expect(run(false, 1).bestTimeCounts).toBe(false);
    expect(run(true, 0).bestTimeCounts).toBe(false);
  });

  it('has no result before the run is finished', () => {
    expect(alphabetRunResult(startAlphabetRun(LETTERS, 0, { cueCards: true }))).toBeUndefined();
  });
});
