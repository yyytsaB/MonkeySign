import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';
import { stub, stubCamera } from './support/cameraStubs';
import { injectLandmarks } from './support/practiceFixtures';
import { cont, prompt, solve, start, status } from './support/lessonSteps';

// The camera is offered once at the start of a lesson, in a dialog with the privacy notice (the design, Nov 29);
// "without the camera" is remembered for this visit only, and "Decide later" leaves the choice open.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const offer = (page: Page) => page.getByRole('dialog', { name: 'Use the camera in this lesson?' });
/** The camera's state once the offer is answered or put off: a pill in the lesson's top bar. */
const choice = (page: Page) => page.getByRole('region', { name: 'Camera for this lesson' });
const tryIt = (page: Page) => button(page, 'Try it');

async function finishOpenLesson(page: Page) {
  while (!/ complete — /.test((await status(page).textContent()) ?? '')) {
    if ((await prompt(page).count()) === 0) await cont(page).click();
    else await solve(page);
  }
}

test.describe('camera choice at the start of a lesson', () => {
  test.beforeEach(({ page }) => answerCameraOfferMyself(page));

  test('offers the camera before the first step, with the privacy notice, and asks for nothing until a click', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await expect(offer(page)).toBeVisible();
    await expect(offer(page).getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await expect(offer(page).getByText('Sa browser na ito lamang pinoproseso ang kamera.', { exact: false })).toBeVisible();
    await expect(button(page, 'Use the camera')).toBeFocused();
    await expect(button(page, 'Continue without the camera')).toBeVisible();
    await expect(button(page, 'Decide later')).toBeVisible();
    await expect(page.getByText('Step 1 of 18', { exact: true })).toBeVisible(); // the lesson waits behind the dialog
    expect((await stub(page)).gumCalls).toHaveLength(0);
  });

  test('without the camera: no Try it, "sign it" becomes a picture pick, and the choice holds for the next lesson', async ({ page }) => {
    // Records any "Sign …" prompt shown even for one frame: without the camera it must never appear (no flash).
    await page.addInitScript(() => {
      const seen: string[] = ((window as unknown as { __signPrompts: string[] }).__signPrompts = []);
      new MutationObserver(() => {
        const text = document.getElementById('exercise-prompt')?.textContent ?? '';
        if (text.startsWith('Sign “')) seen.push(text);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await button(page, 'Continue without the camera').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeFocused();
    await expect(offer(page)).toHaveCount(0);
    await expect(choice(page)).toContainText('Camera off for this visit.');
    await expect(button(page, 'Turn camera on')).toBeVisible();
    await expect(tryIt(page)).toHaveCount(0);
    await finishOpenLesson(page);
    await expect(status(page)).toHaveText(/; 2 by card pick instead of the camera/);
    expect(await page.evaluate(() => (window as unknown as { __signPrompts: string[] }).__signPrompts)).toEqual([]);
    await button(page, 'Back to lessons').click();
    await start(page, 2).click();
    await expect(choice(page)).toContainText('Camera off for this visit.');
    await expect(offer(page)).toHaveCount(0); // not asked again this visit
  });

  test('Use the camera at the start: permission is asked once and Try it checks straight away', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await button(page, 'Use the camera').click();
    await expect(offer(page)).toHaveCount(0);
    await expect(choice(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeFocused();
    await tryIt(page).click();
    await expect(page.getByRole('heading', { name: 'Camera check', exact: true })).toBeFocused();
    await expect(button(page, 'Enable camera')).toHaveCount(0);
    expect((await stub(page)).gumCalls).toHaveLength(1);
  });

  test('the camera stays on from sign to sign: a later camera step needs no second Enable (Everyday Greetings)', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await button(page, 'Use the camera').click();
    await cont(page).click(); // Hello -> Good Morning
    await cont(page).click(); // Good Morning -> Goodbye (a camera sign since Dec 4: the wave)
    await tryIt(page).click();
    await expect(page.getByRole('heading', { name: 'Camera check', exact: true })).toBeAttached();
    await expect(button(page, 'Enable camera')).toHaveCount(0);
    await button(page, 'Back').click(); // back to Good Morning
    await tryIt(page).click();
    await expect(page.getByRole('heading', { name: 'Camera check', exact: true })).toBeVisible();
    await expect(button(page, 'Enable camera')).toHaveCount(0);
    expect((await stub(page)).gumCalls).toHaveLength(1);
  });

  test('changing your mind mid-lesson: Turn camera on brings Try it back', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await button(page, 'Continue without the camera').click();
    await cont(page).click();
    await button(page, 'Turn camera on').click();
    await expect(choice(page)).toHaveCount(0);
    await tryIt(page).click();
    await expect(page.getByRole('heading', { name: 'Camera check', exact: true })).toBeFocused();
    await expect(button(page, 'Enable camera')).toHaveCount(0);
  });

  test('a camera that cannot start falls back to no camera, with a note, and can be tried again', async ({ page }) => {
    await stubCamera(page, { gum: 'deny' });
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await button(page, 'Use the camera').click();
    await expect(choice(page)).toContainText('Camera permission was denied. Allow camera access for this site and try again, or carry on without it.');
    await expect(button(page, 'Turn camera on')).toBeVisible();
    await expect(tryIt(page)).toHaveCount(0);
  });

  test('Decide later (or Escape) closes the dialog without choosing: Try it stays, the lesson stays open', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await button(page, 'Decide later').click();
    await expect(offer(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeFocused();
    await expect(choice(page)).toContainText('Camera not on yet.');
    await expect(tryIt(page)).toBeVisible(); // the camera is still offered step by step, with its own notice
    expect((await stub(page)).gumCalls).toHaveLength(0);

    await button(page, 'Back to lessons').click();
    await start(page, 1).click();
    await expect(offer(page)).toBeVisible(); // put off, not answered: asked again next lesson
    await page.keyboard.press('Escape');
    await expect(offer(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeVisible(); // Escape answered the dialog only
    await expect(tryIt(page)).toBeVisible();
  });
});
