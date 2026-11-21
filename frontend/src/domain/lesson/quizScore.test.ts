import { describe, expect, it } from 'vitest';
import type { LessonStep } from './lessonSteps';
import { scoreQuiz } from './quizScore';

const q = (signId: string): LessonStep => ({ kind: 'PICK_MEANING', signId, optionIds: [signId, 'x', 'y', 'z'] });

describe('scoreQuiz', () => {
  it('counts correct answers and lists missed signs in question order', () => {
    const questions = [q('a'), q('b'), q('c'), q('d')];
    expect(scoreQuiz(questions, ['a', 'x', 'c', null])).toEqual({ correct: 2, total: 4, missedSignIds: ['b', 'd'] });
  });

  it('scores an empty quiz as zero of zero', () => {
    expect(scoreQuiz([], [])).toEqual({ correct: 0, total: 0, missedSignIds: [] });
  });
});
