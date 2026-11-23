import { expect, test, type Page } from '@playwright/test';
import { finishLesson, start } from './support/lessonSteps';

// Clear Device Progress (shared school computers): removes handson.progress only; theme and Classroom Mode stay.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const keys = (page: Page) => page.evaluate(() => Object.keys(window.localStorage).sort());

async function withProgress(page: Page) {
  await page.goto('/?module=alphabet-a-m');
  await button(page, 'Classroom Mode').click();
  await button(page, 'High contrast').click();
  await finishLesson(page, 1);
  await page.goto('/');
  expect(await keys(page)).toEqual(['handson.progress', 'handson.theme', 'handson.tone']);
}

test.describe('Clear Device Progress', () => {
  test('asks first; Cancel keeps everything and returns focus', async ({ page }) => {
    await withProgress(page);
    await button(page, 'Clear Device Progress').click();
    await expect(page.getByText("This deletes this device's HandsOn progress. Theme and Classroom Mode stay.")).toBeVisible();
    await expect(button(page, 'Cancel')).toBeFocused();
    await button(page, 'Cancel').click();
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
    expect(await keys(page)).toContain('handson.progress');
  });

  test('confirming deletes the progress record only: lessons lock again, settings stay', async ({ page }) => {
    await withProgress(page);
    await button(page, 'Clear Device Progress').click();
    await page.keyboard.press('Shift+Tab'); // back to "Yes, clear it" by keyboard
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Progress cleared on this device' })).toBeVisible();
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
    expect(await keys(page)).toEqual(['handson.theme', 'handson.tone']);
    await expect(page.getByRole('region', { name: 'Your progress' })).toContainText('Streak: 0 days · Best: 0');
    await button(page, 'Open FSL Alphabet: A–M').click();
    await expect(start(page, 2)).toBeDisabled();
    await expect(button(page, 'Classroom Mode')).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, 'High contrast')).toHaveAttribute('aria-pressed', 'true');
  });
});
