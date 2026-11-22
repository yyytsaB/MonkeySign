import { expect, test, type Locator, type Page } from '@playwright/test';
import { start } from './support/lessonSteps';
import { framed, injectLandmarks, letterA, observations } from './support/practiceFixtures';

// One camera view: while the camera runs, the hand guide is drawn over the live picture (same box, same mirror),
// like a pose overlay, on every camera screen. Nothing is saved: the drawing lives only in the browser.
const guide = (page: Page) => page.getByRole('img', { name: 'Target and live hand guide' });
const video = (page: Page) => page.locator('video.mirrored-preview:not([hidden])');

async function expectOverlaid(canvas: Locator, picture: Locator) {
  await expect(picture).toBeVisible();
  await expect(canvas).toBeVisible();
  const [c, v] = [await canvas.boundingBox(), await picture.boundingBox()];
  expect(c && v).toBeTruthy();
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(c![key] - v![key])).toBeLessThanOrEqual(1);
}

test.describe('the hand guide is drawn over the live camera picture', () => {
  test('Practice: before the camera the guide stands alone; once running it covers the camera picture', async ({ page }) => {
    await injectLandmarks(page, observations(3, framed(letterA)));
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await expect(guide(page)).toBeVisible(); // the empty 320x240 guide at the notice
    await expect(video(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expectOverlaid(guide(page), video(page));
  });

  test('lesson Try it: the guide covers the camera picture', async ({ page }) => {
    await injectLandmarks(page, observations(3, framed(letterA)));
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await page.getByRole('button', { name: 'Try it', exact: true }).click();
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expectOverlaid(guide(page), video(page));
  });

  test('alphabet run: the guide covers the camera picture', async ({ page }) => {
    await injectLandmarks(page, observations(3, framed(letterA)));
    await page.goto('/?alphabetRun=1');
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expectOverlaid(guide(page), video(page));
  });
});
