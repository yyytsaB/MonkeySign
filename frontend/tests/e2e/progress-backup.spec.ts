import { expect, test, type Page } from './support/fixtures';
import { readFileSync } from 'node:fs';
import { tabTo } from './support/keyboard';

// Download my progress / Restore progress: a file the learner moves by hand; restore asks first and replaces.
const TODAY = '2026-11-26';
const RECORD = {
  v: 1,
  lessons: { 'alphabet-a-m': [1, 2] },
  cleared: ['alphabet-a-m'],
  signs: {
    'alphabet-a': { m: 5, seen: TODAY, due: '2026-12-10' },
    'alphabet-b': { m: 5, seen: TODAY, due: '2026-12-10' },
    'alphabet-c': { m: 2, seen: TODAY, due: '2026-11-28' },
  },
  streak: { current: 3, best: 4, last: TODAY },
  speedrunBest: { timed: 7, relaxed: 0 },
  barya: 40,
  items: { BROWNOUT_PASS: 1, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
  daily: { day: TODAY, barya: 10, reviewed: false },
  alphabetRun: { done: false, bestMs: 0 },
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('handson.progress') ?? 'null'));
const message = (page: Page) => page.locator('#backup-message');
const NOT_A_BACKUP = 'This file is not a MonkeySign progress backup, or it is damaged. Nothing was changed.';

/** Seeds the record and opens Settings, where Download, Restore and Clear live (the home page stays uncluttered). */
async function openHome(page: Page, theme: 'standard' | 'high-contrast' = 'standard') {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
  await page.addInitScript(
    ([record, t]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(record));
      if (t === 'high-contrast') localStorage.setItem('handson.theme', t);
    },
    [RECORD, theme] as const,
  );
  await page.goto('/');
  await button(page, 'Settings').click();
}
async function download(page: Page) {
  const started = page.waitForEvent('download');
  await button(page, 'Download my progress').click();
  const file = await started;
  return { name: file.suggestedFilename(), text: readFileSync((await file.path()) as string, 'utf8') };
}
async function choose(page: Page, file: { name: string; text: string }) {
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Restore progress').click();
  await (await chooser).setFiles({ name: file.name, mimeType: 'application/json', buffer: Buffer.from(file.text) });
}
async function clearAll(page: Page) {
  await button(page, 'Clear Device Progress').click();
  await button(page, 'Yes, clear it').click();
  await expect(page.getByText('Progress cleared on this device', { exact: true })).toBeVisible();
}

test.describe('progress backup', () => {
  test('download, clear, then restore brings everything back after a confirm', async ({ page }) => {
    await openHome(page);
    await expect(page.getByText('Move your progress with a file', { exact: false })).toBeVisible();
    const file = await download(page);
    expect(file.name).toBe(`monkeysign-progress-${TODAY}.json`);
    expect(JSON.parse(file.text)).toEqual({
      app: 'handson',
      kind: 'progress-backup',
      v: 1,
      savedOn: TODAY,
      progress: { ...RECORD, stages: {}, nickname: null, xp: 0, achievements: { powerupsUsed: 0, bossFlawlessWins: 0, bossLossStreak: 0, maxBossLossStreak: 0 } },
    });

    await clearAll(page);
    await choose(page, file);
    const question = page.getByRole('group', { name: `Restore the backup from ${TODAY}?` });
    await expect(question).toContainText('Backup: streak 3 days, 2 of 36 signs mastered, 40 Barya.');
    await expect(question).toContainText('This device now: streak 0 days, 0 of 36 signs mastered, 0 Barya.');
    await expect(question).toContainText("Restoring replaces this device's progress. Theme and Classroom Mode stay.");
    await expect(button(page, 'Cancel')).toBeFocused();
    await button(page, 'Yes, restore it').click();

    await expect(message(page)).toHaveText(`Progress restored from the backup of ${TODAY}.`);
    await expect(button(page, 'Restore progress')).toBeFocused();
    await button(page, 'Home').click();
    await expect(page.getByText('Streak: 3 days · Best: 4', { exact: false })).toBeVisible();
    await expect(page.getByText('Signs mastered: 2 of 36', { exact: false })).toBeVisible();
    expect(await stored(page)).toEqual({
      ...RECORD,
      stages: {},
      nickname: null,
      xp: 0,
      achievements: { powerupsUsed: 0, bossFlawlessWins: 0, bossLossStreak: 0, maxBossLossStreak: 0 },
    });
  });

  test('Cancel and Escape restore nothing and return focus to Restore progress', async ({ page }) => {
    await openHome(page);
    const file = await download(page);
    await clearAll(page);
    await choose(page, file);
    await button(page, 'Cancel').click();
    await expect(button(page, 'Restore progress')).toBeFocused();
    await choose(page, file);
    await expect(button(page, 'Yes, restore it')).toBeVisible(); // the question is up before Escape
    await page.keyboard.press('Escape'); // answers the question only: the Settings page stays
    await expect(button(page, 'Restore progress')).toBeFocused();
    expect(await stored(page)).toBeNull();
    await button(page, 'Home').click();
    await expect(page.getByText('Streak: 0 days · Best: 0', { exact: false })).toBeVisible();
  });

  test('a file that is not a backup, a damaged backup, or a huge file is refused and changes nothing', async ({ page }) => {
    await openHome(page);
    const good = await download(page);
    await choose(page, { name: 'notes.json', text: 'hello' });
    await expect(message(page)).toHaveText(NOT_A_BACKUP);
    await choose(page, { name: 'other.json', text: JSON.stringify({ app: 'other', progress: RECORD }) });
    await expect(message(page)).toHaveText(NOT_A_BACKUP);
    await choose(page, { name: good.name, text: good.text.replace('"lessons"', '"lesson"') });
    await expect(message(page)).toHaveText(NOT_A_BACKUP);
    await choose(page, { name: 'big.json', text: 'x'.repeat(1_000_000) });
    await expect(message(page)).toHaveText('This file is too big to be a MonkeySign progress backup. Nothing was changed.');
    await expect(button(page, 'Yes, restore it')).toHaveCount(0);
    expect(await stored(page)).toEqual(RECORD);
  });
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`backup and restore by keyboard (${theme})`, async ({ page }) => {
    await openHome(page, theme);
    await tabTo(page, button(page, 'Download my progress'));
    const started = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const file = await started;
    const text = readFileSync((await file.path()) as string, 'utf8');
    await tabTo(page, button(page, 'Restore progress'));
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    await (await chooser).setFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(button(page, 'Cancel')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, 'Yes, restore it')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(message(page)).toHaveText(`Progress restored from the backup of ${TODAY}.`);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  });
}
