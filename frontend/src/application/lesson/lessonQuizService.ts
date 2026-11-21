import type { FslSignItem } from '../../domain/content/catalog.types';
import { buildLessonPath, isLessonAvailable } from '../../domain/lesson/lessonPath';
import { buildLessonSteps, checkAnswer, type LessonStep } from '../../domain/lesson/lessonSteps';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { LessonQuizPort, LessonRun } from '../../ports/inbound/lessonQuizPort';

interface ActiveLesson {
  moduleSlug: string;
  lessonNumber: number;
  steps: readonly LessonStep[];
  signs: ReadonlyMap<string, FslSignItem>;
  stepIndex: number;
  /** First answers, by step index. */
  answers: Map<number, { choiceId: string; correct: boolean }>;
}

/** `random` (0 <= r < 1) orders each lesson's exercises and options; the composition root passes Math.random. */
export function createLessonQuizService(catalog: CatalogQueryPort, random: () => number): LessonQuizPort {
  // Session-only progress: completed lesson numbers per module. Persisting it is M4 (Seam 5).
  const completed = new Map<string, Set<number>>();
  let active: ActiveLesson | null = null;

  // Placeholder media shared across modules must not become a question, so steps see the whole catalog.
  const everySign = () => catalog.loadFslCatalog().modules.flatMap((m) => m.signs);
  const completedIn = (moduleSlug: string) => completed.get(moduleSlug) ?? new Set<number>();
  const pathOf = (moduleSlug: string) => {
    const module = catalog.getModuleBySlug(moduleSlug);
    return module ? { module, lessons: buildLessonPath(module.signs.map((s) => s.id)) } : undefined;
  };

  const snapshot = (a: ActiveLesson): LessonRun => {
    const step = a.steps[a.stepIndex] ?? null;
    const signOf = (id: string) => a.signs.get(id);
    return {
      moduleSlug: a.moduleSlug,
      lessonNumber: a.lessonNumber,
      stepIndex: a.stepIndex,
      stepCount: a.steps.length,
      step,
      sign: step ? (signOf(step.signId) ?? null) : null,
      options: step && step.kind !== 'INTRO' ? step.optionIds.flatMap((id) => signOf(id) ?? []) : [],
      answer: a.answers.get(a.stepIndex) ?? null,
      score: {
        correct: [...a.answers.values()].filter((x) => x.correct).length,
        total: a.steps.filter((s) => s.kind !== 'INTRO').length,
      },
      finished: step === null,
    };
  };

  const current = () => {
    if (!active) throw new Error('NO_ACTIVE_LESSON');
    return active;
  };

  return {
    listLessons(moduleSlug) {
      const done = completedIn(moduleSlug);
      return (pathOf(moduleSlug)?.lessons ?? []).map((l) => ({
        number: l.number,
        signCount: l.signIds.length,
        available: isLessonAvailable(l.number, done),
        completed: done.has(l.number),
      }));
    },
    startLesson(moduleSlug, lessonNumber) {
      const path = pathOf(moduleSlug);
      const lesson = path?.lessons.find((l) => l.number === lessonNumber);
      if (!path || !lesson || !isLessonAvailable(lessonNumber, completedIn(moduleSlug))) return undefined;
      const lessonSigns = path.module.signs.filter((s) => lesson.signIds.includes(s.id));
      active = {
        moduleSlug,
        lessonNumber,
        steps: buildLessonSteps(lessonSigns, path.module.signs, random, everySign()),
        signs: new Map(path.module.signs.map((s) => [s.id, s])),
        stepIndex: 0,
        answers: new Map(),
      };
      return snapshot(active);
    },
    answerStep(choiceId) {
      const a = current();
      const step = a.steps[a.stepIndex];
      if (!step || step.kind === 'INTRO') throw new Error('NOT_AN_EXERCISE');
      if (!a.answers.has(a.stepIndex)) a.answers.set(a.stepIndex, { choiceId, correct: checkAnswer(step, choiceId) });
      return snapshot(a);
    },
    continueLesson() {
      const a = current();
      const step = a.steps[a.stepIndex];
      if (step && step.kind !== 'INTRO' && !a.answers.has(a.stepIndex)) throw new Error('ANSWER_REQUIRED');
      if (a.stepIndex < a.steps.length) a.stepIndex += 1;
      if (a.stepIndex === a.steps.length) {
        completed.set(a.moduleSlug, completedIn(a.moduleSlug).add(a.lessonNumber));
      }
      return snapshot(a);
    },
  };
}
