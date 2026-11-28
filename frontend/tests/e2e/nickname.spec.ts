import { expect, test, type Page } from '@playwright/test';
import { tabTo } from './support/keyboard';
import { lowContrast, smallTargets } from './support/a11yMeasure';
import { cont, prompt, solve, start, status } from './support/lessonSteps';

// Optional nickname (device only): unlocked by finishing the alphabet lessons, spelled with letter tiles, confirmed,
// then used to greet the learner. It lives inside handson.progress, so Clear Device Progress removes it.
const TODAY = '2026-11-28';
const ALL_DONE = { 'alphabet-a-m': [1, 2, 3], 'alphabet-n-z': [1, 2, 3] };
const LOCKED_LINE = 'Nickname: finish the alphabet lessons (A–M and N–Z) to sign your nickname.';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('handson.progress') ?? 'null'));
const word = (page: Page) => page.getByRole('status').filter({ hasText: 'Your nickname so far' });

async function openHome(page: Page, seed: { lessons?: object; nickname?: string; theme?: string } = {}) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const record = {
      v: 1,
      lessons: s.lessons,
      cleared: [],
      signs: {},
      streak: { current: 0, best: 0, last: null },
      speedrunBest: { timed: 0, relaxed: 0 },
      barya: 0,
      items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
      daily: { day: null, barya: 0, reviewed: false },
      alphabetRun: { done: false, bestMs: 0 },
      nickname: s.nickname ?? null,
    };
    if (s.lessons) localStorage.setItem('handson.progress', JSON.stringify(record));
    if (s.theme) localStorage.setItem('handson.theme', s.theme);
  }, seed);
  await page.goto('/');
}

async function spell(page: Page, letters: string) {
  for (const letter of letters) await button(page, letter).click();
}

/** Runs lesson `n` of the open module to its summary (answers everything right) and stays on the summary. */
async function finishOnSummary(page: Page, n: number) {
  await start(page, n).click();
  while (!/ complete — /.test((await status(page).first().textContent()) ?? '')) {
    if ((await prompt(page).count()) === 0) await cont(page).click();
    else await solve(page);
  }
}

test.describe('nickname', () => {
  test('is locked until the alphabet lessons are done, and the screen is not offered', async ({ page }) => {
    await openHome(page, { lessons: { 'alphabet-a-m': [1, 2, 3], 'alphabet-n-z': [1, 2] } });
    await expect(page.getByText(LOCKED_LINE)).toBeVisible();
    await expect(button(page, 'Choose a nickname')).toHaveCount(0);
  });

  test('the lesson that unlocks it offers it once; Not now keeps the line in Your progress', async ({ page }) => {
    await openHome(page, { lessons: { 'alphabet-a-m': [1, 2, 3], 'alphabet-n-z': [1, 2] } });
    await button(page, 'Open FSL Alphabet: N–Z').click();
    await finishOnSummary(page, 3);
    const offer = page.getByRole('group', { name: /New: sign your nickname!/ });
    await expect(offer).toBeVisible();
    await offer.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(offer).toHaveCount(0);
    await expect(button(page, 'Back to lessons')).toBeFocused();
    await button(page, 'Back to lessons').click();
    // A replay of an already-done lesson does not offer it again.
    await finishOnSummary(page, 3);
    await expect(page.getByRole('group', { name: /New: sign your nickname!/ })).toHaveCount(0);
    await button(page, 'Back to lessons').click();
    await button(page, 'Back to modules').click();
    await expect(page.getByText('Nickname: none')).toBeVisible();
    await expect(button(page, 'Choose a nickname')).toBeVisible();
  });

  test('Choose a nickname from the offer opens the screen; leaving it lands on the Nickname line', async ({ page }) => {
    await openHome(page, { lessons: { 'alphabet-a-m': [1, 2, 3], 'alphabet-n-z': [1, 2] } });
    await button(page, 'Open FSL Alphabet: N–Z').click();
    await finishOnSummary(page, 3);
    await page.getByRole('group', { name: /New: sign your nickname!/ }).getByRole('button', { name: 'Choose a nickname' }).click();
    await expect(page.getByRole('heading', { name: 'Choose a nickname' })).toBeFocused();
    await button(page, 'Back').click();
    await expect(button(page, 'Choose a nickname')).toBeFocused();
  });

  test('tiles spell a nickname with Undo, limits, a confirm, and a greeting in both tones', async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE });
    await button(page, 'Choose a nickname').click();
    await expect(page.getByRole('heading', { name: 'Choose a nickname' })).toBeFocused();
    await expect(word(page)).toHaveText('Your nickname so far: nothing yet');
    await expect(button(page, 'Undo last letter')).toBeDisabled();
    await button(page, 'A').click();
    await expect(button(page, 'Done')).toBeDisabled(); // under 2 letters
    await spell(page, 'NNA');
    await expect(word(page)).toHaveText('Your nickname so far: A · N · N · A');
    await button(page, 'Undo last letter').click();
    await expect(word(page)).toHaveText('Your nickname so far: A · N · N');
    await button(page, 'A').click();
    await button(page, 'Done').click();
    const question = page.getByText('Call you Anna? It is saved only on this device.');
    await expect(question).toBeFocused();
    await button(page, 'Yes, save it').click();
    await expect(page.getByText('Kumusta, Anna!')).toBeVisible();
    await expect(page.getByText('Nickname: Anna')).toBeVisible();
    await expect(button(page, 'Change')).toBeFocused();
    expect((await stored(page)).nickname).toBe('ANNA');
    await button(page, 'Classroom Mode').click();
    await expect(page.getByText('Welcome back, Anna.')).toBeVisible();
    await expect(page.getByText('Kumusta, Anna!')).toHaveCount(0);
  });

  test('letters stop at 12, and Start over empties the word', async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE });
    await button(page, 'Choose a nickname').click();
    await spell(page, 'ABCDEFGHIJKL');
    await expect(button(page, 'M')).toBeDisabled();
    await expect(page.getByText('12 letters is the most.')).toBeVisible();
    await button(page, 'Done').click();
    await button(page, 'Start over').click();
    await expect(word(page)).toHaveText('Your nickname so far: nothing yet');
    await expect(button(page, 'M')).toBeEnabled();
  });

  test('Change then Cancel keeps the old nickname; Remove asks first', async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE, nickname: 'ANNA' });
    await expect(page.getByText('Kumusta, Anna!')).toBeVisible();
    await button(page, 'Change').click();
    await spell(page, 'JO');
    await button(page, 'Done').click();
    await button(page, 'Cancel').click();
    await expect(page.getByText('Nickname: Anna')).toBeVisible();
    await expect(button(page, 'Change')).toBeFocused();
    expect((await stored(page)).nickname).toBe('ANNA');

    await button(page, 'Remove').click();
    await expect(page.getByText('Remove your nickname from this device?')).toBeVisible();
    await expect(button(page, 'Cancel')).toBeFocused();
    await button(page, 'Cancel').click();
    await expect(button(page, 'Remove')).toBeFocused();
    await button(page, 'Remove').click();
    await button(page, 'Yes, remove it').click();
    await expect(page.getByText('Kumusta, Anna!')).toHaveCount(0);
    await expect(page.getByText('Nickname: none')).toBeVisible();
    await expect(button(page, 'Choose a nickname')).toBeFocused();
    expect((await stored(page)).nickname).toBeNull();
  });

  test('Clear Device Progress says it removes the nickname, and does', async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE, nickname: 'ANNA' });
    await button(page, 'Clear Device Progress').click();
    await expect(page.getByText("This deletes this device's HandsOn progress, including your nickname. Theme and Classroom Mode stay.")).toBeVisible();
    await button(page, 'Yes, clear it').click();
    await expect(page.getByText('Kumusta, Anna!')).toHaveCount(0);
    await expect(page.getByText(LOCKED_LINE)).toBeVisible();
  });
});

for (const { theme, normal, large } of [
  { theme: 'standard', normal: 4.5, large: 3 },
  { theme: 'high-contrast', normal: 7, large: 4.5 },
] as const) {
  test(`nickname by keyboard, 44 px targets and contrast (${theme})`, async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE, theme });
    await tabTo(page, button(page, 'Choose a nickname'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Choose a nickname' })).toBeFocused();
    expect((await smallTargets(page, 44)).failures).toEqual([]);
    expect((await lowContrast(page, normal, large)).failures).toEqual([]);
    for (const letter of 'JO') {
      await tabTo(page, button(page, letter));
      await page.keyboard.press('Enter');
    }
    await expect(word(page)).toHaveText('Your nickname so far: J · O');
    await tabTo(page, button(page, 'Done'));
    await page.keyboard.press('Enter');
    await expect(page.getByText('Call you Jo? It is saved only on this device.')).toBeFocused();
    expect((await smallTargets(page, 44)).failures).toEqual([]);
    expect((await lowContrast(page, normal, large)).failures).toEqual([]);
    await tabTo(page, button(page, 'Yes, save it'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Change')).toBeFocused();
    await expect(page.getByText('Kumusta, Jo!')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    // Escape leaves the screen without saving, back to the Nickname button.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Choose a nickname' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Change')).toBeFocused();
  });
}
