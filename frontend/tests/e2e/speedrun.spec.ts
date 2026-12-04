import { answerCameraOfferMyself, expect, test, type Page, enableCamera, speedrunCameraOffer } from './support/fixtures';
import { signs, tileFor, tilesOf, status } from './support/lessonSteps';
import { letterFrames } from './support/letterSigning';
import { injectLandmarks, type Frame } from './support/practiceFixtures';
import { seedMathRandom } from './support/seededRandom';

// The Speedrun's clock is driven with Playwright's fake clock: no real 60 s waits.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const word = async (page: Page) => /“(.+)”/.exec((await page.locator('#speedrun-word').textContent()) ?? '')![1];
const timeLeft = (page: Page) => page.getByText(/^Time left: /);
const targetOf = (letter: string) =>
  (signs.find((s) => s.englishMeaning === `Letter ${letter}`) as unknown as { targetPose: { frame: Frame } }).targetPose.frame;

async function openSpeedrun(page: Page) {
  await answerCameraOfferMyself(page); // the camera offer before each first run is answered by startRun
  await page.clock.install({ time: new Date('2026-11-22T08:00:00') });
  await page.goto('/');
  await button(page, 'Open Fingerspell Speedrun').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Fingerspell Speedrun' })).toBeFocused();
}

/** Start Speedrun, then the camera offer before the clock: the picture tiles, or the camera. */
async function startRun(page: Page, by: 'tiles' | 'camera' = 'tiles') {
  await button(page, 'Start Speedrun').click();
  const offer = speedrunCameraOffer(page);
  await offer.getByRole('button', { name: by === 'camera' ? 'Use the camera' : 'Continue without the camera', exact: true }).click();
  await expect(offer).toHaveCount(0);
}

test.describe('Fingerspell Speedrun', () => {
  test('Start asks about the camera first and the clock waits for the answer; Cancel keeps the setup; Play again asks no more', async ({ page }) => {
    await openSpeedrun(page);
    await button(page, 'Start Speedrun').click();
    const offer = speedrunCameraOffer(page);
    await expect(offer).toBeVisible();
    await expect(offer.getByText('The clock starts after you choose.', { exact: false })).toBeVisible();
    await expect(offer.getByRole('group', { name: 'Which hand do you sign with?' })).toBeVisible();
    await expect(offer.getByRole('button', { name: 'Use the camera', exact: true })).toBeFocused();
    await page.clock.runFor(10_000); // reading the question costs no time
    await offer.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(offer).toHaveCount(0);
    await expect(button(page, 'Start Speedrun')).toBeVisible();
    await expect(timeLeft(page)).toHaveCount(0);

    await button(page, 'Start Speedrun').click();
    await page.clock.runFor(10_000);
    await offer.getByRole('button', { name: 'Continue without the camera', exact: true }).click();
    await expect(timeLeft(page)).toHaveText('Time left: 60 s');
    await expect(page.locator('#speedrun-word')).toBeFocused();
    await expect(tilesOf(page).first()).toBeVisible();
    await page.clock.runFor(61_000);
    await button(page, 'Play again').click();
    await expect(offer).toHaveCount(0);
    await expect(timeLeft(page)).toHaveText('Time left: 60 s');
    await expect(tilesOf(page).first()).toBeVisible();
  });

  test('spells by picture tiles: the right letter advances, a wrong one says so, words move on', async ({ page }) => {
    await openSpeedrun(page);
    await startRun(page);
    await expect(timeLeft(page)).toHaveText('Time left: 60 s');
    const first = await word(page);
    await tilesOf(page).filter({ hasNot: page.getByRole('img', { name: new RegExp(`of Letter ${first[0]}\\b`) }) }).first().click();
    await expect(status(page)).toHaveText('Not the next letter — try again');
    for (const letter of first) await tileFor(page, letter).click();
    await expect(status(page)).toHaveText('Correct');
    await expect(page.locator('#speedrun-word')).toBeFocused(); // a new word: focus moves to it, never lost
    await expect(page.getByText(`Letters signed: ${first.length}`, { exact: false })).toBeVisible();
    await expect(page.locator('#speedrun-word')).not.toHaveText(`Fingerspell “${first}”`);
  });

  test('time-up ends the run with a rank and the prototype label; Play again and Escape work', async ({ page }) => {
    await openSpeedrun(page);
    await startRun(page);
    const first = await word(page);
    await tileFor(page, first[0]).click();
    await page.clock.runFor(30_000);
    await expect(timeLeft(page)).toHaveText('Time left: 30 s');
    await page.clock.runFor(31_000);
    await expect(page.getByRole('heading', { level: 3, name: 'Speedrun result' })).toBeFocused();
    await expect(status(page)).toHaveText('1 letter signed, 0 words — Baguhan (prototype run, draft word list, not a verified FSL result)');
    await expect(tilesOf(page)).toHaveCount(0);
    await expect(page.getByText('Your best on this device: 1 letter — new best!', { exact: true })).toBeVisible();
    await button(page, 'Play again').click();
    await expect(timeLeft(page)).toHaveText('Time left: 60 s');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Fingerspell Speedrun')).toBeFocused();
  });

  test('Relaxed timing gives 2 minutes and says so in the result', async ({ page }) => {
    await openSpeedrun(page);
    await page.getByLabel('Relaxed timing (2 minutes)').check();
    await startRun(page);
    await expect(timeLeft(page)).toHaveText('Time left: 120 s');
    await page.clock.runFor(121_000);
    await expect(status(page)).toHaveText(/ — Baguhan \(relaxed timing\) \(prototype run/);
  });

  /** Signs the word's first letter to the camera: held still, or with its movement for J and Z. */
  async function signFirstLetter(page: Page, letter: string, fromMs = 0) {
    let t = fromMs;
    await page.evaluate(
      (records) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...records),
      letterFrames(letter, targetOf(letter), 20).map((frame) => ({ timestampMs: (t += 80), inferenceMs: 20, frame, handedness: 'RIGHT', luminance: { meanLuminance: 0.6 } })),
    );
  }

  test('by camera, chosen at the start: no tiles, the clock waits until the camera sees a ready hand, then a signed letter counts', async ({ page }) => {
    await injectLandmarks(page, []);
    await openSpeedrun(page);
    await startRun(page, 'camera');
    const first = await word(page);
    await expect(tilesOf(page)).toHaveCount(0);
    await expect(button(page, 'Enable camera')).toHaveCount(0); // already on: asked once, before the run
    await page.clock.runFor(10_000); // no hand seen yet: paused
    await expect(timeLeft(page)).toHaveText('Time left: 60 s — paused until the camera sees your hand');
    await signFirstLetter(page, first[0]);
    await page.clock.runFor(3_000);
    await expect(status(page)).toHaveText('Correct');
    await expect(page.getByText(/Letters signed: 1$/)).toBeVisible();
  });

  test('by camera: a J is signed with its movement (a word starting with J, seed 7: JOWA)', async ({ page }) => {
    await injectLandmarks(page, []);
    await seedMathRandom(page, 7);
    await openSpeedrun(page);
    await startRun(page, 'camera');
    await expect(page.locator('#speedrun-word')).toHaveText('Fingerspell “JOWA”');
    await signFirstLetter(page, 'J');
    await page.clock.runFor(3_000);
    await expect(status(page)).toHaveText('Correct');
    await expect(page.getByText(/Letters signed: 1$/)).toBeVisible();
  });

  test('by camera: a word that starts with the letter the last one ended on is checked afresh (seed 10: PETMALU, UMAY)', async ({ page }) => {
    await injectLandmarks(page, []);
    await seedMathRandom(page, 10);
    await openSpeedrun(page);
    await startRun(page); // the tiles first, then the camera mid-run
    await expect(page.locator('#speedrun-word')).toHaveText('Fingerspell “PETMALU”');
    for (const letter of 'PETMAL') await tileFor(page, letter).click();
    await button(page, 'Spell with the camera').click();
    await enableCamera(page);
    await signFirstLetter(page, 'U'); // PETMALU's last letter
    await page.clock.runFor(3_000);
    await expect(page.locator('#speedrun-word')).toHaveText('Fingerspell “UMAY”');
    await expect(page.getByText(/Letters signed: 7$/)).toBeVisible();
    await signFirstLetter(page, 'U', 2_000); // UMAY's first letter: the same sign, asked again
    await page.clock.runFor(3_000);
    await expect(page.getByText(/Letters signed: 8$/)).toBeVisible();
    await expect(page.getByText('Spelled so far: U ·', { exact: false })).toBeVisible();
  });

  test('in camera mode the tiles are hidden (the paused clock cannot be gamed); "Use the tiles instead" brings them back', async ({ page }) => {
    await injectLandmarks(page, []);
    await openSpeedrun(page);
    await startRun(page, 'camera');
    await expect(tilesOf(page)).toHaveCount(0);
    await expect(timeLeft(page)).toHaveText(/paused until the camera sees your hand/);
    await button(page, 'Use the tiles instead').click();
    await expect(tilesOf(page).first()).toBeVisible();
    await page.clock.runFor(10_000);
    await expect(timeLeft(page)).toHaveText('Time left: 50 s');
  });

  // Saved bests: timed 5 letters, relaxed 3. The streak is seeded as active today, so no new-day Barya mix in.
  async function openWithBests(page: Page) {
    const record = {
      v: 1,
      lessons: {},
      cleared: [],
      signs: {},
      streak: { current: 1, best: 1, last: '2026-11-22' },
      speedrunBest: { timed: 5, relaxed: 3 },
      barya: 0,
      items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    };
    await page.addInitScript((r) => localStorage.setItem('handson.progress', JSON.stringify(r)), record);
    await seedMathRandom(page, 1); // the same words every run
    await openSpeedrun(page);
  }
  /** Spells `count` letters with the picture tiles, across words if needed. */
  async function spell(page: Page, count: number) {
    let done = 0;
    while (done < count) {
      const w = await word(page);
      for (const letter of w) {
        if (done === count) return;
        await tileFor(page, letter).click();
        done++;
      }
      if (done < count) await expect(page.locator('#speedrun-word')).not.toHaveText(`Fingerspell “${w}”`);
    }
  }
  const record = async (page: Page) => JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!);

  test('a timed run below the best is not a new best: the best stays, 1 Barya a letter', async ({ page }) => {
    await openWithBests(page);
    await startRun(page);
    await spell(page, 2);
    await page.clock.runFor(61_000);
    await expect(status(page)).toHaveText(/^2 letters signed, /);
    await expect(page.getByText('Your best on this device: 5 letters', { exact: true })).toBeVisible();
    await expect(page.getByText(/new best/)).toHaveCount(0);
    expect(await record(page)).toMatchObject({ speedrunBest: { timed: 5, relaxed: 3 }, barya: 2 });
  });

  test('Relaxed timing keeps its own best, labelled, and pays half the Barya', async ({ page }) => {
    await openWithBests(page);
    await page.getByLabel('Relaxed timing (2 minutes)').check();
    await startRun(page);
    await spell(page, 2); // below the relaxed best of 3
    await page.clock.runFor(121_000);
    await expect(status(page)).toHaveText(/ \(relaxed timing\) \(prototype run/);
    await expect(page.getByText('Your best (relaxed timing) on this device: 3 letters', { exact: true })).toBeVisible();
    await expect(page.getByText(/new best/)).toHaveCount(0);
    expect(await record(page)).toMatchObject({ speedrunBest: { timed: 5, relaxed: 3 }, barya: 1 }); // 2 letters, halved
    await button(page, 'Play again').click();
    await spell(page, 4); // beats the relaxed best of 3; the timed best of 5 is untouched
    await page.clock.runFor(121_000);
    await expect(page.getByText('Your best (relaxed timing) on this device: 4 letters — new best!', { exact: true })).toBeVisible();
    expect(await record(page)).toMatchObject({ speedrunBest: { timed: 5, relaxed: 4 }, barya: 3 }); // + 4 letters halved = 2
  });
});
