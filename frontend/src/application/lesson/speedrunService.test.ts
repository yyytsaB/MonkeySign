import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import promptsJson from '../../content/prompts.json';
import { createCatalogService } from '../catalog/catalogService';
import { createSessionProgress } from '../progress/progressService';
import { createSpeedrunService } from './speedrunService';

// The shipped catalog and lesson content, a fixed random source and a hand-driven clock (ms).
const setup = (raw: unknown = catalogJson, content: unknown = promptsJson) => {
  const clock = { now: 0 };
  const catalog = createCatalogService({ readRawCatalog: () => raw });
  const progress = createSessionProgress(catalog, () => '2026-11-23');
  const port = createSpeedrunService(catalog, () => 0.42, { readRawLessonContent: () => content }, () => clock.now, progress);
  return { port, clock, progress };
};
const tileFor = (run: { tiles: readonly { id: string; fslGloss: string }[] }, letter: string) => run.tiles.find((t) => t.fslGloss === letter)!.id;

describe('SpeedrunPort', () => {
  it('starts a 60 s run on a word from the draft bank, with picture tiles that include its next letter', () => {
    const { port } = setup();
    expect(port.isSpeedrunAvailable()).toBe(true);
    const run = port.startSpeedrun({ relaxed: false })!;
    const bank = [...promptsJson.speedrunWords.words, ...promptsJson.spellWords.flatMap((l) => l.words)];
    expect(bank).toContain(run.word);
    expect(run).toMatchObject({ signed: '', lettersSigned: 0, remainingMs: 60_000, durationMs: 60_000, relaxed: false, finished: false, rank: null });
    expect(run.nextLetter?.fslGloss).toBe(run.word[0]);
    expect(run.tiles.map((t) => t.id)).toContain(run.nextLetter!.id);
    expect(run.tiles.every((t) => t.referenceMedia.some((m) => m.type === 'ILLUSTRATION'))).toBe(true);
  });

  it('gives Relaxed timing twice as long', () => {
    expect(setup().port.startSpeedrun({ relaxed: true })).toMatchObject({ durationMs: 120_000, remainingMs: 120_000, relaxed: true });
  });

  it('advances on the right letter, counts a wrong one, and moves on to the next word', () => {
    const { port, clock } = setup();
    let run = port.startSpeedrun({ relaxed: false })!;
    const first = run.word;
    const wrong = run.tiles.find((t) => t.fslGloss !== run.word[0])!;
    clock.now = 1000;
    run = port.signLetter(wrong.id);
    expect(run).toMatchObject({ lastTry: { letterId: wrong.id, correct: false }, mistakes: 1, lettersSigned: 0 });
    for (const letter of first) run = port.signLetter(tileFor(run, letter));
    expect(run).toMatchObject({ lettersSigned: first.length, wordsDone: 1, signed: '', lastTry: { correct: true } });
    expect(run.word).not.toBe(first);
  });

  it('counts down on ticks, pauses while the camera is not ready, and ends with a rank at time-up', () => {
    const { port, clock } = setup();
    port.startSpeedrun({ relaxed: false });
    clock.now = 20_000;
    expect(port.tick().remainingMs).toBe(40_000);
    port.setPaused(true);
    clock.now = 50_000;
    expect(port.tick()).toMatchObject({ remainingMs: 40_000, paused: true });
    port.setPaused(false);
    clock.now = 90_000;
    expect(port.tick()).toMatchObject({ finished: true, remainingMs: 0, rank: 'Baguhan', nextLetter: null });
  });

  it('saves the best letters per timing mode once a run ends, and counts the run for the streak', () => {
    const { port, clock, progress } = setup();
    const run = port.startSpeedrun({ relaxed: false })!;
    expect(run.best).toBe(0);
    port.signLetter(tileFor(run, run.word[0]));
    clock.now = 61_000;
    expect(port.tick()).toMatchObject({ finished: true, lettersSigned: 1, best: 1, newBest: true });
    port.tick(); // reported once
    expect(progress.state().speedrunBest).toEqual({ timed: 1, relaxed: 0 });
    expect(progress.state().streak).toMatchObject({ current: 1, last: '2026-11-23' });
    clock.now = 70_000;
    port.startSpeedrun({ relaxed: false });
    clock.now = 140_000;
    expect(port.tick()).toMatchObject({ finished: true, lettersSigned: 0, best: 1, newBest: false });
  });

  it('starts each run on a new word order and resets the counts', () => {
    const { port, clock } = setup();
    const run = port.startSpeedrun({ relaxed: false })!;
    port.signLetter(tileFor(run, run.word[0]));
    clock.now = 5000;
    expect(port.startSpeedrun({ relaxed: false })).toMatchObject({ lettersSigned: 0, remainingMs: 60_000, lastTry: null });
  });

  it('is unavailable when the catalog shows no letters (a reviewed-only build), and refuses letters before a start', () => {
    const { port } = setup({ schemaVersion: 1, modules: [] });
    expect(port.isSpeedrunAvailable()).toBe(false);
    expect(port.startSpeedrun({ relaxed: false })).toBeUndefined();
    expect(() => port.signLetter('alphabet-a')).toThrow('NO_ACTIVE_SPEEDRUN');
  });
});
