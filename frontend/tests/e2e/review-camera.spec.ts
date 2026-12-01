import { answerCameraOfferMyself, expect, test, type Page, enableCamera } from './support/fixtures';
import { GREETING_SAMPLES } from '../../src/domain/pose/greetingSamples.testdata';
import type { RawLandmarkFrame } from '../../src/domain/content/catalog.types';
import { stub, stubCamera } from './support/cameraStubs';
import { answer, askedSign, cont, kindOf, prompt, signs, status } from './support/lessonSteps';
import { injectLandmarks, setVisibility, type Frame } from './support/practiceFixtures';
import { seedMathRandom } from './support/seededRandom';
import { letterFrames } from './support/letterSigning';

// Daily Review "sign it": about half of the camera-scorable signs are signed from memory; card pick without a camera.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The camera's state once the offer (a dialog) is answered: a small pill. */
const choice = (page: Page) => page.getByRole('region', { name: 'Camera for this review' });
const offer = (page: Page) => page.getByRole('dialog', { name: 'Use the camera in this review?' });
const signItPrompt = (page: Page) => prompt(page).filter({ hasText: /^Sign “/ });
const targetOf = (meaning: string) =>
  (signs.find((s) => s.englishMeaning === meaning) as unknown as { targetPose: { frame: Frame } }).targetPose.frame;

/** Ten letters met in lessons, each due today (mastery 0). */
async function seedTenLetters(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-23T09:00:00'));
  const letters = signs.filter((s) => s.id.startsWith('alphabet-')).slice(0, 10).map((s) => s.id);
  const record = {
    v: 1,
    lessons: { 'alphabet-a-m': [1, 2] },
    cleared: [],
    signs: Object.fromEntries(letters.map((id) => [id, { m: 0, seen: '2026-11-22', due: '2026-11-23' }])),
    streak: { current: 1, best: 1, last: '2026-11-22' },
    speedrunBest: { timed: 0, relaxed: 0 },
  };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
}

test.describe('Daily Review with the camera', () => {
  test.beforeEach(({ page }) => answerCameraOfferMyself(page));

  test('behind the camera offer: Mon, how many signs are due, and the steps to come (Neon pass 4)', async ({ page }) => {
    await seedTenLetters(page);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await expect(offer(page)).toBeVisible();
    await expect(page.getByText('10 signs due today', { exact: true })).toBeVisible();
    await expect(page.getByText('Handa ka na?')).toBeVisible();
    await button(page, 'Continue without the camera').click();
    await expect(page.getByText('10 signs due today', { exact: true })).toHaveCount(0); // the first question takes its place
    await expect(page.getByText('Question 1 of 10', { exact: true })).toBeVisible();
  });

  test('without the camera every question is a card pick, "sign it" included', async ({ page }) => {
    await seedTenLetters(page);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await expect(offer(page)).toBeVisible();
    await button(page, 'Continue without the camera').click();
    await expect(choice(page)).toContainText('Camera off for this visit.');
    for (let n = 1; n <= 10; n++) {
      await expect(page.getByText(`Question ${n} of 10`, { exact: true })).toBeVisible();
      await expect(signItPrompt(page)).toHaveCount(0);
      await answer(page, true);
      await cont(page).click();
    }
    await expect(status(page)).toHaveText('10 of 10 correct — prototype review, not a verified FSL result');
  });

  test('with the camera: a "sign it" question is answered by signing; "No camera? Pick instead" falls back', async ({ page }) => {
    await seedTenLetters(page);
    await injectLandmarks(page, []);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    await expect(choice(page)).toHaveCount(0);
    while ((await signItPrompt(page).count()) === 0) {
      await answer(page, true);
      await cont(page).click();
    }
    const meaning = /“(.+)”/.exec((await prompt(page).textContent()) ?? '')![1];
    await expect(button(page, 'Enable camera')).toHaveCount(0); // started once, at the start
    let t = 0;
    // Held still, or with its movement when the review asks a J (letters A to J are seeded; no fixed seed here).
    await page.evaluate(
      (records) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...records),
      letterFrames(meaning.replace(/^Letter /, ''), targetOf(meaning), 24).map((frame) => ({ timestampMs: (t += 80), inferenceMs: 20, frame, handedness: 'RIGHT', luminance: { meanLuminance: 0.6 } })),
    );
    await expect(status(page)).toHaveText('Correct');
    await cont(page).click();
    while ((await signItPrompt(page).count()) === 0) {
      await answer(page, true);
      await cont(page).click();
    }
    await button(page, 'No camera? Pick instead').click();
    await expect(prompt(page)).toHaveText(/^Which picture shows “/);
    await expect(prompt(page)).toBeFocused();
    await answer(page, true);
    await expect(status(page)).toHaveText('Correct');
  });

  // --- Slice 8: the rest of the camera path -------------------------------------------------------------------
  const HELLO = GREETING_SAMPLES.hello[0];
  type AnyFrame = Frame | RawLandmarkFrame;
  const seen = (frame: AnyFrame, t: number) => ({ timestampMs: t, inferenceMs: 20, frame, handedness: 'RIGHT', luminance: { meanLuminance: 0.6 } });
  const feed = (page: Page, records: unknown[]) =>
    page.evaluate((r) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...r), records);
  const drained = (page: Page) =>
    page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);
  const hold = (frame: AnyFrame, count: number, from = 0) => Array.from({ length: count }, (_, i) => seen(frame, from + (i + 1) * 80));
  const toSignIt = async (page: Page) => {
    while ((await signItPrompt(page).count()) === 0) {
      await answer(page, true);
      await cont(page).click();
    }
    return /“(.+)”/.exec((await prompt(page).textContent()) ?? '')![1];
  };

  test('a wrong sign to the camera is not accepted: no Correct, the same question stays, then the right sign counts', async ({ page }) => {
    await seedTenLetters(page);
    await seedMathRandom(page, 1);
    await injectLandmarks(page, []);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    const meaning = await toSignIt(page);
    const wrong = meaning === 'Letter B' ? 'Letter F' : 'Letter B';
    await feed(page, hold(targetOf(wrong), 24));
    await drained(page);
    await expect(status(page)).not.toHaveText('Correct');
    await expect(signItPrompt(page)).toHaveText(`Sign “${meaning}”`);
    await feed(page, hold(targetOf(meaning), 24, 5_000));
    await expect(status(page)).toHaveText('Correct');
  });

  test('a scenario answered by Hello can be signed to the camera from the Daily Review', async ({ page }) => {
    const record = {
      v: 1,
      lessons: { 'everyday-greetings': [1] },
      cleared: [],
      signs: { hello: { m: 0, seen: '2026-11-22', due: '2026-11-23' } },
      streak: { current: 1, best: 1, last: '2026-11-22' },
      speedrunBest: { timed: 0, relaxed: 0 },
    };
    await page.clock.setFixedTime(new Date('2026-11-23T09:00:00'));
    await page.addInitScript((r) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('handson.progress', JSON.stringify(r));
      }
    }, record);
    await seedMathRandom(page, 4 /* this seed asks Hello as a scenario first */);
    await injectLandmarks(page, []);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    await expect(prompt(page)).toBeVisible();
    expect(await kindOf(page)).toBe('SITUATION'); // this seed asks Hello as a scenario
    expect((await askedSign(page)).id).toBe('hello');
    await button(page, 'Or sign it to the camera').click();
    await expect(page.getByRole('heading', { name: 'Camera check', exact: true })).toBeVisible(); // the camera panel has rendered
    if ((await button(page, 'Enable camera').count()) > 0) await enableCamera(page);
    const start = HELLO.start;
    const blend = (k: number): RawLandmarkFrame => ({ ...start, landmarks: start.landmarks.map((p, i) => ({ x: p.x + (HELLO.end.landmarks[i].x - p.x) * k, y: p.y + (HELLO.end.landmarks[i].y - p.y) * k, z: p.z })) });
    await feed(page, [...hold(start, 6), ...[1, 2, 3, 4, 5, 6].map((k, i) => seen(blend(k / 6), 560 + i * 80)), seen(HELLO.end, 1_040), seen(HELLO.end, 1_120)]);
    await expect(status(page)).toHaveText('Correct');
  });

  test('a camera that cannot start falls back to card picks with a note, and can be turned on again', async ({ page }) => {
    await seedTenLetters(page);
    await stubCamera(page, { gum: 'deny' });
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    await expect(choice(page)).toContainText('Camera permission was denied. Allow camera access for this site and try again, or carry on without it.');
    await expect(button(page, 'Turn camera on')).toBeVisible();
    for (let n = 1; n <= 3; n++) {
      await expect(page.getByText(`Question ${n} of 10`, { exact: true })).toBeVisible();
      await expect(signItPrompt(page)).toHaveCount(0); // every "sign it" is a picture pick now
      await answer(page, true);
      await cont(page).click();
    }
  });

  test('hiding the page pauses the review camera; coming back needs Enable camera (by design)', async ({ page }) => {
    await seedTenLetters(page);
    await seedMathRandom(page, 1);
    await injectLandmarks(page, []);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    const meaning = await toSignIt(page);
    await setVisibility(page, 'hidden');
    await expect(page.getByText('Camera paused. Select Enable camera to continue.')).toBeVisible();
    await setVisibility(page, 'visible');
    await expect(page.getByText('Camera paused. Select Enable camera to continue.')).toBeVisible(); // it never restarts by itself
    await expect(status(page)).not.toHaveText('Correct');
    await enableCamera(page);
    await feed(page, hold(targetOf(meaning), 24));
    await expect(status(page)).toHaveText('Correct');
  });

  test('Escape stops the camera (no live track, model closed) and focus returns to Start Daily Review', async ({ page }) => {
    await seedTenLetters(page);
    await stubCamera(page, {});
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    await expect.poll(async () => (await stub(page)).liveTracks).toBe(1);
    // The camera start has finished and holds the model (the notice's warm-up alone already counts one built).
    await expect(button(page, 'Starting camera…')).toHaveCount(0);
    expect((await stub(page)).modelsCreated).toBe(1);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Start Daily Review')).toBeFocused();
    await expect.poll(async () => (await stub(page)).liveTracks).toBe(0);
    await expect.poll(async () => (await stub(page)).closed).toBe(1); // the model is closed too
  });

  test('finishing the review leaves no camera running', async ({ page }) => {
    await seedTenLetters(page);
    await stubCamera(page, {});
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    await expect.poll(async () => (await stub(page)).liveTracks).toBe(1);
    for (let n = 1; n <= 10; n++) {
      await expect(prompt(page)).toBeVisible();
      if ((await signItPrompt(page).count()) > 0) await button(page, 'No camera? Pick instead').click();
      await answer(page, true);
      await cont(page).click();
    }
    await expect(status(page)).toHaveText('10 of 10 correct — prototype review, not a verified FSL result');
    await expect.poll(async () => (await stub(page)).liveTracks).toBe(0);
    await expect.poll(async () => (await stub(page)).closed).toBe(1);
  });
});
