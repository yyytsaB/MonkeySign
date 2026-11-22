import { describe, expect, it } from 'vitest';
import { advanceSpeedrun, currentWord, isSpeedrunWord, remainingMs, speedrunRank, startSpeedrun, type SpeedrunState } from './speedrun';

// All times are injected (ms); nothing here reads a real clock.
const sign = (s: SpeedrunState, letters: string, nowMs: number) =>
  [...letters].reduce((state, letter) => advanceSpeedrun(state, { letter }, nowMs), s);

describe('startSpeedrun', () => {
  it('starts on the first word with the full 60 s', () => {
    const s = startSpeedrun(['KAPE', 'TAHO'], 1000);
    expect(s).toMatchObject({ lettersSigned: 0, wordsDone: 0, mistakes: 0, paused: false, finished: false });
    expect(currentWord(s)).toEqual({ word: 'KAPE', nextLetter: 'K', signed: '' });
    expect(remainingMs(s)).toBe(60_000);
    expect(remainingMs(startSpeedrun(['KAPE'], 0, 120_000))).toBe(120_000); // Relaxed timing
  });

  it.each([[[]], [['KAPE', 'BOOK']], [['kape']], [['KA PE']]])('refuses an unusable word bank %j', (words) => {
    expect(() => startSpeedrun(words, 0)).toThrow(new RangeError('INVALID_SPEEDRUN'));
  });

  it.each([0, -1, NaN])('refuses a duration of %s', (durationMs) => {
    expect(() => startSpeedrun(['KAPE'], 0, durationMs)).toThrow(new RangeError('INVALID_SPEEDRUN'));
  });
});

describe('advanceSpeedrun', () => {
  const start = startSpeedrun(['KAPE', 'TAHO'], 0);

  it('advances on the next letter of the word and counts a wrong letter as a mistake', () => {
    const s = sign(start, 'KAX', 1000);
    expect(s).toMatchObject({ lettersSigned: 2, mistakes: 1 });
    expect(currentWord(s)).toEqual({ word: 'KAPE', nextLetter: 'P', signed: 'KA' });
  });

  it('moves to the next word when one is finished, and cycles back to the first', () => {
    const s = sign(start, 'KAPE', 1000);
    expect(s).toMatchObject({ wordsDone: 1, lettersSigned: 4 });
    expect(currentWord(s)).toEqual({ word: 'TAHO', nextLetter: 'T', signed: '' });
    expect(currentWord(sign(s, 'TAHO', 2000)).word).toBe('KAPE');
  });

  it('counts down with ticks and finishes at time-up, ignoring later letters', () => {
    const late = advanceSpeedrun(start, { tick: true }, 59_999);
    expect(remainingMs(late)).toBe(1);
    expect(late.finished).toBe(false);
    const over = advanceSpeedrun(late, { tick: true }, 60_000);
    expect(over).toMatchObject({ finished: true });
    expect(remainingMs(over)).toBe(0);
    expect(advanceSpeedrun(over, { letter: 'K' }, 60_500)).toEqual(over);
  });

  it('does not count a letter signed after time ran out, even without a tick first', () => {
    const s = advanceSpeedrun(start, { letter: 'K' }, 61_000);
    expect(s).toMatchObject({ finished: true, lettersSigned: 0 });
  });

  it('stops the clock while paused (the camera is not ready) and starts it again on resume', () => {
    const paused = advanceSpeedrun(advanceSpeedrun(start, { tick: true }, 10_000), { paused: true }, 10_000);
    const stillPaused = advanceSpeedrun(paused, { tick: true }, 40_000);
    expect(remainingMs(stillPaused)).toBe(50_000);
    const resumed = advanceSpeedrun(stillPaused, { paused: false }, 40_000);
    expect(remainingMs(advanceSpeedrun(resumed, { tick: true }, 45_000))).toBe(45_000);
  });

  it('never runs the clock backwards when time is reported out of order', () => {
    const s = advanceSpeedrun(advanceSpeedrun(start, { tick: true }, 5000), { tick: true }, 3000);
    expect(remainingMs(s)).toBe(55_000);
  });
});

describe('speedrunRank (draft ladder, letters signed in the run)', () => {
  it.each([
    [0, 'Baguhan'],
    [9, 'Baguhan'],
    [10, 'Medyo Marunong'],
    [19, 'Medyo Marunong'],
    [20, 'Kaya Na'],
    [29, 'Kaya Na'],
    [30, 'Petmalu'],
    [39, 'Petmalu'],
    [40, 'May Bitaw'],
    [120, 'May Bitaw'],
  ])('%i letters: %s', (letters, rank) => {
    expect(speedrunRank(letters)).toBe(rank);
  });
});

describe('isSpeedrunWord', () => {
  it('accepts capital letters with no letter twice in a row (the hold check cannot split "NN")', () => {
    expect(['UMAY', 'SANAOL', 'GIGIL', 'MARITES'].every(isSpeedrunWord)).toBe(true);
    expect(['BOOK', 'ANNA', '', 'kape', 'K4PE'].some(isSpeedrunWord)).toBe(false);
  });
});
