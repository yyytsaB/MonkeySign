import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Production builds only (see playwright.production.config.ts); the dev server honours the test hook on purpose.
const productionOnly = (testInfo: TestInfo) => test.skip(!testInfo.project.name, 'hosted builds only');
const reviewedOnly = (testInfo: TestInfo) => testInfo.project.name === 'reviewed-only';

const PRACTICE_A = '/?module=alphabet-a-m&practice=alphabet-a';
const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';
const DENIED = 'Camera permission was denied. Allow camera access for this site and try again, or use Camera-Free Self-Check Mode.';

// SYNTHETIC_TEST_ONLY: six READY, matching Letter A observations, enough to complete if the hook were honoured.
const letterA = JSON.parse(readFileSync(new URL('../../src/content/fsl.json', import.meta.url), 'utf8')).modules[0].signs[0]
  .targetPose.frame;
const framed = {
  ...letterA,
  landmarks: letterA.landmarks.map((p: { x: number; y: number; z: number }) => ({ x: 0.5 + (p.x - 0.5) * 0.6, y: 0.5 + (p.y - 0.5) * 0.6, z: p.z })),
};
const matching = [0, 80, 160, 240, 320, 400].map((timestampMs) => ({
  timestampMs,
  inferenceMs: 20,
  frame: framed,
  handedness: 'RIGHT',
  luminance: { meanLuminance: 0.6 },
}));

/** Pre-sets the DEV test hook, denies the real camera, and records camera requests, storage writes and uploads. */
async function watch(page: Page) {
  await page.addInitScript((records) => {
    const w = window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown; __cameraRequests: number; __storageWrites: string[] };
    w.__HANDSON_TEST_LANDMARKS__ = records;
    w.__cameraRequests = 0;
    w.__storageWrites = [];
    navigator.mediaDevices.getUserMedia = async () => {
      w.__cameraRequests += 1;
      throw new DOMException('blocked by test', 'NotAllowedError');
    };
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      w.__storageWrites.push(key);
      return setItem.call(this, key, value);
    };
  }, matching);
  const uploads: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (r.method() !== 'GET' || url.hostname !== '127.0.0.1') uploads.push(`${r.method()} ${r.url()}`);
  });
  const effects = () =>
    page.evaluate(() => {
      const w = window as unknown as { __cameraRequests: number; __storageWrites: string[] };
      return { camera: w.__cameraRequests, storage: w.__storageWrites };
    });
  return { uploads, effects };
}

test.describe('hosted visibility: isolation from development tools', () => {
  test('ignores a pre-set test hook: Enable still asks for the real camera', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto(PRACTICE_A);
    if (reviewedOnly(testInfo)) {
      // Prototype modules are filtered out before practice: a direct link cannot reach them.
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toHaveCount(0);
      return;
    }
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Letter A' })).toBeFocused();
    await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(DENIED);
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
    expect(await effects()).toEqual({ camera: 1, storage: [] });
    expect(uploads).toEqual([]);
  });

  test('never renders the recorder, file capture or alphabet run, even with their queries', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    await page.goto(`${PRACTICE_A}&devRecord=1`);
    await expect(page.getByRole('heading', { name: 'Learn Filipino Sign Language' })).toBeVisible();
    for (const text of [/Development pose recorder/, /Capture from image or video file/, /Download reference pose JSON/, /Source title/]) {
      await expect(page.getByText(text)).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: /download/i })).toHaveCount(0);

    await page.goto('/?alphabetRun=1');
    await expect(page.getByRole('heading', { name: 'Learn Filipino Sign Language' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Alphabet run' })).toHaveCount(0);
  });

  test('a camera-free self-check writes and uploads nothing', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    test.skip(reviewedOnly(testInfo), 'no prototype practice in a reviewed-only build');
    const { uploads, effects } = await watch(page);
    await page.goto(PRACTICE_A);
    await page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true }).click();
    await page.getByRole('button', { name: 'I practiced this reference', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Self-check attempt complete — self-reported');
    expect(await effects()).toEqual({ camera: 0, storage: [] });
    expect(uploads).toEqual([]);
  });
});
