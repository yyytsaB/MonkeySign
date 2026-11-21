import type { FslSignItem } from '../../domain/content/catalog.types';
import { buildLessonPath, buildLessonSteps, isLessonAvailable, type LessonStep } from '../../domain/lesson/lessonPath';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { LessonQuizPort, LessonRun } from '../../ports/inbound/lessonQuizPort';

interface ActiveLesson {
  moduleSlug: string;
  lessonNumber: number;
  steps: readonly LessonStep[];
  signs: ReadonlyMap<string, FslSignItem>;
  stepIndex: number;
}

export function createLessonQuizService(catalog: CatalogQueryPort): LessonQuizPort {
  // Session-only progress: completed lesson numbers per module. Persisting it is M4 (Seam 5).
  const completed = new Map<string, Set<number>>();
  let active: ActiveLesson | null = null;

  const completedIn = (moduleSlug: string) => completed.get(moduleSlug) ?? new Set<number>();
  const pathOf = (moduleSlug: string) => {
    const module = catalog.getModuleBySlug(moduleSlug);
    return module ? { module, lessons: buildLessonPath(module.signs.map((s) => s.id)) } : undefined;
  };

  const snapshot = (a: ActiveLesson): LessonRun => {
    const step = a.steps[a.stepIndex] ?? null;
    return {
      moduleSlug: a.moduleSlug,
      lessonNumber: a.lessonNumber,
      stepIndex: a.stepIndex,
      stepCount: a.steps.length,
      step,
      sign: step ? (a.signs.get(step.signId) ?? null) : null,
      finished: step === null,
    };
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
      active = {
        moduleSlug,
        lessonNumber,
        steps: buildLessonSteps(lesson.signIds),
        signs: new Map(path.module.signs.map((s) => [s.id, s])),
        stepIndex: 0,
      };
      return snapshot(active);
    },
    continueLesson() {
      if (!active) throw new Error('NO_ACTIVE_LESSON');
      if (active.stepIndex < active.steps.length) active.stepIndex += 1;
      if (active.stepIndex === active.steps.length) {
        completed.set(active.moduleSlug, completedIn(active.moduleSlug).add(active.lessonNumber));
      }
      return snapshot(active);
    },
  };
}
