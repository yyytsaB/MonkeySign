import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import promptsJson from '../../content/prompts.json';
import type { ReviewRun } from '../../ports/inbound/dailyReviewPort';
import { createCatalogService } from '../catalog/catalogService';
import { createDailyReviewService } from './dailyReviewService';
import { createSessionProgress } from './progressService';

const catalog = createCatalogService({ readRawCatalog: () => catalogJson });
const letters = catalog.loadFslCatalog().modules.flatMap((m) => m.signs).filter((s) => s.category === 'ALPHABET');
const setup = () => {
  const clock = { today: '2026-11-23' };
  const progress = createSessionProgress(catalog, () => clock.today);
  const review = createDailyReviewService(catalog, () => 0.42, { readRawLessonContent: () => promptsJson }, progress);
  return { progress, review, clock };
};
const askedId = (run: ReviewRun) => run.sign!.id;

describe('DailyReviewPort', () => {
  it('is unavailable until a sign has been answered once', () => {
    const { review } = setup();
    expect(review.isDailyReviewAvailable()).toBe(false);
    expect(review.startDailyReview()).toBeUndefined();
  });

  it('asks up to 10 signs, the due ones first (oldest due first), one card pick each', () => {
    const { progress, review, clock } = setup();
    // 14 letters answered wrong on different days: each is due the same day it was seen.
    letters.slice(0, 14).forEach((s, i) => {
      clock.today = `2026-11-${String(i + 1).padStart(2, '0')}`;
      progress.signAnswered(s.id, 'CARD', false);
    });
    clock.today = '2026-11-23';
    expect(review.isDailyReviewAvailable()).toBe(true);
    const asked: string[] = [];
    let run = review.startDailyReview()!;
    expect(run).toMatchObject({ index: 0, count: 10, answer: null, finished: false });
    for (; !run.finished; run = review.continueDailyReview()) {
      asked.push(askedId(run));
      expect(review.answerDailyReview(askedId(run)).answer).toMatchObject({ correct: true });
    }
    expect(asked).toEqual(letters.slice(0, 10).map((s) => s.id));
    expect(run.result).toMatchObject({ correct: 10, total: 10, missed: [] });
  });

  it('moves each answered sign to its next review day and counts the review for the streak', () => {
    const { progress, review } = setup();
    progress.signAnswered('alphabet-a', 'CARD', true); // mastery 1, due tomorrow
    progress.signAnswered('alphabet-b', 'CARD', false); // mastery 0, due today
    let run = review.startDailyReview()!;
    for (; !run.finished; run = review.continueDailyReview()) {
      const wrong = run.options.find((o) => o.id !== askedId(run))!.id;
      review.answerDailyReview(askedId(run) === 'alphabet-b' ? askedId(run) : wrong);
    }
    expect(progress.state().signs['alphabet-b']).toMatchObject({ m: 1, due: '2026-11-24' });
    expect(progress.state().signs['alphabet-a']).toMatchObject({ m: 0, due: '2026-11-23' });
    expect(progress.getSummary()).toMatchObject({ activeToday: true, streak: 1 });
    expect(run.result).toMatchObject({ correct: 1, total: 2, missed: [{ id: 'alphabet-a' }] });
  });

  it('offers the camera for a scenario whose answer the camera can score, and refuses actions out of turn', () => {
    const { progress, review } = setup();
    expect(() => review.answerDailyReview('alphabet-a')).toThrow('NO_ACTIVE_REVIEW');
    progress.signAnswered('alphabet-a', 'CARD', false);
    const run = review.startDailyReview()!;
    expect(run.cameraAnswer).toBe(run.question?.kind === 'SITUATION');
    expect(() => review.continueDailyReview()).toThrow('ANSWER_REQUIRED');
  });
});
