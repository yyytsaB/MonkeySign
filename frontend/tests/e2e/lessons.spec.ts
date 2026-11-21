import { expect, test, type Page } from '@playwright/test';

const start = (page: Page, n: number) => page.getByRole('button', { name: `Start Lesson ${n}`, exact: true });
const cont = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
const LESSON_DONE = 'Lesson 1 complete — prototype references, pending FSL educator review';

test.describe('lesson path (session-only unlocks)', () => {
  test('FSL Alphabet A–M is three short lessons with only Lesson 1 open', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await expect(page.getByRole('heading', { level: 3, name: 'Lessons' })).toBeVisible();
    await expect(page.getByText('Lesson 1 · 5 signs', { exact: true })).toBeVisible();
    await expect(page.getByText('Lesson 2 · 4 signs', { exact: true })).toBeVisible();
    await expect(page.getByText('Lesson 3 · 4 signs', { exact: true })).toBeVisible();
    await expect(start(page, 1)).toBeEnabled();
    await expect(start(page, 2)).toBeDisabled();
    await expect(start(page, 3)).toBeDisabled();
    await expect(page.getByText('Locked — finish Lesson 1 first', { exact: true })).toBeVisible();
  });

  test('Lesson 1 introduces its five letters in order, then opens Lesson 2 for this session', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeFocused();
    for (const [i, letter] of ['A', 'B', 'C', 'D', 'E'].entries()) {
      await expect(page.getByText(`Step ${i + 1} of 5`, { exact: true })).toBeVisible();
      await expect(page.getByRole('article', { name: letter })).toBeVisible();
      await cont(page).click();
    }
    await expect(page.getByRole('status')).toHaveText(LESSON_DONE);
    await expect(cont(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Back to lessons', exact: true }).click();
    await expect(start(page, 1)).toBeFocused();
    await expect(page.getByText('Done', { exact: true })).toBeVisible();
    await expect(start(page, 2)).toBeEnabled();
    await expect(start(page, 3)).toBeDisabled();

    await page.reload(); // unlocks are not saved until M4
    await expect(start(page, 2)).toBeDisabled();
  });

  test('Escape leaves a lesson and returns focus to its Start button', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await cont(page).click();
    await page.keyboard.press('Escape');
    await expect(start(page, 1)).toBeFocused();
    await expect(start(page, 2)).toBeDisabled(); // an unfinished lesson unlocks nothing
  });

  test('Everyday Greetings is one lesson of three signs', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await expect(page.getByText('Lesson 1 · 3 signs', { exact: true })).toBeVisible();
    await expect(start(page, 2)).toHaveCount(0);
  });
});
