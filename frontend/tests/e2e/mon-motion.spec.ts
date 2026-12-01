import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';
import { answer, cont, finishLesson, kindOf, prompt, start } from './support/lessonSteps';

// Mon in motion across the site (the user's mockup, Dec 1). Every loop stops within about 5 seconds (WCAG 2.2.2), and
// with reduced motion nothing moves and no image is swapped by a timer.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Mon waves on the first screen, then rests on his first frame', async ({ page }) => {
    await page.goto('/');
    const mon = page.locator('.welcome-hero .waving-mon');
    await expect(mon).toHaveClass(/is-alt/);
    await expect(mon).not.toHaveClass(/is-alt/, { timeout: 6000 });
    await page.waitForTimeout(1000);
    await expect(mon).not.toHaveClass(/is-alt/); // the wave has stopped
  });

  test('with reduced motion Mon never swaps frames', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const mon = page.locator('.welcome-hero .waving-mon');
    await expect(mon).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(mon).not.toHaveClass(/is-alt/);
  });
});

test('home: the greeting waves; the first unit’s Mon hangs from a vine that jolts when the unit opens or closes', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.welcome-banner .waving-mon')).toHaveClass(/is-alt/);
  const vine = () => page.locator('.unit-banner .vine-mon').first();
  await expect(vine().locator('img[src$="/media/mascot/vine.png"]')).toBeVisible();
  await expect(vine()).not.toHaveClass(/is-jolt/);
  await button(page, 'FSL Alphabet: A–M').click();
  await expect(vine()).toHaveClass(/is-jolt/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('the camera question: Mon peeks through his fingers while "Use the camera" is hovered', async ({ page }) => {
  await answerCameraOfferMyself(page);
  await page.goto('/?module=alphabet-a-m');
  await start(page, 1).click();
  const dialog = page.getByRole('dialog', { name: 'Use the camera in this lesson?' });
  const peeking = dialog.locator('.peek-mon .is-open');
  await expect(peeking).toHaveCSS('opacity', '0');
  await dialog.getByRole('button', { name: 'Use the camera', exact: true }).hover();
  await expect(peeking).toHaveCSS('opacity', '1');
  await dialog.getByRole('heading', { level: 2 }).hover();
  await expect(peeking).toHaveCSS('opacity', '0');
});

test('the lesson’s Mon pops on a right answer and shivers on a wrong one', async ({ page }) => {
  await page.goto('/?module=alphabet-a-m');
  await start(page, 1).click();
  const mon = page.locator('.step-mon .step-mon-art');
  // Through the introductions to the first question the answer helper can pick (a card, right or wrong).
  const toQuestion = async () => {
    for (let i = 0; i < 20; i++) {
      if ((await prompt(page).count()) > 0 && ['MEANING', 'PICTURE', 'SITUATION'].includes(await kindOf(page))) return;
      await cont(page).click();
    }
  };
  await toQuestion();
  await answer(page, true);
  await expect(mon).toHaveClass(/is-pop/);
  await cont(page).click();
  await toQuestion();
  await answer(page, false);
  await expect(mon).toHaveClass(/is-shiver/);
});

test('after a lesson, Mon beside the trail does a double hop', async ({ page }) => {
  await page.goto('/?module=alphabet-a-m');
  await expect(page.locator('.stop-mon.is-celebrate')).toHaveCount(0);
  await finishLesson(page, 1);
  await expect(page.locator('.stop-mon.is-celebrate').first()).toBeVisible();
});
