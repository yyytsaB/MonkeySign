import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { askedSign, choicesOf, finishLesson, prompt, status, tileFor } from './support/lessonSteps';

// Keyboard-only Speedrun and Boss Fight (Tab, Enter, Escape; never the mouse), in both themes, on a fake clock.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function setTheme(page: Page, theme: 'standard' | 'high-contrast') {
  if (theme === 'standard') return;
  await tabTo(page, button(page, 'High contrast'));
  await page.keyboard.press('Enter');
  await expect(button(page, 'High contrast')).toHaveAttribute('aria-pressed', 'true');
}

for (const theme of ['standard', 'high-contrast'] as const) {
  test.describe(`keyboard-only games (${theme})`, () => {
    test('Speedrun: open, start, spell a word with the tiles, time-up result, Escape home', async ({ page }) => {
      await answerCameraOfferMyself(page); // the camera offer before the clock is answered by keyboard here
      await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
      await page.goto('/');
      await setTheme(page, theme);
      await tabTo(page, button(page, 'Open Fingerspell Speedrun'));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 2, name: 'Fingerspell Speedrun' })).toBeFocused();
      await tabTo(page, button(page, 'Start Speedrun'));
      await page.keyboard.press('Enter');
      // The camera is asked about first (the clock waits): the tiles, by keyboard.
      await expect(button(page, 'Use the camera')).toBeFocused();
      await tabTo(page, button(page, 'Continue without the camera'));
      await page.keyboard.press('Enter');
      await expect(page.locator('#speedrun-word')).toBeFocused();
      const word = /“(.+)”/.exec((await page.locator('#speedrun-word').textContent()) ?? '')![1];
      for (const letter of word) {
        await tabTo(page, tileFor(page, letter));
        await page.keyboard.press('Enter');
        await expect(status(page)).toHaveText('Correct');
      }
      await expect(page.getByText(`Letters signed: ${word.length}`, { exact: false })).toBeVisible();
      await page.clock.runFor(61_000);
      await expect(page.getByRole('heading', { level: 3, name: 'Speedrun result' })).toBeFocused();
      await expect(status(page)).toHaveText(new RegExp(`^${word.length} letters signed, 1 word — .+$`));
      await expect(status(page)).not.toContainText('draft word list');
      await page.keyboard.press('Escape');
      await expect(button(page, 'Open Fingerspell Speedrun')).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    });

    test('Boss Fight: start, answer prompts by keyboard (no camera), Escape back to Start Boss Fight', async ({ page }) => {
      await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
      await page.goto('/?module=everyday-greetings');
      await setTheme(page, theme);
      await finishLesson(page, 1); // unlocking is not the keyboard part under test
      await tabTo(page, button(page, 'Start Boss Fight'));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 2, name: 'Boss Fight — Everyday Greetings' })).toBeFocused();
      await tabTo(page, button(page, 'Start Boss Fight'));
      await page.keyboard.press('Enter');
      for (let hit = 1; hit <= 3; hit++) {
        await expect(prompt(page)).toBeFocused();
        if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) {
          await tabTo(page, button(page, 'No camera? Pick instead'));
          await page.keyboard.press('Enter');
        }
        const sign = await askedSign(page);
        await tabTo(page, choicesOf(page).filter({ hasText: sign.englishMeaning }));
        await page.keyboard.press('Enter');
        await expect(status(page)).toHaveText('Hit! The boss loses 10 HP');
        await expect(page.getByText(`Boss HP: ${100 - hit * 10} of 100 · Lives: 3 of 3`, { exact: true })).toBeVisible();
      }
      await page.keyboard.press('Escape');
      await expect(button(page, 'Start Boss Fight')).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    });
  });
}
