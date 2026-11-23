import type { FslSignItem } from '../../domain/content/catalog.types';
import { validateLessonContent } from '../../domain/lesson/lessonContent';
import { buildQuizQuestions, checkAnswer, isCameraScorable, type LessonStep } from '../../domain/lesson/lessonSteps';
import { scoreQuiz } from '../../domain/lesson/quizScore';
import { DAILY_REVIEW_SIZE } from '../../domain/progress/review';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { DailyReviewPort, ReviewRun } from '../../ports/inbound/dailyReviewPort';
import type { LessonContentRepositoryPort } from '../../ports/outbound/lessonContentRepositoryPort';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';

interface ActiveReview {
  questions: LessonStep[];
  signs: ReadonlyMap<string, FslSignItem>;
  index: number;
  answers: (string | null)[];
  cameraSign: FslSignItem | null;
}

/**
 * The Daily Review: today's queue from the saved progress, asked with the module quiz's question kinds (options
 * from each sign's own module), in queue order. Every first answer moves that sign's mastery and review day.
 */
export function createDailyReviewService(
  catalog: CatalogQueryPort,
  random: () => number,
  content: LessonContentRepositoryPort,
  progress: ProgressRecorderPort,
): DailyReviewPort {
  let active: ActiveReview | null = null;

  const questions = (r: () => number): LessonStep[] => {
    const queue = progress.reviewQueue();
    const order = new Map(queue.map((id, i) => [id, i]));
    const modules = catalog.loadFslCatalog().modules;
    const all = modules.flatMap((m) => m.signs);
    const { situations } = validateLessonContent(content.readRawLessonContent());
    const byId = new Map(all.map((s) => [s.id, s]));
    let scorable = 0;
    return modules
      .flatMap((m) => {
        const pool = m.signs.filter((s) => order.has(s.id));
        return pool.length === 0 ? [] : buildQuizQuestions(pool, m.signs, r, all, situations, DAILY_REVIEW_SIZE);
      })
      .filter((q): q is Extract<LessonStep, { signId: string; optionIds: readonly string[] }> => 'signId' in q && 'optionIds' in q)
      .sort((a, b) => order.get(a.signId)! - order.get(b.signId)!)
      .map((q): LessonStep => {
        // Every other camera-scorable sign is signed from memory; its card-pick options stay as the no-camera way.
        // Scenarios keep their own camera answer.
        if (q.kind === 'SITUATION' || !isCameraScorable(byId.get(q.signId))) return q;
        scorable += 1;
        return scorable % 2 === 1 ? { kind: 'SIGN_IT', signId: q.signId, optionIds: q.optionIds } : q;
      });
  };

  const snapshot = (a: ActiveReview): ReviewRun => {
    const question = a.questions[a.index] ?? null;
    const finished = question === null;
    const choiceId = a.answers[a.index] ?? null;
    const sign = question && 'signId' in question ? (a.signs.get(question.signId) ?? null) : null;
    const score = finished ? scoreQuiz(a.questions, a.answers) : null;
    return {
      index: a.index,
      count: a.questions.length,
      question,
      sign,
      options: (question && 'optionIds' in question ? question.optionIds : []).flatMap((id) => a.signs.get(id) ?? []),
      situation: question?.kind === 'SITUATION' ? question.prompt : null,
      answer: question && choiceId !== null ? { choiceId, correct: checkAnswer(question, choiceId) } : null,
      cameraAnswer: question?.kind === 'SITUATION' && choiceId === null && isCameraScorable(sign ?? undefined),
      finished,
      cameraSign: a.cameraSign,
      result: score && {
        correct: score.correct,
        total: score.total,
        missed: score.missedSignIds.flatMap((id) => a.signs.get(id) ?? []),
      },
    };
  };
  const current = () => {
    if (!active) throw new Error('NO_ACTIVE_REVIEW');
    return active;
  };

  return {
    isDailyReviewAvailable: () => questions(() => 0).length > 0,
    startDailyReview() {
      const asked = questions(random);
      if (asked.length === 0) return undefined;
      const signs = new Map(catalog.loadFslCatalog().modules.flatMap((m) => m.signs.map((s) => [s.id, s] as const)));
      const cameraSign = asked.map((q) => ('signId' in q ? signs.get(q.signId) : undefined)).find(isCameraScorable) ?? null;
      active = { questions: asked, signs, index: 0, answers: [], cameraSign };
      return snapshot(active);
    },
    answerDailyReview(choiceId, byCamera = false) {
      const a = current();
      const question = a.questions[a.index];
      if (!question) throw new Error('NOT_A_QUESTION');
      if (a.answers[a.index] == null && 'signId' in question) {
        progress.signAnswered(question.signId, byCamera ? 'CAMERA' : 'CARD', checkAnswer(question, choiceId));
      }
      a.answers[a.index] ??= choiceId;
      return snapshot(a);
    },
    continueDailyReview() {
      const a = current();
      if (a.index < a.questions.length && a.answers[a.index] == null) throw new Error('ANSWER_REQUIRED');
      if (a.index < a.questions.length) {
        a.index += 1;
        if (a.index === a.questions.length) progress.activityDone('REVIEW');
      }
      return snapshot(a);
    },
  };
}
