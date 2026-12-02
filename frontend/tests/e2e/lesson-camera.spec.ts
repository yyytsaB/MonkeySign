import { expect, test, type Page, enableCamera, answerCameraOfferMyself } from './support/fixtures';
import { detected, stub, stubCamera } from './support/cameraStubs';
import { injectLandmarks, type Frame } from './support/practiceFixtures';
import { askedSign, askedWord, cont, finishLesson, kindOf, LESSON_DONE, prompt, signs, skipIntros, solve, start, status, tilesOf } from './support/lessonSteps';

const LESSON_URL = '/?module=alphabet-a-m';
const tryIt = (page: Page) => page.getByRole('button', { name: 'Try it', exact: true });
const enable = (page: Page) => page.getByRole('button', { name: 'Enable camera', exact: true });
const showMe = (page: Page) => page.getByRole('button', { name: 'Show me', exact: true });
const cameraCheck = (page: Page) => page.getByRole('heading', { name: 'Camera check', exact: true });
const cameraStatus = (page: Page) => page.locator('#camera-status');
const TRY_DONE = 'Matched — practice only, not scored (prototype target)';

/** The shipped target frame of the sign with this English meaning (an unreviewed prototype capture). */
const targetOf = (englishMeaning: string) =>
  (signs.find((s) => s.englishMeaning === englishMeaning) as unknown as { targetPose: { frame: Frame } }).targetPose.frame;

let clock = 0;
/**
 * Feeds the DEV fixture tracker `count` 80ms-spaced READY observations of `frame`. Lessons hold for 1.2s
 * (16 observations); the Practice view's 400ms hold (6) is too short there.
 */
const holdLive = (page: Page, frame: Frame, count = 16) =>
  page.evaluate(
    (records) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...records),
    Array.from({ length: count }, () => ({
      timestampMs: (clock += 80),
      inferenceMs: 20,
      frame,
      handedness: 'RIGHT',
      luminance: { meanLuminance: 0.6 },
    })),
  );

test.describe('camera in lessons', () => {
  test('Try it checks an intro sign, unscored; permission is asked once; leaving the lesson stops the camera', async ({
    page,
  }) => {
    await stubCamera(page, { results: detected('Right', 24) }); // Letter A, held still for over 1.2s
    await answerCameraOfferMyself(page);
    await page.goto(LESSON_URL);
    await start(page, 1).click();
    await page.getByRole('button', { name: 'Decide later', exact: true }).click(); // the start offer, put off
    await tryIt(page).click();
    await expect(cameraCheck(page)).toBeFocused();
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    const consent = page.getByRole('dialog', { name: 'Turn on the camera?' });
    await expect(consent.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    expect((await stub(page)).gumCalls).toHaveLength(0); // nothing before the explicit click
    await consent.getByRole('button', { name: 'Use the camera', exact: true }).click();
    await expect(cameraStatus(page)).toHaveText(TRY_DONE);
    await expect(status(page)).toHaveText(''); // practice only: the lesson score is untouched

    await cont(page).click(); // Letter B: the camera is still on, so Try it goes straight to the check
    await tryIt(page).click();
    await expect(enable(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    const s = await stub(page);
    expect(s.gumCalls).toHaveLength(1);
    expect(s.liveTracks).toBe(1);

    await page.keyboard.press('Escape');
    await expect(start(page, 1)).toBeFocused();
    expect((await stub(page)).liveTracks).toBe(0);
  });

  test('sign it is scored by a camera match from memory; Show me reveals the reference and is counted', async ({ page }) => {
    await injectLandmarks(page, []); // frames are pushed once the asked letter is known
    await page.goto(LESSON_URL);
    await start(page, 1).click();
    await skipIntros(page, 5);
    while ((await kindOf(page)) !== 'SIGN') await solve(page);

    const first = await askedSign(page);
    await expect(prompt(page)).toHaveText(`Sign “${first.englishMeaning}”`);
    await expect(page.getByRole('img', { name: `Reference photo for ${first.englishMeaning}` })).toHaveCount(0); // from memory
    await enableCamera(page);
    await showMe(page).click();
    await expect(page.getByRole('img', { name: `Reference photo for ${first.englishMeaning}` })).toBeVisible();
    await expect(showMe(page)).toHaveCount(0);
    // A brief match (0.4s, e.g. a hand passing through the shape) does not count in a lesson.
    await holdLive(page, targetOf(first.englishMeaning), 6);
    await page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);
    await page.waitForTimeout(200); // let the last frame's result render
    await expect(status(page)).toHaveText('');
    await expect(page.getByText(/^Hold progress: [1-4]\d%$/)).toBeVisible();
    await holdLive(page, targetOf(first.englishMeaning), 10); // held on to 1.2s
    await expect(status(page)).toHaveText('Correct — camera match (prototype target)');
    await expect(cont(page)).toBeFocused();
    await cont(page).click();

    const second = await askedSign(page);
    await expect(enable(page)).toHaveCount(0); // the camera carried over
    await holdLive(page, targetOf(second.englishMeaning));
    await expect(status(page)).toHaveText('Correct — camera match (prototype target)');
    await cont(page).click();
    await expect(status(page)).toHaveText(LESSON_DONE(1, 13, 13, '; 2 signed to the camera; Show me used on 1 sign'));
  });

  test('a phrase intro offers a self-check Try it that never scores and never asks for the camera', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto('/?module=common-phrases');
    await start(page, 1).click();
    await cont(page).click(); // past Thank You (a two-hand camera sign) to Sorry, a self-check phrase
    await expect(page.getByRole('heading', { name: 'SORRY', exact: true })).toBeVisible();
    await tryIt(page).click();
    await expect(page.getByRole('heading', { name: 'Self-check', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'I practiced this reference', exact: true }).click();
    await expect(cameraStatus(page)).toHaveText('Self-check — self-reported, not scored');
    await expect(enable(page)).toHaveCount(0);
    expect((await stub(page)).gumCalls).toHaveLength(0);
  });

  test('the bonus round can be spelled letter by letter with the camera', async ({ page }) => {
    test.setTimeout(180_000); // three full lessons first
    await injectLandmarks(page, []); // frames are pushed once each letter is asked
    await page.goto(LESSON_URL);
    for (const n of [1, 2, 3]) await finishLesson(page, n);
    await page.getByRole('button', { name: 'Start Bonus round', exact: true }).click();
    const word = await askedWord(page);
    await page.getByRole('button', { name: 'Spell with the camera', exact: true }).click();
    // The camera spells: the tiles hide, a link brings them back, and the word shows as slots (user audit, Nov 29).
    await expect(tilesOf(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Use the tiles instead', exact: true })).toBeVisible();
    await expect(page.locator('.letter-slots li')).toHaveCount(word.length);
    await enableCamera(page);
    for (const [i, letter] of [...word].entries()) {
      await holdLive(page, targetOf(`Letter ${letter}`));
      await expect(status(page)).toHaveText(i < word.length - 1 ? `Spelled: ${word.slice(0, i + 1)}` : `Correct — ${word} spelled`);
      await expect(page.locator('.letter-slots .is-done')).toHaveCount(i + 1);
    }
    await cont(page).click();
    await expect(enable(page)).toHaveCount(0); // the camera carries on to the next word
    await expect(page.getByRole('button', { name: 'Spell with the camera', exact: true })).toHaveCount(0);
  });

  test('the mascot adds a line to the camera advice, which stays written', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto(LESSON_URL);
    await start(page, 1).click();
    await skipIntros(page, 5);
    while ((await kindOf(page)) !== 'SIGN') await solve(page);
    await enableCamera(page);
    const first = await askedSign(page);
    await page.evaluate(
      (frame) =>
        (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push({
          timestampMs: (Date.now() % 1e6) + 1e6,
          inferenceMs: 20,
          frame,
          handedness: 'RIGHT',
          luminance: { meanLuminance: 0.02 },
        }),
      targetOf(first.englishMeaning),
    );
    await expect(cameraStatus(page)).toHaveText('Move to a brighter area.'); // the written tip stays
    // One Mon voice per screen (user audit, Nov 29): his camera line is his speech bubble on the bottom bar.
    await expect(page.locator('.step-actions .mascot-line')).toHaveText('Mascot: Pabuksan naman ng ilaw mo.');
    await expect(page.locator('.lesson-camera .mascot-line')).toHaveCount(0);
  });

  test('the mascot only says the handshape does not match after a few seconds of trying', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto(LESSON_URL);
    await start(page, 1).click();
    await skipIntros(page, 5);
    while ((await kindOf(page)) !== 'SIGN') await solve(page);
    await enableCamera(page);
    await holdLive(page, targetOf('Letter L'), 3); // a clear hand, but not a letter of this lesson
    await page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);
    const mascot = page.locator('.step-actions .mascot-line');
    await expect(mascot).toBeEmpty(); // still forming the sign: no teasing yet
    await expect(mascot).toHaveText("Mascot: Mali, FSL ba 'yan o gang gang ka lang?", { timeout: 5000 }); // after 3s
  });
});
