import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';
import { answer, finishLesson, prompt, status } from './support/lessonSteps';
import { tabTo } from './support/keyboard';

// The Daily Review asks signs already met in a lesson: due ones first, then the weakest, up to 10.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const summary = (page: Page) => page.getByRole('region', { name: 'Your progress' });

test.describe('Daily Review', () => {
  test('is locked until a lesson is done', async ({ page }) => {
    await page.goto('/');
    await expect(button(page, 'Start Daily Review')).toBeDisabled();
    await expect(summary(page)).toContainText('Nothing to review yet — finish a lesson first');
  });

  test('reviews the signs of a finished lesson by keyboard, scores them, and Escape returns to its button', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-23T09:00:00'));
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await page.clock.setFixedTime(new Date('2026-12-20T09:00:00')); // weeks later: everything is due
    await page.goto('/');
    await expect(summary(page)).toContainText('Due for review today: 3');
    await answerCameraOfferMyself(page);
    await tabTo(page, button(page, 'Start Daily Review'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Daily Review' })).toBeVisible();
    await tabTo(page, button(page, 'Continue without the camera')); // asked before the first question
    await page.keyboard.press('Enter');
    for (let n = 1; n <= 3; n++) {
      await expect(prompt(page)).toBeFocused();
      await expect(page.getByText(`Question ${n} of 3`, { exact: true })).toBeVisible();
      await answer(page, n !== 2); // one wrong
      await page.keyboard.press('Enter'); // Continue has focus
    }
    await expect(page.getByRole('heading', { level: 3, name: 'Quiz result' })).toBeFocused();
    await expect(status(page)).toHaveText('2 of 3 correct — prototype review, not a verified FSL result');
    await expect(page.getByText('Signs to review:')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Start Daily Review')).toBeFocused();
    await expect(summary(page)).toContainText('Streak: 1 day');
    await expect(summary(page)).toContainText('Due for review today: 0'); // answered: the missed sign comes back sooner
  });
});
