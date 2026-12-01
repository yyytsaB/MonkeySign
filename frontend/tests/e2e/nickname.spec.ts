import { expect, test, type Page } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { lowContrast, smallTargets } from './support/a11yMeasure';
import { cont, prompt, signs, solve, start, status } from './support/lessonSteps';
import { detected, stub, stubCamera } from './support/cameraStubs';
import { injectLandmarks, type Frame } from './support/practiceFixtures';

// Optional nickname (device only): unlocked by finishing the alphabet lessons, spelled with letter tiles, confirmed,
// then used to greet the learner. It lives inside handson.progress, so Clear Device Progress removes it.
const TODAY = '2026-11-28';
const ALL_DONE = { 'alphabet-a-m': [1, 2, 3], 'alphabet-n-z': [1, 2, 3] };
const LOCKED_LINE = 'Nickname: finish the alphabet lessons (A–M and N–Z) to sign your nickname.';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('handson.progress') ?? 'null'));
const word = (page: Page) => page.getByRole('status').filter({ hasText: 'Your nickname so far' });

/** The Nickname line lives in Settings; the greeting it makes stays on the home page. */
const toSettings = (page: Page) => button(page, 'Settings').click();
const toHome = (page: Page) => button(page, 'Home').click();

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
    await toSettings(page);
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
    await toSettings(page);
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

  test('the screen (Neon pass 4): a letter count, 26 tiles in rows of nine, the actions in a bar at the bottom', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await openHome(page, { lessons: ALL_DONE });
    await toSettings(page);
    await button(page, 'Choose a nickname').click();
    await expect(page.getByText('0 / 12 letters', { exact: true })).toBeVisible();
    await button(page, 'J').click();
    await button(page, 'U').click();
    await expect(page.getByText('2 / 12 letters', { exact: true })).toBeVisible();
    const tiles = page.getByRole('group', { name: 'Letter tiles' }).getByRole('button');
    await expect(tiles).toHaveCount(26);
    const tops = await tiles.evaluateAll((all) => all.map((t) => Math.round(t.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(3); // rows of nine
    const done = (await button(page, 'Done').boundingBox())!;
    expect(done.y + done.height).toBeLessThanOrEqual(840); // everything fits the window
    expect(done.y).toBeGreaterThan(840 - 100); // in the bar along the bottom
    const last = (await tiles.last().boundingBox())!;
    expect(last.y + last.height).toBeLessThan(done.y);
  });

  test('tiles spell a nickname with Undo, limits, a confirm, and a greeting in both tones', async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE });
    await toSettings(page);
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
    await expect(page.getByText('Nickname: Anna')).toBeVisible();
    await expect(button(page, 'Change')).toBeFocused();
    expect((await stored(page)).nickname).toBe('ANNA');
    await toHome(page);
    await expect(page.getByText('Kumusta, Anna!')).toBeVisible();
    await button(page, 'Classroom Mode').click();
    await expect(page.getByText('Welcome back, Anna.')).toBeVisible();
    await expect(page.getByText('Kumusta, Anna!')).toHaveCount(0);
  });

  test('letters stop at 12, and Start over empties the word', async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE });
    await toSettings(page);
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
    await toSettings(page);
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
    await expect(page.getByText('Nickname: none')).toBeVisible();
    await expect(button(page, 'Choose a nickname')).toBeFocused();
    expect((await stored(page)).nickname).toBeNull();
    await toHome(page);
    await expect(page.getByText('Kumusta, Anna!')).toHaveCount(0);
  });

  test('Clear Device Progress says it removes the nickname, and does', async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE, nickname: 'ANNA' });
    await toSettings(page);
    await button(page, 'Clear Device Progress').click();
    await expect(page.getByText("This deletes this device's MonkeySign progress, including your nickname. Theme and Classroom Mode stay.")).toBeVisible();
    await button(page, 'Yes, clear it').click();
    await expect(page.getByText(LOCKED_LINE)).toBeVisible();
    await toHome(page);
    await expect(page.getByText('Kumusta, Anna!')).toHaveCount(0);
  });
});

for (const { theme, normal, large } of [
  { theme: 'standard', normal: 4.5, large: 3 },
  { theme: 'high-contrast', normal: 7, large: 4.5 },
] as const) {
  test(`nickname by keyboard, 44 px targets and contrast (${theme})`, async ({ page }) => {
    await openHome(page, { lessons: ALL_DONE, theme });
    await tabTo(page, button(page, 'Settings'));
    await page.keyboard.press('Enter');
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
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    // Escape leaves the screen without saving, back to the Nickname button.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Choose a nickname' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Change')).toBeFocused();
    await tabTo(page, button(page, 'Home'));
    await page.keyboard.press('Enter');
    await expect(page.getByText('Kumusta, Jo!')).toBeVisible();
  });
}

// Signing each letter (user decision, Dec 1): no tiles to pick. The camera reads whichever letter is held; letters too
// close to call are asked about; a double letter is signed again after the hand drops.
const targetOf = (letter: string) =>
  (signs.find((s) => s.englishMeaning === `Letter ${letter}`) as unknown as { targetPose: { frame: Frame } }).targetPose.frame;
let clock = 0;
const push = (page: Page, records: unknown[]) =>
  page.evaluate((r) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...r), records);
const seen = (frame: Frame | null) => ({ timestampMs: (clock += 80), inferenceMs: 20, frame, handedness: frame ? 'RIGHT' : null, luminance: { meanLuminance: 0.6 } });
/** 16 READY observations 80 ms apart: the lessons' 1.2 s hold. */
const holdLive = (page: Page, frame: Frame, count = 16) => push(page, Array.from({ length: count }, () => seen(frame)));
/** No hand in view for 400 ms: the letter just read can count again. */
const dropHand = (page: Page) => push(page, Array.from({ length: 6 }, () => seen(null)));
/** Waits until the fixture tracker has handed out everything queued. */
const drained = (page: Page) =>
  expect.poll(() => page.evaluate(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length)).toBe(0);
const BUSY = 'Another app is using the camera (Zoom, Meet, Messenger…). Close it and try again';

async function startCamera(page: Page) {
  await toSettings(page);
  await button(page, 'Choose a nickname').click();
  await button(page, 'Sign the letters with the camera').click();
  await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
  await button(page, 'Use the camera').click();
  await expect(page.getByRole('heading', { name: 'Sign each letter' })).toBeFocused();
}

test.describe('nickname by camera', () => {
  test('J and Z are read from their held poses: the end of the J, and the Z handshape (index up)', async ({ page }) => {
    await injectLandmarks(page, []);
    await openHome(page, { lessons: ALL_DONE });
    await startCamera(page);
    await holdLive(page, targetOf('J'));
    await expect(word(page)).toHaveText('Your nickname so far: J');
    await dropHand(page);
    await holdLive(page, targetOf('Z'));
    await expect(word(page)).toHaveText('Your nickname so far: J · Z');
  });

  test('the camera shows at once and reads each held letter, with no tiles to pick; a double letter needs the hand dropped', async ({ page }) => {
    await injectLandmarks(page, []);
    await openHome(page, { lessons: ALL_DONE });
    await startCamera(page);
    await expect(page.getByText('Your camera')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Letter tiles' })).toHaveCount(0);
    for (const letter of 'EL') await holdLive(page, targetOf(letter));
    await expect(word(page)).toHaveText('Your nickname so far: E · L');
    await holdLive(page, targetOf('L')); // still held: not a second L
    await drained(page);
    await expect(word(page)).toHaveText('Your nickname so far: E · L');
    await expect(page.getByText('Added L. Sign the next letter.')).toBeVisible();
    await dropHand(page);
    await holdLive(page, targetOf('L'));
    await holdLive(page, targetOf('A'));
    await expect(word(page)).toHaveText('Your nickname so far: E · L · L · A');
    await button(page, 'Undo last letter').click();
    await expect(word(page)).toHaveText('Your nickname so far: E · L · L');
    // Pick the letters instead: the camera stops and the tiles add letters again.
    await button(page, 'Pick the letters instead').click();
    await expect(page.getByText('Your camera')).toBeHidden();
    await button(page, 'A').click();
    await expect(word(page)).toHaveText('Your nickname so far: E · L · L · A');
  });

  test('letters too close to call: Mon asks which one, and Neither adds nothing', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await injectLandmarks(page, []);
    await openHome(page, { lessons: ALL_DONE });
    await startCamera(page);
    await holdLive(page, targetOf('N'));
    const question = page.getByText('Was that N or M?');
    await expect(question).toBeFocused();
    const choices = page.getByRole('group', { name: 'Was that N or M?' });
    await expect(choices.getByRole('button')).toHaveText(['N', 'M', 'Neither']);
    expect((await smallTargets(page, 44)).failures).toEqual([]);
    expect((await lowContrast(page, 4.5, 3)).failures).toEqual([]);
    await choices.getByRole('button', { name: 'N', exact: true }).click();
    await expect(word(page)).toHaveText('Your nickname so far: N');
    await expect(question).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Sign each letter' })).toBeFocused();

    await dropHand(page);
    await holdLive(page, targetOf('M'));
    await page.getByRole('group', { name: 'Was that M or N?' }).getByRole('button', { name: 'Neither' }).click();
    await expect(word(page)).toHaveText('Your nickname so far: N');
    const done = (await button(page, 'Done').boundingBox())!;
    expect(done.y + done.height).toBeLessThanOrEqual(840); // the bar stays in the window
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test('the camera starts only on the click after the notice, and leaving the screen stops it', async ({ page }) => {
    await stubCamera(page, { results: detected('Right', 40) }); // Letter A, held still
    await openHome(page, { lessons: ALL_DONE });
    await toSettings(page);
    await button(page, 'Choose a nickname').click();
    await button(page, 'Sign the letters with the camera').click();
    expect((await stub(page)).gumCalls).toHaveLength(0);
    await button(page, 'Use the camera').click();
    await expect(word(page)).toHaveText('Your nickname so far: A'); // read with no tile picked, once though held
    await page.waitForTimeout(1500);
    await expect(word(page)).toHaveText('Your nickname so far: A');
    expect((await stub(page)).liveTracks).toBe(1);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Choose a nickname')).toBeFocused();
    expect((await stub(page)).liveTracks).toBe(0);
  });

  test('a camera that cannot start says why, opens Camera help, and the tiles still spell', async ({ page }) => {
    await stubCamera(page, { gum: 'busy' });
    await openHome(page, { lessons: ALL_DONE });
    await toSettings(page);
    await button(page, 'Choose a nickname').click();
    await button(page, 'Sign the letters with the camera').click();
    await button(page, 'Use the camera').click();
    await expect(page.getByText(`${BUSY}, or pick the letters instead.`)).toBeVisible();
    await expect(button(page, 'Camera help')).toHaveAttribute('aria-expanded', 'true');
    await spell(page, 'JO');
    await expect(word(page)).toHaveText('Your nickname so far: J · O');
  });
});
