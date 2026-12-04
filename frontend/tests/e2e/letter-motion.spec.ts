import { expect, test, type Page, enableCamera } from './support/fixtures';
import type { RawLandmarkFrame as Frame } from '../../src/domain/content/catalog.types';
import { I_HELD, J_TAKES, Z_TAKES } from '../../src/domain/pose/letterMotionSamples.testdata';
import { letterFrames } from './support/letterSigning';
import { injectLandmarks } from './support/practiceFixtures';

// J and Z practised by movement (Seam 7) with the DEV fixture tracker, using the team's real webcam captures of each
// held point (numbers only) joined by straight-line movements, 80ms apart.
const PROTOTYPE_MATCH = 'Match complete — a practice check, not a test of fluency';
const phase = (page: Page, name: string) => page.getByText(`Phase: ${name}`, { exact: true });

let clock = 0;
const feed = (page: Page, frames: readonly Frame[]) =>
  page.evaluate(
    (r) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...r),
    frames.map((frame) => ({ timestampMs: (clock += 80), inferenceMs: 20, frame, handedness: 'RIGHT', luminance: { meanLuminance: 0.6 } })),
  );

async function openPractice(page: Page, module: string, letter: string) {
  await injectLandmarks(page, []);
  await page.goto(`/?module=${module}&practice=alphabet-${letter}`);
  await enableCamera(page);
  await expect(page.getByRole('heading', { level: 3, name: 'Motion Verification' })).toBeVisible();
  await expect(page.getByText(/the dashed arrow shows the movement to make/)).toBeVisible();
}

test.describe('J and Z by movement (Practice)', () => {
  test('J: the I handshape, then the little finger hooks toward the thumb side, completes a prototype match', async ({ page }) => {
    await openPractice(page, 'alphabet-a-m', 'j');
    await feed(page, letterFrames('J', J_TAKES[0][0], 0));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(phase(page, 'COMPLETED')).toBeVisible();
  });

  test('Z: the index fingertip traces the three strokes through both corners, completing a prototype match', async ({ page }) => {
    await openPractice(page, 'alphabet-n-z', 'z');
    await feed(page, letterFrames('Z', Z_TAKES[2][0], 0));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(phase(page, 'COMPLETED')).toBeVisible();
  });

  test('an I held still on J is never a match and never a failed try', async ({ page }) => {
    await openPractice(page, 'alphabet-a-m', 'j');
    await feed(page, Array.from({ length: 40 }, () => I_HELD[0])); // over 3 s
    await expect(phase(page, 'TRACKING_MOTION')).toBeVisible(); // settled in the start pose, waiting for the movement
    await page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);
    await expect(page.getByText(/^Failed movement tries/)).toHaveCount(0);
    await expect(phase(page, 'COMPLETED')).toHaveCount(0);
  });

  for (const { module, letter, snippet } of [
    { module: 'alphabet-a-m', letter: 'j', snippet: /draw a J with your little finger/i },
    { module: 'alphabet-n-z', letter: 'z', snippet: /draw a Z with your fingertip/i },
  ]) {
    test(`${letter.toUpperCase()} Self-Check Mode shows the movement steps directly without claiming a video reference`, async ({ page }) => {
      await page.goto(`/?module=${module}&practice=alphabet-${letter}`);
      await page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true }).click();
      const card = page.getByRole('region', { name: 'Camera-Free Self-Check Mode' });
      await expect(card.getByText(/Watch the captioned reference/)).toHaveCount(0);
      await expect(card.getByText(/Follow the movement steps and reference photo/)).toBeVisible();
      await expect(card.getByText(snippet)).toBeVisible();
    });
  }
});
