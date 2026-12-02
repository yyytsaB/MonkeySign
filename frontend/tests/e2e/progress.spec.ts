import { expect, test, type Page } from './support/fixtures';
import { answer, finishLesson, prompt, start } from './support/lessonSteps';

// Saved progress on this device: one localStorage record, handson.progress (no PII).
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const stored = (page: Page) => page.evaluate(() => window.localStorage.getItem('handson.progress'));

test.describe('Saved progress (this device only)', () => {
  test('a finished lesson stays done after a reload, and the next lesson stays open', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await expect(start(page, 2)).toBeDisabled();
    await finishLesson(page, 1);
    await page.reload();
    await expect(start(page, 2)).toBeEnabled();
    await expect(page.getByRole('listitem').filter({ has: start(page, 1) })).toContainText('Practice next');
    expect(JSON.parse((await stored(page))!)).toMatchObject({ v: 1, lessons: { 'alphabet-a-m': [1] } });
  });

  test('a defeated boss marks the module cleared, also after a reload', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await button(page, 'Start Boss Fight').click();
    await page.getByLabel('Relaxed timing (no timer)').check();
    await button(page, 'Start Boss Fight').click();
    for (let hit = 0; hit < 10; hit++) {
      await expect(prompt(page)).toBeVisible();
      if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) await button(page, 'No camera? Pick instead').click();
      await answer(page, true);
    }
    await expect(page.getByRole('heading', { level: 3, name: 'Boss defeated' })).toBeFocused();
    await page.reload();
    await expect(page.getByText('Cleared — boss defeated', { exact: true })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('listitem').filter({ has: button(page, 'Open Everyday Greetings') })).toContainText('Cleared');
  });

  test('a damaged record is ignored: the app starts fresh and still saves', async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('handson.progress', '{not json');
      }
    });
    await page.goto('/?module=alphabet-a-m');
    await expect(start(page, 1)).toBeEnabled();
    await expect(start(page, 2)).toBeDisabled();
    await finishLesson(page, 1);
    expect(JSON.parse((await stored(page))!)).toMatchObject({ lessons: { 'alphabet-a-m': [1] } });
  });

  test('a lost fight clears nothing and pays nothing: the module stays uncleared and Barya are unchanged', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    const before = JSON.parse((await stored(page))!);
    await button(page, 'Start Boss Fight').click();
    await page.getByLabel('Relaxed timing (no timer)').check();
    await button(page, 'Start Boss Fight').click();
    for (let life = 0; life < 3; life++) {
      await expect(prompt(page)).toBeVisible();
      if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) await button(page, 'No camera? Pick instead').click();
      await answer(page, false);
    }
    await expect(page.getByRole('heading', { level: 3, name: 'Out of lives' })).toBeFocused();
    const after = JSON.parse((await stored(page))!);
    expect(after.cleared).toEqual([]);
    expect(after.barya).toBe(before.barya);
    expect(after.daily).toEqual(before.daily);
    expect(after.lessons).toEqual(before.lessons);
    expect(after.streak).toEqual(before.streak);
    await page.reload();
    await expect(page.getByText('Cleared — boss defeated', { exact: true })).toHaveCount(0);
    await page.goto('/');
    await expect(page.getByRole('listitem').filter({ has: button(page, 'Open Everyday Greetings') })).not.toContainText('Cleared');
    await expect(page.getByRole('region', { name: 'Your progress' })).toContainText(`Barya: ${before.barya} (play coins`);
  });
});
