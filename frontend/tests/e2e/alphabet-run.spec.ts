import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// The shipped letter targets (unreviewed dataset captures), A to Z in catalog order.
interface Sign {
  fslGloss: string;
  targetPose: { frame: { width: number; height: number; landmarks: { x: number; y: number; z: number }[] } };
}
const catalog = JSON.parse(readFileSync(new URL('../../src/content/fsl.json', import.meta.url), 'utf8'));
const letters: Sign[] = catalog.modules.slice(0, 2).flatMap((m: { signs: Sign[] }) => m.signs);
const target = (gloss: string) => (letters.find((s) => s.fslGloss === gloss) as Sign).targetPose.frame;

let clock = 0;
/** Six READY observations 80ms apart: a 400ms hold of `gloss`'s own target pose with the right hand. */
const hold = (gloss: string) =>
  Array.from({ length: 6 }, () => ({
    timestampMs: (clock += 80),
    inferenceMs: 20,
    frame: target(gloss),
    handedness: 'RIGHT',
    luminance: { meanLuminance: 0.6 },
  }));
async function inject(page: Page, records: unknown[]) {
  await page.addInitScript((r) => {
    (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown }).__HANDSON_TEST_LANDMARKS__ = r;
  }, records);
}
const RUN_URL = '/?alphabetRun=1';
const progress = (page: Page, n: number, gloss: string) => page.getByText(`Letter ${n} of 26: ${gloss}`, { exact: true });
const reference = (page: Page, gloss: string) => page.getByRole('img', { name: `Reference photo for Letter ${gloss}`, exact: true });

test.describe('DEV alphabet run (?alphabetRun=1)', () => {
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
    await inject(page, letters.flatMap((s) => hold(s.fslGloss)));
    await page.goto(RUN_URL);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();

    await expect(page.getByRole('status')).toHaveText('All 26 letters signed in order', { timeout: 20_000 });
    await expect(page.getByText(`Signed so far: ${letters.map((s) => s.fslGloss).join(' ')}`, { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Restart from A', exact: true }).click();
    await expect(progress(page, 1, 'A')).toBeVisible();
    await expect(page.getByText('Signed so far: none', { exact: true })).toBeVisible();
  });

  test('does not move on until the current letter is signed correctly', async ({ page }) => {
    await inject(page, [...hold('B'), ...hold('B'), ...hold('A')]); // B twice first: wrong for A
    await page.goto(RUN_URL);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();

    await expect(progress(page, 2, 'B')).toBeVisible({ timeout: 10_000 });
    await expect(reference(page, 'B')).toHaveAttribute('src', '/media/prototype/alphabet/letter-b.jpg');
    await expect(page.getByText('Signed so far: A', { exact: true })).toBeVisible();
    // The B holds came before A was signed, so B is still waiting for its own hold.
    await expect(page.getByRole('status')).toHaveText('Sign Letter B');
  });
});
