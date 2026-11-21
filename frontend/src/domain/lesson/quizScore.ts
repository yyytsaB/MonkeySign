import { checkAnswer, type LessonStep } from './lessonSteps';

export interface QuizScore {
  correct: number;
  total: number;
  /** The signs answered wrong (or not at all), in question order. */
  missedSignIds: readonly string[];
}

/** Scores a quiz from each question's answer (a sign id; null when unanswered). */
export function scoreQuiz(questions: readonly LessonStep[], answers: readonly (string | null)[]): QuizScore {
  const missed = questions.filter((q, i) => !checkAnswer(q, answers[i] ?? '')).flatMap((q) => ('signId' in q ? [q.signId] : []));
  return { correct: questions.length - missed.length, total: questions.length, missedSignIds: missed };
}
