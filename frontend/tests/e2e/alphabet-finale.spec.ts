import { expect, test, type Page, enableCamera, watchCutscenesMyself } from './support/fixtures';
import { readFileSync } from 'node:fs';
import { tabTo } from './support/keyboard';
import { releaseStub, stub, stubCamera } from './support/cameraStubs';
import { injectLandmarks } from './support/practiceFixtures';
import { letterFrames } from './support/letterSigning';

// The Alphabet Finale: opens once both alphabet Boss Fights are won (seeded record), signed with the DEV fixture tracker.
// The streak is seeded as active today, so the +5 new-day Barya stays out of the sums.
interface Sign {
  fslGloss: string;
  targetPose: { frame: { width: number; height: number; landmarks: { x: number; y: number; z: number }[] } };
}
const catalog = JSON.parse(readFileSync(new URL('../../src/content/fsl.json', import.meta.url), 'utf8'));
const letters: Sign[] = catalog.modules.slice(0, 2).flatMap((m: { signs: Sign[] }) => m.signs);
const target = (gloss: string) => (letters.find((s) => s.fslGloss === gloss) as Sign).targetPose.frame;
let clock = 0;
/** READY observations 80ms apart, right hand: the finale's 2s lock-in hold of `gloss`'s own target pose (26), or J's and Z's movement. */
const hold = (gloss: string) =>
  letterFrames(gloss, target(gloss), 26).map((frame) => ({
    timestampMs: (clock += 80),
    inferenceMs: 20,
    frame,
    handedness: 'RIGHT',
    luminance: { meanLuminance: 0.6 },
  }));

const TODAY = '2026-11-25';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const reference = (page: Page, gloss: string) => page.getByRole('img', { name: `Reference photo for Letter ${gloss}`, exact: true });
const position = (page: Page, n: number, gloss: string) => page.getByText(`Letter ${n} of 26: ${gloss}`, { exact: true });
const saved = async (page: Page) => JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!);

async function openOn(page: Page, path: string, cleared: string[] = ['alphabet-a-m', 'alphabet-n-z']) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
  const record = {
    v: 1,
    lessons: {},
    cleared,
    signs: {},
    streak: { current: 1, best: 1, last: TODAY },
    speedrunBest: { timed: 0, relaxed: 0 },
    barya: 0,
    items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    daily: { day: TODAY, barya: 0, reviewed: false },
  };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
  await page.goto(path);
}

test.describe('Alphabet Finale', () => {
  test('is a locked stop on the home path, after the alphabet units, until both alphabet Boss Fights are won; absent from Games', async ({ page }) => {
    await openOn(page, '/', ['alphabet-a-m']);
    await expect(button(page, 'Start Alphabet Finale')).toBeDisabled();
    await expect(page.getByText('Locked — beat both alphabet Boss Fights to unlock')).toBeVisible();
    // Between Unit 2 (N–Z) and Unit 3 (user decision, Nov 29): after N–Z's lessons, before Everyday Greetings.
    const order = await page.evaluate(() => {
      const at = (el: Element | null) => (el ? el.getBoundingClientRect().top + window.scrollY : NaN);
      const finale = at(document.querySelector('[aria-label="Start Alphabet Finale"]'));
      const unit = (name: string) => at([...document.querySelectorAll('h3')].find((h) => h.textContent === name) ?? null);
      return { nz: unit('FSL Alphabet: N–Z'), finale, greetings: unit('Everyday Greetings') };
    });
    expect(order.finale).toBeGreaterThan(order.nz);
    expect(order.finale).toBeLessThan(order.greetings);
    for (const slug of ['alphabet-a-m', 'alphabet-n-z', 'everyday-greetings']) {
      await page.goto(`/?module=${slug}`);
      await expect(button(page, 'Start Boss Fight')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Alphabet Finale' })).toHaveCount(0); // not on module pages
    }
    await page.goto('/');
    await expect(button(page, 'Open Fingerspell Speedrun')).toBeVisible();
    await expect(button(page, 'Open Alphabet Finale')).toHaveCount(0);
  });

  test('opens from its stop on the home path, the privacy notice with the camera; Escape returns to its button', async ({ page }) => {
    await openOn(page, '/');
    await button(page, 'Start Alphabet Finale').click();
    await expect(page.getByRole('heading', { name: 'Alphabet Finale', level: 2 })).toBeFocused();
    // The privacy notice opens with the camera: a dialog on Enable camera, before any permission request.
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    await expect(page.getByText('Prototype reference — pending FSL educator review', { exact: true })).toHaveCount(0); // reviewed (Dec 4, 2026)
    await expect(button(page, 'Enable camera')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Practise the alphabet without a camera', exact: true })).toBeVisible();
    await expect(page.getByLabel('No cue cards')).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Start Alphabet Finale')).toBeFocused();
  });

  test("the start screen (the games' setup, Dec 4): three rules, the No cue cards switch, Enable camera beside the prototype label, all in 1366 × 840", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await openOn(page, '/');
    await button(page, 'Open Alphabet Finale').click();
    for (const rule of ['Hold each 2 seconds', 'Short pause between', 'Skip if stuck']) {
      await expect(page.getByText(rule, { exact: true })).toBeVisible();
    }
    // The pause and the camera's pace are said up front, so neither reads as the site lagging (user review, Dec 1).
    await expect(page.getByText('A short pause follows on purpose, so you can get ready. The site is not lagging.', { exact: true })).toBeVisible();
    await expect(page.getByText('How fast the camera reads your hand depends on your device.', { exact: false })).toBeVisible();
    const cue = page.getByLabel('No cue cards');
    await expect(cue).toHaveAccessibleDescription('Sign from memory: hide the reference photo and the target hand outline.');
    await page.getByText('Sign from memory: hide the reference photo and the target hand outline.').click(); // the whole card toggles it
    await expect(cue).toBeChecked();
    const enable = (await button(page, 'Enable camera').boundingBox())!;
    expect(enable.y + enable.height).toBeLessThanOrEqual(840);
    // Like the Speedrun's and the Boss Fight's setup: Start sits in the column, beside the prototype label; the empty
    // bottom bar draws no band.
    await expect(page.locator('.finale-setup .setup-cta-row').getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    await expect(page.locator('.step-actions')).toHaveClass(/is-quiet/);
  });

  test('with cue cards the reference photo shows; a held letter moves on; Skip letter lists the letter', async ({ page }) => {
    await injectLandmarks(page, hold('A'));
    await openOn(page, '/');
    await button(page, 'Open Alphabet Finale').click();
    await enableCamera(page);
    await expect(position(page, 1, 'A')).toBeVisible();
    await expect(reference(page, 'A')).toBeVisible();
    // The photo and the camera sit centred under the letter, like everything else on the screen (user review, Dec 1).
    const { row, title } = await page.evaluate(() => {
      const shown = [...document.querySelectorAll('.finale-camera .compare > *')].map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0);
      const t = document.querySelector('.finale-position')!.getBoundingClientRect();
      return { row: (Math.min(...shown.map((b) => b.left)) + Math.max(...shown.map((b) => b.right))) / 2, title: t.left + t.width / 2 };
    });
    expect(Math.abs(row - title)).toBeLessThan(2);
    await expect(page.getByRole('progressbar', { name: 'Hold progress' })).toBeVisible();
    // The design pass (user review, Dec 1): the lessons' labelled frames, the letter as a big tile, an A–Z strip,
    // a count in the top bar, Mon in the bottom bar.
    await expect(page.getByText('Reference photo', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('Your camera', { exact: false }).first()).toBeVisible();
    await expect(page.locator('.finale-letter')).toHaveText('A');
    const strip = page.locator('.finale-run .finale-strip li');
    await expect(strip).toHaveCount(26);
    await expect(strip.first()).toHaveClass(/is-current/);
    await expect(page.locator('.step-count')).toHaveText('0 / 26');
    await expect(page.locator('.step-actions .step-mon [data-pose]')).toHaveAttribute('data-pose', 'sign');
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);

    await expect(position(page, 2, 'B')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('status')).toHaveText('Get ready for Letter B');
    await expect(page.getByText('A short pause on purpose, so you can get ready.', { exact: true })).toBeVisible();
    await expect(page.getByText('Signed: A · Skipped: none', { exact: true })).toBeVisible();
    await expect(strip.nth(0)).toHaveClass(/is-signed/);
    await expect(strip.nth(1)).toHaveClass(/is-current/);
    await expect(page.locator('.step-count')).toHaveText('1 / 26');
    await expect(page.locator('.step-actions .step-mon [data-pose]')).toHaveAttribute('data-pose', 'thumbs-up'); // a signed letter
    await expect(page.locator('.step-actions .mon-bubble')).not.toHaveText('');
    await button(page, 'Skip letter').click();
    await expect(position(page, 3, 'C')).toBeVisible();
    await expect(page.getByText('Signed: A · Skipped: B', { exact: true })).toBeVisible();
    await expect(strip.nth(1)).toHaveClass(/is-skipped/);
    await expect(page.locator('.step-actions .mon-bubble')).toHaveText(''); // no cheer for a skip
    await expect(page.getByRole('progressbar', { name: 'Alphabet progress' })).toHaveAttribute('value', '2');
  });

  test('left-handed: the remembered hand is used, the words follow it, and the run has the hand toggle', async ({ page }) => {
    // The left hand: Letter A's target mirrored, labelled LEFT by the detector.
    const left = hold('A').map((o) => ({ ...o, handedness: 'LEFT', frame: { ...o.frame, landmarks: o.frame.landmarks.map((p) => ({ ...p, x: 1 - p.x })) } }));
    await injectLandmarks(page, left);
    await page.addInitScript(() => localStorage.setItem('handson.hand', 'LEFT'));
    await openOn(page, '/');
    await button(page, 'Open Alphabet Finale').click();
    await expect(page.getByText('with your left hand.', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('Hold each letter still for 2 seconds with your left hand.', { exact: true })).toBeVisible();
    await enableCamera(page);
    const toggle = button(page, 'Practice with left hand');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(position(page, 2, 'B')).toBeVisible({ timeout: 10_000 }); // the left hand signed A
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('handson.hand'))).toBe('RIGHT');
  });

  test('while the camera starts, it says so and Enable cannot be pressed again', async ({ page }) => {
    await stubCamera(page, { holdGum: true, holdModel: true }); // a slow permission answer and model download
    await openOn(page, '/');
    await button(page, 'Open Alphabet Finale').click();
    await enableCamera(page);
    await expect(button(page, 'Starting camera…')).toBeDisabled();
    await expect(page.getByRole('status')).toHaveText('Starting the camera and hand tracker… this can take a few seconds.');
    await releaseStub(page);
    await expect(position(page, 1, 'A')).toBeVisible();
    await expect(button(page, 'Starting camera…')).toHaveCount(0);
    expect((await stub(page)).gumCalls).toHaveLength(1);
  });

  test('the run fits a 1366 × 840 window with the reference photo shown: nothing scrolls (the design pass, Dec 1)', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await injectLandmarks(page, hold('A').slice(0, 3));
    await openOn(page, '/');
    await button(page, 'Open Alphabet Finale').click();
    await enableCamera(page);
    await expect(reference(page, 'A')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(840);
  });

  test('No cue cards hides the reference photo', async ({ page }) => {
    await injectLandmarks(page, hold('A').slice(0, 3));
    await openOn(page, '/');
    await button(page, 'Open Alphabet Finale').click();
    await page.getByLabel('No cue cards').check();
    await enableCamera(page);
    await expect(position(page, 1, 'A')).toBeVisible();
    await expect(page.getByText('No cue cards: sign each letter from memory. The solid line is your hand.')).toBeVisible();
    await expect(reference(page, 'A')).toHaveCount(0);
  });

  test('signing A to Z with no cue cards clears the finale once: bonus, marks and best time', async ({ page }) => {
    test.setTimeout(150_000); // 26 letters, each a 2s hold and a 1.5s get-ready pause
    await injectLandmarks(page, letters.flatMap((s) => hold(s.fslGloss)));
    await openOn(page, '/');
    await button(page, 'Open Alphabet Finale').click();
    await page.getByLabel('No cue cards').check();
    await watchCutscenesMyself(page);
    await enableCamera(page);

    // The first clear's milestone spotlight (the animation pass, Dec 1) comes before the result.
    const spotlight = page.getByRole('dialog', { name: 'Alphabet Finale' });
    await expect(spotlight).toBeVisible({ timeout: 130_000 });
    await expect(spotlight.getByText('Alphabet complete', { exact: true })).toBeVisible();
    await expect(spotlight.getByText(/^26 letters in \d+:\d\d · none skipped$/)).toBeVisible();
    await expect(spotlight.locator('.achievement-medal svg')).toBeVisible();
    await expect(spotlight.getByRole('button', { name: 'Continue' })).toBeFocused();
    await spotlight.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Finale result' })).toBeFocused();
    await expect(page.getByRole('status')).toHaveText(/^26 of 26 letters signed, 0 skipped, in \d+:\d\d — no cue cards$/);
    await expect(page.getByText('Alphabet complete! First clear bonus: 20 Barya.')).toBeVisible();
    await expect(page.getByText(/^New best time with no cue cards: \d+:\d\d$/)).toBeVisible();
    const record = await saved(page);
    expect(record.barya).toBe(26 + 20);
    expect(record.alphabetRun.done).toBe(true);
    expect(record.alphabetRun.bestMs).toBeGreaterThan(0);
    expect(record.signs['alphabet-z'].m).toBe(1); // a camera answer

    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Alphabet Finale')).toBeFocused();
    const card = page.getByRole('article', { name: 'Alphabet Finale' });
    await expect(card).toContainText('Alphabet complete');
    await expect(card.getByText(/^Best \(no cue cards\): \d+:\d\d$/)).toBeVisible();
    await page.goto('/');
    await expect(page.getByText('Completed — alphabet complete')).toBeVisible(); // its stop on the home path
  });
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`Alphabet Finale by keyboard only (${theme}): open, no cue cards, camera, skip, Escape back to Games`, async ({ page }) => {
    await injectLandmarks(page, hold('A'));
    await openOn(page, '/');
    if (theme === 'high-contrast') {
      await tabTo(page, button(page, 'High contrast'));
      await page.keyboard.press('Enter');
    }
    await tabTo(page, button(page, 'Open Alphabet Finale'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Alphabet Finale', level: 2 })).toBeFocused();
    await tabTo(page, page.getByLabel('No cue cards'));
    await page.keyboard.press('Space');
    await expect(page.getByLabel('No cue cards')).toBeChecked();
    await tabTo(page, button(page, 'Enable camera'));
    await page.keyboard.press('Enter');
    await expect(position(page, 2, 'B')).toBeVisible({ timeout: 10_000 });
    await tabTo(page, button(page, 'Skip letter'));
    await page.keyboard.press('Enter');
    await expect(position(page, 3, 'C')).toBeVisible();
    await expect(button(page, 'Skip letter')).toBeFocused(); // focus stays on the button used
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Alphabet Finale')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  });
}
