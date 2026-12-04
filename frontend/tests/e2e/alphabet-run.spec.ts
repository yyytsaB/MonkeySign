import { expect, test, type Page } from './support/fixtures';
import { readFileSync } from 'node:fs';
import { injectLandmarks, setVisibility } from './support/practiceFixtures';
import { letterFrames } from './support/letterSigning';

// The shipped letter targets (unreviewed dataset captures), A to Z in catalog order.
interface Sign {
  fslGloss: string;
  targetPose: { frame: { width: number; height: number; landmarks: { x: number; y: number; z: number }[] } };
}
const catalog = JSON.parse(readFileSync(new URL('../../src/content/fsl.json', import.meta.url), 'utf8'));
const letters: Sign[] = catalog.modules.slice(0, 2).flatMap((m: { signs: Sign[] }) => m.signs);
const target = (gloss: string) => (letters.find((s) => s.fslGloss === gloss) as Sign).targetPose.frame;

let clock = 0;
/** READY observations 80ms apart, right hand: the run's 2s lock-in hold of `gloss`'s own target pose (26), or J's and Z's movement. */
const hold = (gloss: string) =>
  letterFrames(gloss, target(gloss), 26).map((frame) => ({
    timestampMs: (clock += 80),
    inferenceMs: 20,
    frame,
    handedness: 'RIGHT',
    luminance: { meanLuminance: 0.6 },
  }));
const RUN_URL = '/?alphabetRun=1';
const progress = (page: Page, n: number, gloss: string) => page.getByText(`Letter ${n} of 26: ${gloss}`, { exact: true });
const reference = (page: Page, gloss: string) => page.getByRole('img', { name: `Reference photo for Letter ${gloss}`, exact: true });

test.describe('alphabet run (?alphabetRun=1)', () => {
  test('is absent from the normal app', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Learn Filipino Sign Language' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Alphabet run' })).toHaveCount(0);
  });

  test('starts at Letter A with its reference photo beside the camera', async ({ page }) => {
    await page.goto(RUN_URL);
    await expect(page.getByRole('heading', { name: 'Alphabet run' })).toBeFocused();
    await expect(progress(page, 1, 'A')).toBeVisible();
    await expect(reference(page, 'A')).toHaveAttribute('src', '/media/prototype/alphabet/letter-a.jpg');
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
  });

  test('signing every letter A to Z in order finishes the run, and it can restart', async ({ page }) => {
    test.setTimeout(120_000); // 26 letters, each with a 1.5s get-ready pause
    await injectLandmarks(page, letters.flatMap((s) => hold(s.fslGloss)));
    await page.goto(RUN_URL);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();

    await expect(page.getByRole('status')).toHaveText('All 26 letters signed in order', { timeout: 100_000 });
    await expect(page.getByText(`Signed so far: ${letters.map((s) => s.fslGloss).join(' ')}`, { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Restart from A', exact: true }).click();
    await expect(progress(page, 1, 'A')).toBeVisible();
    await expect(page.getByText('Signed so far: none', { exact: true })).toBeVisible();
  });

  test('needs the 2-second lock-in: a short hold of the right letter does not count', async ({ page }) => {
    await injectLandmarks(page, hold('A').slice(0, 6)); // only 400ms of Letter A
    await page.goto(RUN_URL);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await page.waitForTimeout(1000); // the injected samples are long used up
    await expect(progress(page, 1, 'A')).toBeVisible();
    await expect(page.getByText('Signed so far: none', { exact: true })).toBeVisible();
  });

  test('does not move on until the current letter is signed correctly', async ({ page }) => {
    await injectLandmarks(page, [...hold('B'), ...hold('B'), ...hold('A')]); // B twice first: wrong for A
    await page.goto(RUN_URL);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();

    // After a match, the next letter and its photo show during a short get-ready pause before scoring resumes.
    await expect(page.getByRole('status')).toHaveText('Letter A matched. Get ready for Letter B', { timeout: 10_000 });
    await expect(progress(page, 2, 'B')).toBeVisible();
    await expect(reference(page, 'B')).toHaveAttribute('src', '/media/prototype/alphabet/letter-b.jpg');
    await expect(page.getByText('Signed so far: A', { exact: true })).toBeVisible();
    // The B holds came before A was signed, so B is still waiting for its own hold.
    await expect(page.getByRole('status')).toHaveText('Sign Letter B');
  });

  test('shows the privacy notice, a prototype warning and a camera-free alternative before the camera', async ({ page }) => {
    await page.goto(RUN_URL);
    await expect(page.getByRole('banner').getByText('Filipino Sign Language (FSL)', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await expect(page.getByText(/^Camera runs only in this browser\./)).toBeVisible();
    await expect(page.getByText('Prototype reference — pending FSL educator review', { exact: true })).toHaveCount(0); // reviewed (Dec 4, 2026)
    await expect(page.getByRole('link', { name: 'Practise the alphabet without a camera', exact: true })).toHaveAttribute(
      'href',
      '/?module=alphabet-a-m',
    );
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
  });

  test('a progress bar counts the letters signed so far', async ({ page }) => {
    await injectLandmarks(page, hold('A'));
    await page.goto(RUN_URL);
    const bar = page.getByRole('progressbar', { name: 'Alphabet progress' });
    await expect(bar).toHaveAttribute('value', '0');
    await expect(bar).toHaveAttribute('max', '26');
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Letter A matched. Get ready for Letter B', { timeout: 10_000 });
    await expect(bar).toHaveAttribute('value', '1');
  });

  test('reference photo and camera sit side by side, with status and buttons kept on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1093, height: 520 });
    await injectLandmarks(page, hold('A').slice(0, 3));
    await page.goto(RUN_URL);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    const photo = (await reference(page, 'A').boundingBox())!;
    const guide = (await page.getByRole('img', { name: 'Target and live hand guide' }).boundingBox())!;
    expect(Math.abs(guide.y - photo.y)).toBeLessThanOrEqual(4); // same row
    expect(guide.x).toBeGreaterThan(photo.x + photo.width - 1);
    await expect(page.getByRole('status')).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Restart from A', exact: true })).toBeInViewport();
    // Once the camera runs, the notice (needed only before permission) makes way for the comparison.
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    await expect(reference(page, 'A')).toBeInViewport();
  });

  test('hiding the page pauses the camera; returning needs Enable camera', async ({ page }) => {
    await injectLandmarks(page, hold('A').slice(0, 3));
    await page.goto(RUN_URL);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await setVisibility(page, 'hidden');
    await expect(page.getByRole('status')).toHaveText('Camera paused. Select Enable camera to continue.');
    await setVisibility(page, 'visible');
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    await expect(progress(page, 1, 'A')).toBeVisible();
  });
});

