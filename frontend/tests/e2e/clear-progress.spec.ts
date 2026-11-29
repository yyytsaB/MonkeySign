import { expect, test, type Page } from './support/fixtures';
import { finishLesson, start } from './support/lessonSteps';

// Clear Device Progress (shared school computers): removes handson.progress only; theme and Classroom Mode stay.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const keys = (page: Page) => page.evaluate(() => Object.keys(window.localStorage).sort());
/** Clear Device Progress lives in Settings (the home page stays uncluttered). */
const toSettings = (page: Page) => button(page, 'Settings').click();

async function withProgress(page: Page) {
  await page.goto('/?module=alphabet-a-m');
  await button(page, 'Classroom Mode').click();
  await button(page, 'High contrast').click();
  await finishLesson(page, 1);
  await page.goto('/');
  expect(await keys(page)).toEqual(['handson.progress', 'handson.theme', 'handson.tone', 'handson.welcome']);
}

test.describe('Clear Device Progress', () => {
  test('asks first; Cancel keeps everything and returns focus', async ({ page }) => {
    await withProgress(page);
    await toSettings(page);
    await button(page, 'Clear Device Progress').click();
    await expect(page.getByText("This deletes this device's MonkeySign progress, including your nickname. Theme and Classroom Mode stay.")).toBeVisible();
    await expect(button(page, 'Cancel')).toBeFocused();
    await button(page, 'Cancel').click();
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
    expect(await keys(page)).toContain('handson.progress');
  });

  test('Escape cancels the question like Cancel: nothing is cleared and focus returns to Clear Device Progress', async ({ page }) => {
    await withProgress(page);
    const before = await page.evaluate(() => localStorage.getItem('handson.progress'));
    await toSettings(page);
    await button(page, 'Clear Device Progress').click();
    await expect(button(page, 'Cancel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByText("This deletes this device's MonkeySign progress, including your nickname. Theme and Classroom Mode stay.")).toHaveCount(0);
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
    await expect(page.getByText('Progress cleared on this device')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('handson.progress'))).toBe(before);
  });

  test('Escape on the home page with no question open does nothing', async ({ page }) => {
    await withProgress(page);
    const before = await page.evaluate(() => localStorage.getItem('handson.progress'));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { level: 2, name: 'Your progress' })).toBeVisible();
    await expect(page.getByText("This deletes this device's MonkeySign progress.", { exact: false })).toHaveCount(0);
    await expect(page.getByText('Progress cleared on this device')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('handson.progress'))).toBe(before);
  });

  test('confirming deletes the progress record only: lessons lock again, settings stay', async ({ page }) => {
    await withProgress(page);
    await toSettings(page);
    await button(page, 'Clear Device Progress').click();
    await page.keyboard.press('Shift+Tab'); // back to "Yes, clear it" by keyboard
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Progress cleared on this device' })).toBeVisible();
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
    expect(await keys(page)).toEqual(['handson.theme', 'handson.tone', 'handson.welcome']); // settings and the welcome answers stay
    await button(page, 'Home').click();
    await expect(page.getByRole('region', { name: 'Your progress' })).toContainText('Streak: 0 days · Best: 0');
    await button(page, 'Open FSL Alphabet: A–M').click();
    await expect(start(page, 2)).toBeDisabled();
    await expect(button(page, 'Classroom Mode')).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, 'High contrast')).toHaveAttribute('aria-pressed', 'true');
  });

  test('the store is empty and closed afterwards: no Barya, no items, every shelf shut, no Brownout Pass on home', async ({ page }) => {
    const record = {
      v: 1,
      lessons: {},
      cleared: ['alphabet-a-m', 'everyday-greetings'],
      signs: {},
      streak: { current: 0, best: 0, last: null },
      speedrunBest: { timed: 0, relaxed: 0 },
      barya: 100,
      items: { BROWNOUT_PASS: 1, KAPE: 1, PANDESAL: 1, PAMATO: 1 },
    };
    await page.addInitScript((r) => localStorage.setItem('handson.progress', JSON.stringify(r)), record);
    await page.goto('/');
    const home = page.getByRole('region', { name: 'Your progress' });
    await expect(home).toContainText('Barya: 100 (play coins, no real money) · Brownout Passes: 1');
    await toSettings(page);
    await button(page, 'Clear Device Progress').click();
    await button(page, 'Yes, clear it').click();
    await expect(page.getByRole('status').filter({ hasText: 'Progress cleared on this device' })).toBeVisible();
    await button(page, 'Home').click();
    await expect(home).toContainText('Barya: 0 (play coins, no real money) · Earned today: 0 of 50');
    await expect(home).not.toContainText('Brownout Passes');
    await button(page, 'Open Sari-Sari Store').click();
    await expect(page.getByText('Barya: 0', { exact: true })).toBeVisible();
    await expect(page.getByText('Modules cleared: 0 of 4.')).toBeVisible();
    await expect(page.getByText('Opens when you clear 1 module', { exact: true })).toBeVisible();
    await expect(page.getByText('Opens when you clear 2 modules', { exact: true })).toBeVisible();
    await expect(page.getByText('Opens when you clear every module', { exact: true })).toBeVisible();
    const buys = page.getByRole('button', { name: /^Buy / });
    await expect(buys).toHaveCount(4);
    for (const buy of await buys.all()) await expect(buy).toBeDisabled();
    for (const name of ['Brownout Pass', 'Kape', 'Pandesal', 'Pamato']) {
      await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('You have 0.');
    }
    expect(await keys(page)).not.toContain('handson.progress');
  });
});
