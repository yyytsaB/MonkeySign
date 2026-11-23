import { expect, test, type Page } from '@playwright/test';
import { finishLesson, start } from './support/lessonSteps';

// The home dashboard as a new learner meets it, and what a browser that cannot save shows. Fake clock, no real days.
const home = (page: Page) => page.getByRole('region', { name: 'Your progress' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page, title: string) => page.getByRole('listitem').filter({ has: button(page, `Open ${title}`) });
const TITLES = ['FSL Alphabet: A–M', 'FSL Alphabet: N–Z', 'Everyday Greetings', 'Common Phrases'];
const SAVED = 'Progress is saved in this browser on this device only. Nothing about you is collected.';
const CANNOT_SAVE = "This browser can't save progress: it lasts until you close this page.";
const day = (page: Page) => page.clock.setFixedTime(new Date('2026-11-23T09:00:00'));

test.describe('home dashboard', () => {
  test('a fresh start: empty tiles, a card per module at 0 lessons, no mascot line, and just looking writes nothing', async ({ page }) => {
    await day(page);
    await page.addInitScript(() => {
      const writes: string[] = [];
      (window as unknown as { __writes: string[] }).__writes = writes;
      const setItem = Storage.prototype.setItem;
      const removeItem = Storage.prototype.removeItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        writes.push(`set ${key}`);
        return setItem.call(this, key, value);
      };
      Storage.prototype.removeItem = function (key: string) {
        writes.push(`remove ${key}`);
        return removeItem.call(this, key);
      };
    });
    await page.goto('/');
    await expect(home(page)).toContainText('Streak: 0 days · Best: 0');
    await expect(home(page)).toContainText('Signs mastered: 0 of 36 · Due for review today: 0');
    await expect(home(page)).toContainText('Barya: 0 (play coins, no real money) · Earned today: 0 of 50');
    await expect(home(page)).toContainText(SAVED);
    await expect(home(page)).not.toContainText('Mascot:');
    await expect(button(page, 'Start Daily Review')).toBeDisabled();
    for (const title of TITLES) {
      await expect(card(page, title)).toContainText(/Lessons done: 0 of [1-9]\d*/);
      await expect(card(page, title)).not.toContainText('Cleared');
      await expect(card(page, title).getByRole('progressbar', { name: `${title} lessons done` })).toHaveAttribute('value', '0');
    }
    await expect(card(page, 'FSL Alphabet: A–M')).toContainText('Lessons done: 0 of 3');
    await expect(card(page, 'Everyday Greetings')).toContainText('Lessons done: 0 of 1');
    // Settle: open a module and come back, let the fake clock run a while.
    await button(page, 'Open Everyday Greetings').click();
    await page.keyboard.press('Escape');
    await page.clock.runFor(10_000);
    await expect(home(page)).toContainText('Streak: 0 days · Best: 0');
    expect(await page.evaluate(() => (window as unknown as { __writes: string[] }).__writes)).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('handson.progress'))).toBeNull();
  });

  test('after Lesson 1 of A–M: 1 of 3 lessons done, Barya 15 (10 + 5 new day), a streak of 1 and the review open', async ({ page }) => {
    await day(page);
    await page.goto('/?module=alphabet-a-m');
    await finishLesson(page, 1);
    await page.goto('/');
    await expect(card(page, 'FSL Alphabet: A–M')).toContainText('Lessons done: 1 of 3');
    await expect(card(page, 'FSL Alphabet: A–M').getByRole('progressbar')).toHaveAttribute('value', '1');
    await expect(card(page, 'FSL Alphabet: N–Z')).toContainText(/Lessons done: 0 of/);
    await expect(home(page)).toContainText('Streak: 1 day · Best: 1');
    await expect(home(page)).toContainText('Barya: 15 (play coins, no real money) · Earned today: 15 of 50');
    await expect(button(page, 'Start Daily Review')).toBeEnabled();
    await expect(home(page)).not.toContainText('Nothing to review yet');
  });
});

// A browser that cannot save (some private windows): progress lasts for the page only, and nothing crashes.
const blockers = {
  'only the progress record cannot be written': () => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'handson.progress') throw new DOMException('quota', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  },
  'every key cannot be written': () => {
    Storage.prototype.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError');
    };
  },
} as const;

for (const [name, block] of Object.entries(blockers)) {
  test(`blocked storage (${name}): a banner says so, the lesson still finishes in memory, the theme still switches`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await day(page);
    await page.addInitScript(block);
    await page.goto('/?module=everyday-greetings');
    await button(page, 'High contrast').click();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('high-contrast');
    await finishLesson(page, 1);
    await expect(page.getByRole('listitem').filter({ has: start(page, 1) })).toContainText('Done'); // kept in memory
    await page.keyboard.press('Escape'); // back to home inside the page: a reload would lose the in-memory progress
    await expect(home(page)).toContainText('Streak: 1 day · Best: 1');
    await expect(home(page)).toContainText(CANNOT_SAVE);
    await expect(home(page)).not.toContainText(SAVED);
    expect(await page.evaluate(() => localStorage.getItem('handson.progress'))).toBeNull();
    expect(errors).toEqual([]);
  });
}
