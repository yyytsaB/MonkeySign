import type { FslSignItem } from '../../domain/content/catalog.types';
import { validateLessonContent } from '../../domain/lesson/lessonContent';
import { buildSpellSteps, type LessonStep } from '../../domain/lesson/lessonSteps';
import { advanceSpeedrun, currentWord, remainingMs, speedrunRank, startSpeedrun, type SpeedrunInput, type SpeedrunState } from '../../domain/lesson/speedrun';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { SpeedrunPort, SpeedrunRun } from '../../ports/inbound/speedrunPort';
import type { LessonContentRepositoryPort } from '../../ports/outbound/lessonContentRepositoryPort';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';
import { createSessionProgress } from '../progress/progressService';

const RELAXED_FACTOR = 2;
const DURATION_MS = 60_000;

type SpellStep = Extract<LessonStep, { kind: 'SPELL_WORD' }>;
interface ActiveRun {
  state: SpeedrunState;
  /** One spelling step per word, in run order: the word's letter signs and its tiles. */
  steps: readonly SpellStep[];
  relaxed: boolean;
  lastTry: SpeedrunRun['lastTry'];
  /** The saved best for this mode when the run started. */
  bestBefore: number;
  reported: boolean;
}

/**
 * The 60-second fingerspelling Speedrun: the draft Speedrun words plus every bonus-round word, spelled with the
 * catalog's alphabet signs (picture tiles or the camera). `now` is the injected clock (ms); a finished run is
 * reported to `progress` (best per timing mode, streak).
 */
export function createSpeedrunService(
  catalog: CatalogQueryPort,
  random: () => number,
  content: LessonContentRepositoryPort,
  now: () => number,
  progress: ProgressRecorderPort = createSessionProgress(catalog),
): SpeedrunPort {
  let active: ActiveRun | null = null;
  const letters = () => catalog.loadFslCatalog().modules.flatMap((m) => m.signs).filter((s) => s.category === 'ALPHABET');
  /** A fresh, shuffled set of spelling steps for every word whose letters (with pictures) the catalog shows. */
  const steps = (): SpellStep[] => {
    const { speedrunWords, spellWords } = validateLessonContent(content.readRawLessonContent());
    const words = [...new Set([...(speedrunWords?.words ?? []), ...spellWords.flatMap((l) => l.words)])];
    const pictured = letters().filter((s) => s.referenceMedia.some((m) => m.type === 'ILLUSTRATION'));
    return buildSpellSteps(words, pictured, random) as SpellStep[];
  };

  const snapshot = (a: ActiveRun): SpeedrunRun => {
    const signs = new Map<string, FslSignItem>(letters().map((s) => [s.id, s]));
    const { word, signed } = currentWord(a.state);
    const step = a.steps[a.state.wordIndex];
    const finished = a.state.finished;
    return {
      word,
      signed,
      nextLetter: finished ? null : (signs.get(step.letterIds[a.state.letterIndex]) ?? null),
      tiles: step.tileIds.flatMap((id) => signs.get(id) ?? []),
      lettersSigned: a.state.lettersSigned,
      wordsDone: a.state.wordsDone,
      mistakes: a.state.mistakes,
      remainingMs: remainingMs(a.state),
      durationMs: a.state.durationMs,
      relaxed: a.relaxed,
      paused: a.state.paused,
      lastTry: a.lastTry,
      finished,
      rank: finished ? speedrunRank(a.state.lettersSigned) : null,
      best: Math.max(a.bestBefore, finished ? a.state.lettersSigned : 0),
      newBest: finished && a.state.lettersSigned > a.bestBefore,
    };
  };
  const current = () => {
    if (!active) throw new Error('NO_ACTIVE_SPEEDRUN');
    return active;
  };
  const advance = (input: SpeedrunInput) => {
    const a = current();
    a.state = advanceSpeedrun(a.state, input, now());
    if (a.state.finished && !a.reported) {
      a.reported = true;
      progress.speedrunFinished(a.state.lettersSigned, a.relaxed);
    }
    return a;
  };

  return {
    isSpeedrunAvailable: () => steps().length > 0,
    startSpeedrun({ relaxed }) {
      const order = steps();
      if (order.length === 0) return undefined;
      const state = startSpeedrun(order.map((s) => s.word), now(), relaxed ? DURATION_MS * RELAXED_FACTOR : DURATION_MS);
      active = { state, steps: order, relaxed, lastTry: null, bestBefore: progress.speedrunBest(relaxed), reported: false };
      return snapshot(active);
    },
    signLetter(letterId) {
      const before = current().state;
      const letter = letters().find((s) => s.id === letterId)?.fslGloss ?? '';
      const a = advance({ letter });
      if (!before.finished && !a.state.finished) a.lastTry = { letterId, correct: a.state.lettersSigned > before.lettersSigned };
      return snapshot(a);
    },
    tick: () => snapshot(advance({ tick: true })),
    setPaused: (paused) => snapshot(advance({ paused })),
  };
}
