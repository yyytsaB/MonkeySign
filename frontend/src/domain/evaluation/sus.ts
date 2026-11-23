/**
 * System Usability Scale (Brooke, 1996): ten statements answered 1 (strongly disagree) to 5 (strongly agree).
 * Odd statements are positive, even ones negative. Pure rules, no clock, storage or DOM.
 */
export const SUS_ITEM_COUNT = 10;

function checked(answers: readonly number[]): readonly number[] {
  const valid = answers.length === SUS_ITEM_COUNT && answers.every((a) => Number.isInteger(a) && a >= 1 && a <= 5);
  if (!valid) throw new Error('INVALID_SUS_ANSWERS');
  return answers;
}

/** Points per statement, 0 to 4: an odd statement gives answer − 1, an even one 5 − answer. */
export const susItemScores = (answers: readonly number[]): number[] =>
  checked(answers).map((answer, index) => (index % 2 === 0 ? answer - 1 : 5 - answer));

/** The 0 to 100 score: ((sum of odd − 5) + (25 − sum of even)) × 2.5, which is the sum of the points × 2.5. */
export const susScore = (answers: readonly number[]): number => susItemScores(answers).reduce((sum, points) => sum + points, 0) * 2.5;
