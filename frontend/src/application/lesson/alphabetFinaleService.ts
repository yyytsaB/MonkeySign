import type { FslSignItem } from '../../domain/content/catalog.types';
import { advanceAlphabetRun, alphabetRunResult, currentLetter, startAlphabetRun, type AlphabetRunState } from '../../domain/lesson/alphabetRun';
import type { AlphabetFinalePort, FinaleRun } from '../../ports/inbound/alphabetFinalePort';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';

interface ActiveRun {
  state: AlphabetRunState;
  result: FinaleRun['result'];
  /** The last snapshot: an ignored move returns it unchanged. */
  shown?: FinaleRun;
}

/**
 * The Alphabet Finale: every camera-scored letter in catalog order, opened by winning every alphabet module's Boss
 * Fight. `now` is the injected clock (ms). Each signed letter is mastery evidence (a camera answer with no cue cards,
 * a self-check with them); a finished run is reported to `progress` once.
 */
export function createAlphabetFinaleService(catalog: CatalogQueryPort, now: () => number, progress: ProgressRecorderPort): AlphabetFinalePort {
  let active: ActiveRun | null = null;
  const modules = () => catalog.loadFslCatalog().modules.filter((m) => m.signs.some((s) => s.category === 'ALPHABET'));
  const letters = (): FslSignItem[] => modules().flatMap((m) => m.signs).filter((s) => s.category === 'ALPHABET' && s.targetPose);
  const availability: AlphabetFinalePort['availability'] = () => {
    if (letters().length === 0) return 'HIDDEN';
    return modules().every((m) => progress.isModuleCleared(m.slug)) ? 'OPEN' : 'LOCKED';
  };

  const snapshot = ({ state, result }: Omit<ActiveRun, 'shown'>): FinaleRun => {
    const signs = new Map(letters().map((s) => [s.id, s]));
    const pick = (ids: readonly string[]) => ids.flatMap((id) => signs.get(id) ?? []);
    const letterId = currentLetter(state);
    return {
      letter: letterId ? (signs.get(letterId) ?? null) : null,
      position: state.index + 1,
      total: state.letters.length,
      letters: pick(state.letters),
      signed: pick(state.signed),
      skipped: pick(state.skipped),
      cueCards: state.cueCards,
      finished: state.finished,
      result,
    };
  };
  const current = () => {
    if (!active) throw new Error('NO_ACTIVE_FINALE');
    return active;
  };
  const advance = (input: Parameters<typeof advanceAlphabetRun>[1]) => {
    const a = current();
    const before = a.state;
    a.state = advanceAlphabetRun(before, input, now());
    if (a.state === before && a.shown) return a.shown;
    if ('matched' in input) progress.signAnswered(input.matched, a.state.cueCards ? 'SELF_CHECK' : 'CAMERA', true);
    const result = alphabetRunResult(a.state);
    if (result) {
      const { done, bestMs } = progress.alphabetFinale();
      progress.alphabetFinaleFinished(result);
      a.result = {
        timeMs: result.timeMs,
        cleared: result.cleared,
        firstClear: result.cleared && !done,
        newBest: result.bestTimeCounts && result.timeMs > 0 && (bestMs === 0 || result.timeMs < bestMs),
      };
    }
    return (a.shown = snapshot(a));
  };

  return {
    availability,
    record: () => progress.alphabetFinale(),
    start({ cueCards }) {
      if (availability() !== 'OPEN') return undefined;
      active = { state: startAlphabetRun(letters().map((s) => s.id), now(), { cueCards }), result: null };
      return (active.shown = snapshot(active));
    },
    letterMatched: (letterId) => advance({ matched: letterId }),
    skipLetter: () => advance({ skip: true }),
  };
}
