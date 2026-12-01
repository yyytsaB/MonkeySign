import { expect, test, type Page } from './support/fixtures';
import { answer, askedSign, choicesOf, cont, finishLesson, prompt, status } from './support/lessonSteps';

const startQuiz = (page: Page) => page.getByRole('button', { name: 'Start Module quiz', exact: true });
const RESULT = (correct: number, total: number) => `${correct} of ${total} correct — prototype quiz, not a verified FSL result`;

test.describe('module quiz (card pick)', () => {
  test('stays locked until a lesson of the module is done', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await expect(page.getByRole('heading', { level: 4, name: 'Module quiz' })).toBeVisible(); // a stop on the module's path
    await expect(startQuiz(page)).toBeDisabled();
    await expect(page.getByText('Locked — finish a lesson first', { exact: true })).toBeVisible();
    await finishLesson(page, 1);
    await expect(startQuiz(page)).toBeEnabled();
  });

  test('asks each greeting once by keyboard, scores it, and links missed signs to their cards', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await startQuiz(page).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Module quiz — Everyday Greetings' })).toBeVisible();
    await expect(page.getByText('Question 1 of 3', { exact: true })).toBeVisible();
    await expect(prompt(page)).toBeFocused();
    await expect(choicesOf(page)).not.toHaveCount(0);
    const missed = await askedSign(page);
    const correct = await answer(page, false);
    await expect(status(page)).toHaveText(`Not quite — the answer is ${correct}`);
    await expect(cont(page)).toBeFocused();
    await page.keyboard.press('Enter');
    for (const n of [2, 3]) {
      await expect(page.getByText(`Question ${n} of 3`, { exact: true })).toBeVisible();
      await expect(prompt(page)).toBeFocused();
      await answer(page, true);
      await expect(status(page)).toHaveText('Correct');
      await cont(page).click();
    }
    await expect(status(page)).toHaveText(RESULT(2, 3));
    await expect(page.getByRole('heading', { level: 3, name: 'Quiz result' })).toBeFocused();
    await page.getByRole('button', { name: `Review ${missed.englishMeaning}`, exact: true }).click();
    await expect(page.getByRole('button', { name: `Practice ${missed.englishMeaning}`, exact: true })).toBeFocused();
  });

  test('Retry draws a new quiz, and Escape returns focus to Start Module quiz', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await startQuiz(page).click();
    for (let i = 0; i < 3; i++) {
      await answer(page, true);
      await cont(page).click();
    }
    await expect(status(page)).toHaveText(RESULT(3, 3));
    await expect(page.getByText(/^Review /)).toHaveCount(0); // nothing missed
    await page.getByRole('button', { name: 'Retry quiz', exact: true }).click();
    await expect(page.getByText('Question 1 of 3', { exact: true })).toBeVisible();
    await expect(prompt(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(startQuiz(page)).toBeFocused();
  });
});
