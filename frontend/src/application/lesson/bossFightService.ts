import type { FslSignItem } from '../../domain/content/catalog.types';
import { advanceBossFight, BOSS_HP, currentPrompt, DAMAGE, LIVES, startBossFight, type BossFightState } from '../../domain/lesson/bossFight';
import type { StoreItemId } from '../../domain/progress/progress';
import { STORE_ITEMS } from '../../domain/progress/store';
import { validateLessonContent } from '../../domain/lesson/lessonContent';
import { buildQuizQuestions, buildSignItSteps, buildSpellSteps, checkAnswer, isCameraScorable, shuffle } from '../../domain/lesson/lessonSteps';
import type { BossFightPort, BossPrompt, BossRun } from '../../ports/inbound/bossFightPort';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { LessonQuizPort } from '../../ports/inbound/lessonQuizPort';
import type { LessonContentRepositoryPort } from '../../ports/outbound/lessonContentRepositoryPort';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';

const PROMPT_MS = 10_000;
/** Holding a sign for the camera takes longer than picking a card (user decision, Nov 23, 2026). */
const SIGN_PROMPT_MS = 20_000;
/** Fingerspelling words mixed into an alphabet module's fight. */
const SPELL_PROMPTS = 3;
/** "Sign it" prompts for the module's camera-scorable signs. */
const SIGN_PROMPTS = 4;
/** 3-in-1 Kape: extra time on every prompt of one fight. */
const KAPE_MS = 5_000;
const BOOSTERS: readonly StoreItemId[] = ['KAPE', 'PANDESAL', 'PAMATO'];

interface ActiveFight {
  moduleSlug: string;
  state: BossFightState<BossPrompt>;
  signs: ReadonlyMap<string, FslSignItem>;
  relaxed: boolean;
  /** Time spent on the current prompt (paused time excluded), and when the clock was last read. */
  promptMs: number;
  lastReadMs: number;
  paused: boolean;
  spelledCount: number;
  last: BossRun['last'];
  boosters: StoreItemId[];
  extraMs: number;
}

const baseLimit = (prompt: BossPrompt | null) => (prompt?.kind === 'SIGN_IT' ? SIGN_PROMPT_MS : PROMPT_MS);

/**
 * The end-of-module Boss Fight: card-pick questions on every sign of the module (scenarios, pictures, meanings) plus,
 * in alphabet modules, words to fingerspell; 10 s per prompt (none in Relaxed timing). Unlocks once every lesson of
 * the module is done. `now` is the injected clock (ms); `progress` records a won fight (module cleared).
 */
export function createBossFightService(
  catalog: CatalogQueryPort,
  lessons: LessonQuizPort,
  random: () => number,
  content: LessonContentRepositoryPort,
  now: () => number,
  progress: ProgressRecorderPort,
): BossFightPort {
  let active: ActiveFight | null = null;
  const everySign = () => catalog.loadFslCatalog().modules.flatMap((m) => m.signs);
  const available = (slug: string) => {
    const path = lessons.listLessons(slug).filter((l) => !l.bonus);
    return catalog.getModuleBySlug(slug) !== undefined && path.length > 0 && path.every((l) => l.completed);
  };

  const prompts = (slug: string): BossPrompt[] => {
    const module = catalog.getModuleBySlug(slug)!;
    const { situations, spellWords } = validateLessonContent(content.readRawLessonContent());
    const all = everySign();
    const questions = buildQuizQuestions(module.signs, module.signs, random, all, situations) as BossPrompt[];
    const words = spellWords.find((l) => l.moduleSlug === slug)?.words ?? [];
    const letters = all.filter((s) => s.category === 'ALPHABET' && s.referenceMedia.some((m) => m.type === 'ILLUSTRATION'));
    const spelling = buildSpellSteps(words, letters, random).slice(0, SPELL_PROMPTS) as BossPrompt[];
    const signIts = buildSignItSteps(module.signs, random, SIGN_PROMPTS) as BossPrompt[];
    return shuffle([...questions, ...spelling, ...signIts], random);
  };

  const snapshot = (a: ActiveFight): BossRun => {
    const prompt = currentPrompt(a.state);
    const sign = prompt && prompt.kind !== 'SPELL_WORD' ? (a.signs.get(prompt.signId) ?? null) : null;
    const optionIds = !prompt ? [] : prompt.kind === 'SPELL_WORD' ? prompt.tileIds : prompt.optionIds;
    return {
      moduleSlug: a.moduleSlug,
      prompt,
      sign,
      options: optionIds.flatMap((id) => a.signs.get(id) ?? []),
      situation: prompt?.kind === 'SITUATION' ? prompt.prompt : null,
      spelled: prompt?.kind === 'SPELL_WORD' ? prompt.word.slice(0, a.spelledCount) : '',
      cameraAnswer: prompt?.kind === 'SIGN_IT' || (prompt?.kind === 'SITUATION' && isCameraScorable(sign ?? undefined)),
      hp: a.state.hp,
      maxHp: BOSS_HP,
      damage: a.state.damage,
      lives: a.state.lives,
      maxLives: a.state.maxLives,
      hits: a.state.hits,
      misses: a.state.misses,
      last: a.last,
      relaxed: a.relaxed,
      remainingMs: a.relaxed || !prompt ? null : limitOf(a, prompt) - a.promptMs,
      timerPaused: a.paused,
      outcome: a.state.outcome,
      boosters: a.boosters,
    };
  };
  const limitOf = (a: ActiveFight, prompt: BossPrompt | null) => baseLimit(prompt) + a.extraMs;
  const current = () => {
    if (!active) throw new Error('NO_ACTIVE_BOSS_FIGHT');
    return active;
  };
  /** Moves on to the next prompt with a fresh timer. */
  const settle = (a: ActiveFight, input: { correct: boolean } | { timedOut: true }, answer: FslSignItem | null) => {
    a.state = advanceBossFight(a.state, input);
    if (a.state.outcome !== 'FIGHTING') {
      if (a.state.outcome === 'CLEARED') progress.moduleCleared(a.moduleSlug);
      progress.bossFightFinished?.({ cleared: a.state.outcome === 'CLEARED', misses: a.state.misses });
      progress.activityDone('BOSS_FIGHT');
    }
    a.last = { correct: 'correct' in input && input.correct, timedOut: 'timedOut' in input, answer };
    a.promptMs = 0;
    a.spelledCount = 0;
    a.paused = false; // a new prompt: the screen pauses it again if it waits for the camera
  };
  /** Reads the clock; true when the current prompt ran out of time (it then counts as a time-out). */
  const timedOut = (a: ActiveFight): boolean => {
    const t = now();
    if (!a.relaxed && !a.paused && a.state.outcome === 'FIGHTING') a.promptMs += Math.max(0, t - a.lastReadMs);
    a.lastReadMs = Math.max(a.lastReadMs, t);
    if (a.relaxed || a.promptMs < limitOf(a, currentPrompt(a.state))) return false;
    settle(a, { timedOut: true }, null);
    return true;
  };

  return {
    isBossFightAvailable: available,
    ownedBoosters() {
      const owned = progress.itemsOwned();
      return STORE_ITEMS.filter((i) => BOOSTERS.includes(i.id) && owned[i.id] > 0).map((i) => ({ ...i, owned: owned[i.id] }));
    },
    startBossFight(slug, { relaxed, boosters = [] }) {
      if (!available(slug)) return undefined;
      const all = everySign();
      // Kape adds time, so it is kept for a timed fight; each chosen booster is used up only if one is owned.
      const used = BOOSTERS.filter((id) => boosters.includes(id) && !(id === 'KAPE' && relaxed) && progress.useItem(id));
      active = {
        moduleSlug: slug,
        state: startBossFight(prompts(slug), {
          lives: LIVES + (used.includes('PANDESAL') ? 1 : 0),
          damage: DAMAGE * (used.includes('PAMATO') ? 2 : 1),
        }),
        boosters: used,
        extraMs: used.includes('KAPE') ? KAPE_MS : 0,
        signs: new Map(all.map((s) => [s.id, s])),
        relaxed,
        promptMs: 0,
        lastReadMs: now(),
        paused: false,
        spelledCount: 0,
        last: null,
      };
      return snapshot(active);
    },
    answerBoss(choiceId) {
      const a = current();
      const prompt = currentPrompt(a.state);
      if (prompt?.kind === 'SPELL_WORD') throw new Error('NOT_A_CHOICE');
      if (!prompt || timedOut(a)) return snapshot(a);
      const correct = checkAnswer(prompt, choiceId);
      progress.signAnswered(prompt.signId, 'CARD', correct); // a time-out is not reported: the learner may not have looked
      settle(a, { correct }, a.signs.get(prompt.signId) ?? null);
      return snapshot(a);
    },
    spellBossLetter(letterId) {
      const a = current();
      const prompt = currentPrompt(a.state);
      if (prompt && prompt.kind !== 'SPELL_WORD') throw new Error('NOT_A_SPELL_WORD');
      if (!prompt || timedOut(a)) return snapshot(a);
      if (prompt.letterIds[a.spelledCount] !== letterId) settle(a, { correct: false }, null);
      else if (a.spelledCount + 1 === prompt.letterIds.length) settle(a, { correct: true }, null);
      else a.spelledCount += 1;
      return snapshot(a);
    },
    tickBoss() {
      const a = current();
      timedOut(a);
      return snapshot(a);
    },
    setBossTimerPaused(paused) {
      const a = current();
      timedOut(a);
      a.paused = paused;
      return snapshot(a);
    },
  };
}
