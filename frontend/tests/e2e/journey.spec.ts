import { expect, test, type Page } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { askedSign, choicesOf, cont, kindOf, leftOf, leftSign, LESSON_DONE, prompt, rightOf, start, status, type Kind } from './support/lessonSteps';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const startQuiz = (page: Page) => button(page, 'Start Module quiz');
const RESULT = (correct: number, total: number) => `${correct} of ${total} correct — prototype quiz, not a verified FSL result`;

/** Answers the current choice right by keyboard only: Tab to the right option, then Enter. */
async function chooseRight(page: Page) {
  const sign = await askedSign(page);
  await tabTo(page, choicesOf(page).filter({ hasText: sign.englishMeaning }));
  await page.keyboard.press('Enter');
}

/** Matches every pair by keyboard only. */
async function matchAllByKeyboard(page: Page) {
  const count = await leftOf(page).count();
  for (let i = 0; i < count; i++) {
    const sign = await leftSign(page, i);
    await tabTo(page, leftOf(page).nth(i));
    await page.keyboard.press('Enter');
    await tabTo(page, rightOf(page).getByText(sign.englishMeaning, { exact: true }));
    await page.keyboard.press('Enter');
  }
}

for (const theme of ['standard', 'high-contrast'] as const) {
  test.describe(`keyboard-only lesson and quiz journey (${theme})`, () => {
    test('path -> lesson -> recognition -> match -> scenario -> summary -> quiz -> result, focus following each step', async ({ page }) => {
      await page.goto('/');
      if (theme === 'high-contrast') {
        await tabTo(page, button(page, 'High contrast'));
        await page.keyboard.press('Enter');
        await expect(button(page, 'High contrast')).toHaveAttribute('aria-pressed', 'true');
      }

      // Path: open the module, then its first lesson.
      await tabTo(page, button(page, 'Open Everyday Greetings'));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 3, name: 'Lessons' })).toBeVisible();
      await tabTo(page, start(page, 1));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — Everyday Greetings' })).toBeFocused();

      // Introductions: each shows its reference video with captions.
      for (let i = 0; i < 3; i++) {
        await expect(page.locator('video track[kind="captions"]')).toHaveCount(1);
        await tabTo(page, cont(page));
        await page.keyboard.press('Enter');
      }

      // Exercises: the prompt takes focus, the answer gives written feedback, then Continue takes focus.
      const kinds: Kind[] = [];
      for (let i = 0; i < 7; i++) {
        await expect(prompt(page)).toBeFocused();
        const kind = await kindOf(page);
        kinds.push(kind);
        if (kind === 'MATCH') {
          await matchAllByKeyboard(page);
          await expect(status(page)).toHaveText('Correct — all pairs matched');
        } else {
          await chooseRight(page);
          await expect(status(page)).toHaveText('Correct');
        }
        await expect(cont(page)).toBeFocused();
        await page.keyboard.press('Enter');
      }
      expect([...kinds].sort()).toEqual(['MATCH', 'MEANING', 'MEANING', 'MEANING', 'SITUATION', 'SITUATION', 'SITUATION']);

      // Summary, then back to the path with focus on the lesson's Start button.
      await expect(status(page)).toHaveText(LESSON_DONE(1, 7, 7));
      await expect(button(page, 'Back to lessons')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(start(page, 1)).toBeFocused();

      // Quiz: every question by keyboard, then the result heading takes focus.
      await tabTo(page, startQuiz(page));
      await page.keyboard.press('Enter');
      for (const n of [1, 2, 3]) {
        await expect(page.getByText(`Question ${n} of 3`, { exact: true })).toBeVisible();
        await expect(prompt(page)).toBeFocused();
        await chooseRight(page);
        await expect(status(page)).toHaveText('Correct');
        await expect(cont(page)).toBeFocused();
        await page.keyboard.press('Enter');
      }
      await expect(status(page)).toHaveText(RESULT(3, 3));
      await expect(page.getByRole('heading', { level: 3, name: 'Quiz result' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(startQuiz(page)).toBeFocused();

      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    });
  });
}
