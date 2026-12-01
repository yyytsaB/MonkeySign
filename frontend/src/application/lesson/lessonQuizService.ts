import type { FslSignItem } from '../../domain/content/catalog.types';
import { validateLessonContent, type LessonContent } from '../../domain/lesson/lessonContent';
import { buildLessonPath, isLessonAvailable } from '../../domain/lesson/lessonPath';
import { mascotLine } from '../../domain/lesson/mascotLines';
import {
  buildLessonSteps,
  buildMasterSteps,
  buildPracticeSteps,
  buildQuizQuestions,
  buildSpellSteps,
  checkAnswer,
  checkLetter,
  isCameraScorable,
  retryStep,
  type LessonStep,
} from '../../domain/lesson/lessonSteps';
import { scoreQuiz } from '../../domain/lesson/quizScore';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { LessonQuizPort, LessonRun, QuizRun } from '../../ports/inbound/lessonQuizPort';
import type { LessonContentRepositoryPort } from '../../ports/outbound/lessonContentRepositoryPort';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';

interface ActiveLesson {
  moduleSlug: string;
  lessonNumber: number;
  bonus: boolean;
  stage: LessonRun['stage'];
  /** The built steps, then one retry appended for every wrong answer (retries of retries too). */
  steps: LessonStep[];
  /** How many steps were built; later ones are retries. */
  builtCount: number;
  signs: ReadonlyMap<string, FslSignItem>;
  stepIndex: number;
  /** First answers (or completed matches), by step index. */
  answers: Map<number, { choiceId: string; correct: boolean }>;
  /** Matching-pairs progress, by step index. */
  matches: Map<number, NonNullable<LessonRun['match']>>;
  /** "Sign it" choices, by step index. */
  signIts: Map<number, NonNullable<LessonRun['signIt']>>;
  /** Spelling progress, by step index. */
  spells: Map<number, NonNullable<LessonRun['spell']>>;
  /** Scenarios answered by signing to the camera, by step index. */
  signedScenarios: Set<number>;
  /** Master only (spec 010): hearts left (null in Learn and Practice); a mistake costs one instead of a retry. */
  hearts: number | null;
  /** Master's clock (none in Relaxed timing): time spent on the current step, paused time excluded. */
  relaxed: boolean;
  stepMs: number;
  lastReadMs: number;
  paused: boolean;
  /** Steps whose time ran out (each answered wrong), by step index. */
  timeouts: Set<number>;
}

interface ActiveQuiz {
  moduleSlug: string;
  questions: LessonStep[];
  signs: ReadonlyMap<string, FslSignItem>;
  index: number;
  /** First answers (sign ids), by question index. */
  answers: (string | null)[];
}

const SIGN_IT_START: NonNullable<LessonRun['signIt']> = { cardPick: false, shownReference: false };

/** Master (spec 010): hearts, and time per step; signing to the camera takes longer than picking. */
const MASTER_HEARTS = 3;
const PICK_MS = 10_000;
const SIGN_MS = 15_000;

const NO_MATCH_YET: NonNullable<LessonRun['match']> = { matchedIds: [], mistakes: 0, lastTry: null };
const NOT_SPELLED_YET: NonNullable<LessonRun['spell']> = { spelledCount: 0, mistakes: 0, lastTry: null };

/**
 * `random` (0 <= r < 1) orders each lesson's exercises and options; the composition root passes Math.random.
 * `content` supplies the draft scenarios and bonus spelling words (validated on first use).
 * `progress` holds completed lessons and takes every scored answer (saved on this device in the app).
 * `now` is the injected clock (ms) for Master's time per step.
 */
export function createLessonQuizService(
  catalog: CatalogQueryPort,
  random: () => number,
  content: LessonContentRepositoryPort,
  progress: ProgressRecorderPort,
  now: () => number,
): LessonQuizPort {
  let active: ActiveLesson | null = null;
  let quiz: ActiveQuiz | null = null;

  // Placeholder media shared across modules must not become a question, so steps see the whole catalog.
  const everySign = () => catalog.loadFslCatalog().modules.flatMap((m) => m.signs);
  const completedIn = (moduleSlug: string) => new Set(progress.completedLessons(moduleSlug));
  let validContent: LessonContent | undefined;
  const lessonContent = () => (validContent ??= validateLessonContent(content.readRawLessonContent()));
  /**
   * A module's lessons, plus its bonus round when it has spelling words: their letters may come from this module
   * and the alphabet modules before it (in catalog order); words with a letter not in the catalog are left out.
   */
  const pathOf = (moduleSlug: string) => {
    const modules = catalog.loadFslCatalog().modules;
    const at = modules.findIndex((m) => m.slug === moduleSlug);
    if (at < 0) return undefined;
    const module = modules[at];
    const lessons = buildLessonPath(module.signs.map((s) => s.id));
    const words = lessonContent().spellWords.find((l) => l.moduleSlug === moduleSlug)?.words ?? [];
    const letters = modules.slice(0, at + 1).flatMap((m) => m.signs.filter((s) => s.category === 'ALPHABET'));
    const spelling = (r: () => number) => buildSpellSteps(words, letters, r);
    const bonusSize = spelling(() => 0).length;
    return { module, lessons, spelling, bonus: bonusSize > 0 ? { number: lessons.length + 1, size: bonusSize } : null };
  };

  const snapshot = (a: ActiveLesson): LessonRun => {
    const step = a.steps[a.stepIndex] ?? null;
    const signOf = (id: string) => a.signs.get(id);
    const built = (i: number) => i < a.builtCount;
    const firstAnswers = [...a.answers.entries()].filter(([i]) => built(i)).map(([, x]) => x);
    const spell = step?.kind === 'SPELL_WORD' ? (a.spells.get(a.stepIndex) ?? NOT_SPELLED_YET) : null;
    return {
      moduleSlug: a.moduleSlug,
      lessonNumber: a.lessonNumber,
      bonus: a.bonus,
      stage: a.stage,
      stepIndex: a.stepIndex,
      stepCount: a.steps.length,
      step,
      sign:
        step?.kind === 'SPELL_WORD'
          ? (signOf(step.letterIds[spell?.spelledCount ?? 0] ?? '') ?? null)
          : step && 'signId' in step
            ? (signOf(step.signId) ?? null)
            : null,
      options: (step?.kind === 'MATCH_PAIRS'
        ? step.leftIds
        : step?.kind === 'SPELL_WORD'
          ? step.tileIds
          : step && 'optionIds' in step
            ? step.optionIds
            : []
      ).flatMap((id) => signOf(id) ?? []),
      situation: step?.kind === 'SITUATION' ? step.prompt : null,
      spell,
      answer: a.answers.get(a.stepIndex) ?? null,
      match: step?.kind === 'MATCH_PAIRS' ? (a.matches.get(a.stepIndex) ?? NO_MATCH_YET) : null,
      score: {
        correct: firstAnswers.filter((x) => x.correct).length,
        total: a.steps.filter((s, i) => built(i) && s.kind !== 'INTRO').length,
        retried: firstAnswers.filter((x) => !x.correct).length,
        cameraMatches:
          [...a.answers.keys()].filter((i) => a.steps[i]?.kind === 'SIGN_IT' && !a.signIts.get(i)?.cardPick).length +
          a.signedScenarios.size,
        cardPicks: [...a.signIts.values()].filter((x) => x.cardPick).length,
        shownReferences: [...a.signIts.values()].filter((x) => x.shownReference).length,
      },
      signIt: step?.kind === 'SIGN_IT' ? (a.signIts.get(a.stepIndex) ?? SIGN_IT_START) : null,
      cameraAnswer: step?.kind === 'SITUATION' && !a.answers.has(a.stepIndex) && isCameraScorable(signOf(step.signId)),
      isRetry: step !== null && !built(a.stepIndex),
      canGoBack: step !== null && a.stepIndex > 0 && a.hearts === null,
      hearts: a.hearts === null ? null : { left: a.hearts, max: MASTER_HEARTS },
      remainingMs: timed(a) ? Math.max(0, limitOf(a) - a.stepMs) : null,
      timerPaused: a.paused,
      timedOut: a.timeouts.has(a.stepIndex),
      outOfHearts: a.hearts === 0,
      finished: step === null,
    };
  };

  /** Master's clock runs on an unanswered step (not in Relaxed timing). */
  const timed = (a: ActiveLesson) => a.hearts !== null && !a.relaxed && a.stepIndex < a.steps.length && !a.answers.has(a.stepIndex);
  /** Signing to the camera ("sign it", or a scenario the camera can score) gets longer than a pick. */
  const limitOf = (a: ActiveLesson) => {
    const step = a.steps[a.stepIndex];
    const byCamera =
      (step?.kind === 'SIGN_IT' && !a.signIts.get(a.stepIndex)?.cardPick) || (step?.kind === 'SITUATION' && isCameraScorable(a.signs.get(step.signId)));
    return byCamera ? SIGN_MS : PICK_MS;
  };
  /** Reads the clock: a Master step whose time ran out is answered wrong (it costs a heart). */
  const readClock = (a: ActiveLesson) => {
    const t = now();
    const running = timed(a) && !a.paused;
    if (running) a.stepMs += Math.max(0, t - a.lastReadMs);
    a.lastReadMs = Math.max(a.lastReadMs, t);
    if (!running || a.stepMs < limitOf(a)) return;
    a.timeouts.add(a.stepIndex);
    record(a, { choiceId: '', correct: false });
  };

  /** Signs of the module's lessons done (the bonus round adds none). */
  const quizPool = (moduleSlug: string) => {
    const path = pathOf(moduleSlug);
    const done = completedIn(moduleSlug);
    const ids = new Set(path?.lessons.filter((l) => done.has(l.number)).flatMap((l) => l.signIds));
    return { path, pool: path?.module.signs.filter((s) => ids.has(s.id)) ?? [] };
  };

  const quizSnapshot = (q: ActiveQuiz): QuizRun => {
    const question = q.questions[q.index] ?? null;
    const finished = question === null;
    const choiceId = q.answers[q.index] ?? null;
    const score = finished ? scoreQuiz(q.questions, q.answers) : null;
    return {
      moduleSlug: q.moduleSlug,
      index: q.index,
      count: q.questions.length,
      question,
      sign: question && 'signId' in question ? (q.signs.get(question.signId) ?? null) : null,
      options: (question && 'optionIds' in question ? question.optionIds : []).flatMap((id) => q.signs.get(id) ?? []),
      situation: question?.kind === 'SITUATION' ? question.prompt : null,
      answer: question && choiceId !== null ? { choiceId, correct: checkAnswer(question, choiceId) } : null,
      cameraAnswer: question?.kind === 'SITUATION' && choiceId === null && isCameraScorable(q.signs.get(question.signId)),
      finished,
      result: score && {
        correct: score.correct,
        total: score.total,
        missed: score.missedSignIds.flatMap((id) => q.signs.get(id) ?? []),
      },
    };
  };
  const currentQuiz = () => {
    if (!quiz) throw new Error('NO_ACTIVE_QUIZ');
    return quiz;
  };

  /**
   * Keeps the first answer to the current step; a wrong one is asked again at the end of the lesson, or in Master costs
   * a heart instead.
   */
  const record = (a: ActiveLesson, answer: { choiceId: string; correct: boolean }) => {
    if (a.answers.has(a.stepIndex)) return;
    a.answers.set(a.stepIndex, answer);
    reportSign(a, answer.correct);
    if (answer.correct) return;
    if (a.hearts === null) a.steps.push(retryStep(a.steps[a.stepIndex], random));
    else a.hearts -= 1;
  };

  /**
   * A first answer about one sign moves its mastery: card picks and scenarios (CARD, or CAMERA when signed), and
   * "sign it" (CAMERA, or CARD by card pick). Matching pairs and spelling are not about one sign: not reported.
   */
  const reportSign = (a: ActiveLesson, correct: boolean) => {
    const step = a.steps[a.stepIndex];
    if (!step || !(step.kind === 'PICK_MEANING' || step.kind === 'PICK_SIGN' || step.kind === 'SITUATION' || step.kind === 'SIGN_IT')) return;
    if (a.timeouts.has(a.stepIndex)) return; // the learner may not have looked
    const byCamera = step.kind === 'SIGN_IT' ? !a.signIts.get(a.stepIndex)?.cardPick : a.signedScenarios.has(a.stepIndex);
    progress.signAnswered(step.signId, byCamera ? 'CAMERA' : 'CARD', correct);
  };

  const current = () => {
    if (!active) throw new Error('NO_ACTIVE_LESSON');
    return active;
  };
  /** Updates the current "sign it" step's choices, unless it is already answered. */
  const signIt = (change: Partial<NonNullable<LessonRun['signIt']>>) => {
    const a = current();
    if (a.steps[a.stepIndex]?.kind !== 'SIGN_IT') throw new Error('NOT_A_SIGN_IT');
    readClock(a);
    if (!a.answers.has(a.stepIndex)) a.signIts.set(a.stepIndex, { ...(a.signIts.get(a.stepIndex) ?? SIGN_IT_START), ...change });
    return snapshot(a);
  };
  /** Tries the next letter of the current spelling step; the word is answered once every letter is spelled. */
  const spellNext = (a: ActiveLesson, step: Extract<LessonStep, { kind: 'SPELL_WORD' }>, letterId: string) => {
    const was = a.spells.get(a.stepIndex) ?? NOT_SPELLED_YET;
    if (a.answers.has(a.stepIndex)) return snapshot(a);
    const correct = checkLetter(step, was.spelledCount, letterId);
    const now = {
      spelledCount: was.spelledCount + (correct ? 1 : 0),
      mistakes: was.mistakes + (correct ? 0 : 1),
      lastTry: { letterId, correct },
    };
    a.spells.set(a.stepIndex, now);
    if (now.spelledCount === step.letterIds.length) record(a, { choiceId: letterId, correct: now.mistakes === 0 });
    return snapshot(a);
  };

  return {
    listLessons(moduleSlug) {
      const done = completedIn(moduleSlug);
      const path = pathOf(moduleSlug);
      if (!path) return [];
      const entries = path.lessons.map((l) => ({ number: l.number, signCount: l.signIds.length, signIds: l.signIds, bonus: false }));
      if (path.bonus) entries.push({ number: path.bonus.number, signCount: path.bonus.size, signIds: [], bonus: true });
      return entries.map((l) => ({
        ...l,
        available: isLessonAvailable(l.number, done),
        completed: done.has(l.number),
        stage: l.bonus ? (done.has(l.number) ? 1 : 0) : progress.lessonStage(moduleSlug, l.number),
      }));
    },
    alphabetLessonsDone() {
      const alphabet = catalog.loadFslCatalog().modules.filter((m) => m.signs.some((s) => s.category === 'ALPHABET'));
      return alphabet.length > 0 && alphabet.every((m) => (pathOf(m.slug)?.lessons ?? []).every((l) => completedIn(m.slug).has(l.number)));
    },
    startLesson(moduleSlug, lessonNumber, { relaxed = false } = {}) {
      const path = pathOf(moduleSlug);
      const lesson = path?.lessons.find((l) => l.number === lessonNumber);
      const bonus = path?.bonus?.number === lessonNumber;
      if (!path || !(lesson || bonus) || !isLessonAvailable(lessonNumber, completedIn(moduleSlug))) return undefined;
      const all = everySign();
      // The lesson's next stage (spec 010): Learn while new (bonus rounds have no other), then Practice, then Master.
      const done = lesson ? progress.lessonStage(moduleSlug, lessonNumber) : 0;
      const stage = done >= 2 ? 3 : done === 1 ? 2 : 1;
      const build = stage === 3 ? buildMasterSteps : stage === 2 ? buildPracticeSteps : buildLessonSteps;
      const steps = lesson
        ? build(path.module.signs.filter((s) => lesson.signIds.includes(s.id)), path.module.signs, random, all, lessonContent().situations)
        : path.spelling(random);
      active = {
        moduleSlug,
        lessonNumber,
        bonus,
        stage,
        steps,
        builtCount: steps.length,
        signs: new Map(all.map((s) => [s.id, s])), // scenario options and bonus letters come from other modules
        stepIndex: 0,
        answers: new Map(),
        matches: new Map(),
        signIts: new Map(),
        spells: new Map(),
        signedScenarios: new Set(),
        hearts: stage === 3 ? MASTER_HEARTS : null,
        relaxed,
        stepMs: 0,
        lastReadMs: now(),
        paused: false,
        timeouts: new Set(),
      };
      return snapshot(active);
    },
    answerStep(choiceId) {
      const a = current();
      const step = a.steps[a.stepIndex];
      const cardPick = step?.kind === 'SIGN_IT' && a.signIts.get(a.stepIndex)?.cardPick;
      const choice = step?.kind === 'PICK_MEANING' || step?.kind === 'PICK_SIGN' || step?.kind === 'SITUATION';
      if (!choice && !cardPick) throw new Error('NOT_A_CHOICE');
      readClock(a);
      record(a, { choiceId, correct: checkAnswer(step, choiceId) });
      return snapshot(a);
    },
    showReference() {
      if (current().hearts !== null) throw new Error('NO_HINTS');
      return signIt({ shownReference: true });
    },
    recordCameraMatch() {
      const a = current();
      const step = a.steps[a.stepIndex];
      readClock(a);
      if (step?.kind === 'SPELL_WORD') return spellNext(a, step, step.letterIds[a.spells.get(a.stepIndex)?.spelledCount ?? 0] ?? '');
      if (step?.kind === 'SITUATION' && isCameraScorable(a.signs.get(step.signId))) {
        if (!a.answers.has(a.stepIndex)) {
          a.signedScenarios.add(a.stepIndex);
          record(a, { choiceId: step.signId, correct: true });
        }
        return snapshot(a);
      }
      if (step?.kind !== 'SIGN_IT') throw new Error('NOT_A_SIGN_IT');
      if (a.signIts.get(a.stepIndex)?.cardPick) throw new Error('CARD_PICK_CHOSEN');
      record(a, { choiceId: step.signId, correct: true });
      return snapshot(a);
    },
    useCardPick() {
      return signIt({ cardPick: true });
    },
    mascotLine,
    isQuizAvailable: (moduleSlug) => quizPool(moduleSlug).pool.length > 0,
    startQuiz(moduleSlug) {
      const { path, pool } = quizPool(moduleSlug);
      if (!path || pool.length === 0) return undefined;
      const all = everySign();
      const questions = buildQuizQuestions(pool, path.module.signs, random, all, lessonContent().situations);
      quiz = { moduleSlug, questions, signs: new Map(all.map((s) => [s.id, s])), index: 0, answers: [] };
      return quizSnapshot(quiz);
    },
    answerQuiz(choiceId, byCamera = false) {
      const q = currentQuiz();
      if (q.index >= q.questions.length) throw new Error('NOT_A_QUESTION');
      const question = q.questions[q.index];
      if (q.answers[q.index] == null && 'signId' in question) {
        progress.signAnswered(question.signId, byCamera ? 'CAMERA' : 'CARD', checkAnswer(question, choiceId));
      }
      q.answers[q.index] ??= choiceId;
      return quizSnapshot(q);
    },
    continueQuiz() {
      const q = currentQuiz();
      if (q.index < q.questions.length && q.answers[q.index] == null) throw new Error('ANSWER_REQUIRED');
      if (q.index < q.questions.length) {
        q.index += 1;
        if (q.index === q.questions.length) progress.activityDone('QUIZ', scoreQuiz(q.questions, q.answers).correct);
      }
      return quizSnapshot(q);
    },
    tickLesson() {
      const a = current();
      readClock(a);
      return snapshot(a);
    },
    setLessonTimerPaused(paused) {
      const a = current();
      readClock(a);
      a.paused = paused;
      return snapshot(a);
    },
    spellLetter(letterId) {
      const a = current();
      const step = a.steps[a.stepIndex];
      if (step?.kind !== 'SPELL_WORD') throw new Error('NOT_A_SPELL_WORD');
      return spellNext(a, step, letterId);
    },
    matchPair(leftId, rightId) {
      const a = current();
      const step = a.steps[a.stepIndex];
      if (step?.kind !== 'MATCH_PAIRS') throw new Error('NOT_A_MATCH');
      const was = a.matches.get(a.stepIndex) ?? NO_MATCH_YET;
      if (a.answers.has(a.stepIndex) || was.matchedIds.includes(leftId)) return snapshot(a);
      const correct = leftId === rightId && step.leftIds.includes(leftId);
      const now = {
        matchedIds: correct ? [...was.matchedIds, leftId] : was.matchedIds,
        mistakes: was.mistakes + (correct ? 0 : 1),
        lastTry: { leftId, rightId, correct },
      };
      a.matches.set(a.stepIndex, now);
      if (now.matchedIds.length === step.leftIds.length) record(a, { choiceId: rightId, correct: now.mistakes === 0 });
      return snapshot(a);
    },
    backLesson() {
      const a = current();
      if (a.stepIndex > 0 && a.stepIndex < a.steps.length) a.stepIndex -= 1;
      return snapshot(a);
    },
    continueLesson() {
      const a = current();
      const step = a.steps[a.stepIndex];
      if (step && step.kind !== 'INTRO' && !a.answers.has(a.stepIndex)) throw new Error('ANSWER_REQUIRED');
      if (a.stepIndex === a.steps.length) return snapshot(a);
      // Out of hearts, Master ends here: nothing is lost, and the practice still counts for the day.
      a.stepIndex = a.hearts === 0 ? a.steps.length : a.stepIndex + 1;
      a.stepMs = 0;
      a.lastReadMs = now();
      a.paused = false; // the screen pauses the new step's clock again while it waits for the camera
      if (a.stepIndex < a.steps.length) return snapshot(a);
      if (a.hearts === 0) progress.activityDone('LESSON');
      else if (a.stage === 1) progress.lessonDone(a.moduleSlug, a.lessonNumber);
      else progress.stageDone(a.moduleSlug, a.lessonNumber, a.stage);
      return snapshot(a);
    },
  };
}
