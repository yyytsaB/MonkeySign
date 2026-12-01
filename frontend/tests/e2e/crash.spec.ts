import { expect, test, type Page, enableCamera } from './support/fixtures';
import { detected, stub, stubCamera } from './support/cameraStubs';
import { tabTo } from './support/keyboard';
import { lowContrast, smallTargets } from './support/a11yMeasure';

// A render crash shows a recovery screen instead of a blank page. The DEV build listens for a test event that makes
// one component throw while rendering (production builds drop that listener: see hosted-isolation.spec.ts).
const crash = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('handson:dev-crash')));
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const crashHeading = (page: Page) => page.getByRole('heading', { name: 'Something went wrong', exact: true });
const home = (page: Page) => page.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' });
const SAVED = JSON.stringify({ v: 1, lessons: { 'alphabet-a-m': [1] }, cleared: [], signs: {}, streak: { current: 2, best: 2, last: '2026-11-25' }, speedrunBest: { timed: 0, relaxed: 0 } });

async function seed(page: Page, theme: 'standard' | 'high-contrast' = 'standard') {
  // The seeded record's own day: its streak is alive (on a later real date it would have ended and the streak-lost
  // scene, closed by the test fixture, would settle it and change the record these tests keep).
  await page.clock.setFixedTime(new Date('2026-11-25T09:00:00'));
  await page.addInitScript(
    ([record, t]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', record);
      if (t === 'high-contrast') localStorage.setItem('handson.theme', t);
    },
    [SAVED, theme] as const,
  );
}

test.describe('crash screen', () => {
  test('a crash shows the recovery screen, keeps saved progress, and Go to home recovers', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await seed(page);
    await page.goto('/?module=alphabet-a-m');
    await crash(page);
    await expect(crashHeading(page)).toBeFocused();
    await expect(page.getByText('Your saved progress is safe on this device.', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('handson.progress'))).toBe(SAVED);
    await button(page, 'Go to home').click();
    await expect(home(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    expect(await page.evaluate(() => localStorage.getItem('handson.progress'))).toBe(SAVED);
  });

  test('Reload reloads the same page', async ({ page }) => {
    await seed(page);
    await page.goto('/?module=alphabet-a-m');
    await crash(page);
    await button(page, 'Reload').click();
    await expect(page.getByRole('heading', { level: 2, name: 'FSL Alphabet: A–M' })).toBeVisible();
    await expect(crashHeading(page)).toHaveCount(0);
  });

  test('a crash while the camera runs stops the camera and closes the model', async ({ page }) => {
    await stubCamera(page, { results: detected('Right', 2) });
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await enableCamera(page);
    await expect(page.getByText(/^Phase: /)).toBeVisible(); // fully running: the start holds the model
    await crash(page);
    await expect(crashHeading(page)).toBeVisible();
    await expect.poll(async () => (await stub(page)).liveTracks).toBe(0);
    await expect.poll(async () => (await stub(page)).closed).toBe(1);
    expect((await stub(page)).modelsCreated).toBe(1);
  });
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`crash screen by keyboard, readable, with 44 px targets (${theme})`, async ({ page }) => {
    await seed(page, theme);
    await page.goto('/');
    await crash(page);
    await expect(crashHeading(page)).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    expect((await smallTargets(page, 44)).failures).toEqual([]);
    const [normal, large] = theme === 'standard' ? [4.5, 3] : [7, 4.5];
    expect((await lowContrast(page, normal, large)).failures).toEqual([]);
    await tabTo(page, button(page, 'Go to home'));
    await page.keyboard.press('Enter');
    await expect(home(page)).toBeVisible();
  });
}
