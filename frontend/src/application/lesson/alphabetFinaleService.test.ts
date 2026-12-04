import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import { createCatalogService } from '../catalog/catalogService';
import { createSessionProgress } from '../progress/progressService';
import { createAlphabetFinaleService } from './alphabetFinaleService';

// The shipped catalog, session progress on a fixed day and a hand-driven clock (ms).
const setup = (options: { reviewedOnly?: boolean } = {}) => {
  const clock = { now: 0 };
  const catalog = createCatalogService({ readRawCatalog: () => catalogJson }, options);
  const progress = createSessionProgress(catalog, () => '2026-11-23');
  const port = createAlphabetFinaleService(catalog, () => clock.now, progress);
  const clearAlphabet = () => ['alphabet-a-m', 'alphabet-n-z'].forEach((slug) => progress.moduleCleared(slug));
  return { port, clock, progress, clearAlphabet };
};
const glosses = (signs: readonly { fslGloss: string }[]) => signs.map((s) => s.fslGloss).join('');

describe('AlphabetFinalePort', () => {
  it('is locked until both alphabet Boss Fights are won', () => {
    const { port, progress } = setup();
    expect(port.availability()).toBe('LOCKED');
    expect(port.start({ cueCards: true })).toBeUndefined();
    progress.moduleCleared('alphabet-a-m');
    expect(port.availability()).toBe('LOCKED');
    progress.moduleCleared('alphabet-n-z');
    expect(port.availability()).toBe('OPEN');
  });

  it('is in a reviewed-only build too, now that every letter is reviewed (Dec 4, 2026): locked until both Boss Fights', () => {
    expect(setup({ reviewedOnly: true }).port.availability()).toBe('LOCKED');
  });

  it('runs A to Z in catalog order and counts only the letter asked now', () => {
    const { port, clearAlphabet } = setup();
    clearAlphabet();
    let run = port.start({ cueCards: true })!;
    expect(run).toMatchObject({ position: 1, total: 26, cueCards: true, finished: false, result: null });
    expect(glosses(run.letters)).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ'); // the whole run, for its A–Z strip
    expect(run.letter?.fslGloss).toBe('A');
    run = port.letterMatched(run.letter!.id);
    expect(run.letter?.fslGloss).toBe('B');
    expect(port.letterMatched('alphabet-a').position).toBe(2); // a late match of A does not count again
    run = port.skipLetter();
    expect(run).toMatchObject({ position: 3 });
    expect(glosses(run.signed)).toBe('A');
    expect(glosses(run.skipped)).toBe('B');
  });

  it('reports each signed letter as mastery evidence: camera without cue cards, self-check with them', () => {
    const { port, progress, clearAlphabet } = setup();
    clearAlphabet();
    const withCards = port.start({ cueCards: true })!;
    port.letterMatched(withCards.letter!.id);
    const before = progress.state().signs['alphabet-a'].m;
    const noCards = port.start({ cueCards: false })!;
    port.letterMatched(noCards.letter!.id);
    expect(before).toBe(1);
    expect(progress.state().signs['alphabet-a'].m).toBe(2);
    port.letterMatched(port.start({ cueCards: true })!.letter!.id);
    port.letterMatched(port.start({ cueCards: true })!.letter!.id);
    expect(progress.state().signs['alphabet-a'].m).toBe(2); // a self-check never lifts past 2
  });

  it('finishes after Z, records it once, and pays the first-clear bonus only the first time', () => {
    const { port, clock, clearAlphabet } = setup();
    clearAlphabet();
    let run = port.start({ cueCards: false })!;
    clock.now = 1000;
    for (let i = 0; i < 3; i++) run = port.skipLetter();
    while (run.letter) run = port.letterMatched(run.letter.id);
    expect(run.result).toEqual({ timeMs: 1000, cleared: true, firstClear: true, newBest: false });
    expect(port.record()).toEqual({ done: true, bestMs: 0 });
    expect(port.skipLetter()).toBe(run); // nothing more after the end

    run = port.start({ cueCards: false })!;
    clock.now = 61_000;
    while (run.letter) run = port.letterMatched(run.letter.id);
    expect(run.result).toEqual({ timeMs: 60_000, cleared: true, firstClear: false, newBest: true });
    expect(port.record()).toEqual({ done: true, bestMs: 60_000 });
  });

  it('does not clear with more than 3 skips', () => {
    const { port, clearAlphabet } = setup();
    clearAlphabet();
    let run = port.start({ cueCards: true })!;
    for (let i = 0; i < 4; i++) run = port.skipLetter();
    while (run.letter) run = port.letterMatched(run.letter.id);
    expect(run.result).toMatchObject({ cleared: false, firstClear: false });
    expect(port.record().done).toBe(false);
  });

  it('refuses moves before a start', () => {
    expect(() => setup().port.skipLetter()).toThrow('NO_ACTIVE_FINALE');
  });
});
