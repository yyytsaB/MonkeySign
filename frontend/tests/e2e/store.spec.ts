import { expect, test, type Page } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { answer, finishLesson, prompt } from './support/lessonSteps';

// The Sari-Sari Store: play coins (Barya) only, shelves opened by clearing modules, single-use items.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const seed = (page: Page, record: object) =>
  page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
const base = { v: 1, lessons: {}, signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 } };

test.describe('Sari-Sari Store', () => {
  test('is closed until a module is cleared', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Open Sari-Sari Store').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeFocused();
    await expect(page.getByText('Barya: 0', { exact: true })).toBeVisible();
    await expect(page.getByText('Opens when you clear 1 module', { exact: true })).toBeVisible();
    await expect(button(page, 'Buy Brownout Pass for 50 Barya')).toBeDisabled();
  });

  test('buys from open shelves with Barya; the purchase is saved; Escape returns to the store button', async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m', 'everyday-greetings'], barya: 60 });
    await page.goto('/');
    await button(page, 'Open Sari-Sari Store').click();
    await expect(page.getByText('Opens when you clear every module', { exact: true })).toBeVisible();
    await expect(button(page, 'Buy Pamato for 60 Barya')).toBeDisabled();
    await button(page, 'Buy Pandesal for 40 Barya').click();
    await expect(page.getByRole('status')).toHaveText('Bought Pandesal. Barya left: 20');
    await expect(page.getByText('Barya: 20', { exact: true })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Pandesal' })).toContainText('You have 1');
    await expect(button(page, 'Buy 3-in-1 Kape for 40 Barya')).toBeDisabled(); // not enough left
    await expect(page.getByText('Barya: 20', { exact: true })).toBeFocused(); // focus is never lost to the page
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Sari-Sari Store')).toBeFocused();
    await page.reload();
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!)).toMatchObject({ barya: 20, items: { PANDESAL: 1 } });
  });
});

test('a Pandesal bought earlier gives the next Boss Fight a fourth life, and is used up', async ({ page }) => {
  await seed(page, { ...base, cleared: [], barya: 0, items: { PANDESAL: 1, KAPE: 0, PAMATO: 0, BROWNOUT_PASS: 0 } });
  await page.goto('/?module=everyday-greetings');
  await finishLesson(page, 1);
  await button(page, 'Start Boss Fight').click();
  await expect(page.getByLabel(/3-in-1 Kape/)).toHaveCount(0);
  await page.getByLabel('Use Pandesal: One extra life in one Boss Fight. (you have 1)').check();
  await button(page, 'Start Boss Fight').click();
  await expect(page.getByText('Boss HP: 100 of 100 · Lives: 4 of 4', { exact: true })).toBeVisible();
  await expect(page.getByText('Boosters: Pandesal', { exact: true })).toBeVisible();
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!).items.PANDESAL).toBe(0);
});

test('a Pamato bought earlier doubles the damage of every hit, and the hit line says so', async ({ page }) => {
  await seed(page, { ...base, cleared: [], barya: 0, items: { PANDESAL: 0, KAPE: 0, PAMATO: 1, BROWNOUT_PASS: 0 } });
  await page.goto('/?module=everyday-greetings');
  await finishLesson(page, 1);
  await button(page, 'Start Boss Fight').click();
  await page.getByLabel('Use Pamato: Double damage in one Boss Fight. (you have 1)').check();
  await button(page, 'Start Boss Fight').click();
  await expect(prompt(page)).toBeVisible();
  if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) await button(page, 'No camera? Pick instead').click();
  await answer(page, true);
  await expect(page.getByRole('status')).toHaveText('Hit! The boss loses 20 HP');
  await expect(page.getByText('Boss HP: 80 of 100 · Lives: 3 of 3', { exact: true })).toBeVisible();
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`keyboard only (${theme}): open the store, buy, Escape home`, async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m'], barya: 55 });
    await page.goto('/');
    if (theme === 'high-contrast') {
      await tabTo(page, button(page, 'High contrast'));
      await page.keyboard.press('Enter');
    }
    await tabTo(page, button(page, 'Open Sari-Sari Store'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeFocused();
    await tabTo(page, button(page, 'Buy Brownout Pass for 50 Barya'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText('Bought Brownout Pass. Barya left: 5');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Sari-Sari Store')).toBeFocused();
    await expect(page.getByRole('region', { name: 'Your progress' })).toContainText('Barya: 5 (play coins, no real money) · Brownout Passes: 1');
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  });
}
