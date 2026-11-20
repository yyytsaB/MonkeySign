import { expect, test, type Page } from '@playwright/test';
import { framedA, stubCamera } from './support/cameraStubs';

// SYNTHETIC_TEST_ONLY: the framed Letter A prototype points with signed (negative) depth,
// as the stubbed detector reports them on the 240x240 test stream.
const points = framedA.map((p, i) => ({ ...p, z: -0.002 * (i + 1) }));
const held = (categoryName: string) => [
  { landmarks: [points], worldLandmarks: [[]], handedness: [[{ categoryName, displayName: categoryName, score: 0.95, index: 0 }]] },
];

const RECORDER_URL = '/?module=alphabet-a-m&practice=alphabet-a&devRecord=1';
const download = (page: Page) => page.getByRole('button', { name: 'Download reference pose JSON', exact: true });
const enable = (page: Page) => page.getByRole('button', { name: 'Enable camera', exact: true }).click();
const UNREVIEWED = 'Unreviewed capture candidate — do not use as a teaching reference';

/** Tracks Blob URLs and storage writes so tests can prove nothing lingers or persists. */
async function watchExportSideEffects(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __blobs: { created: string[]; revoked: string[] }; __storageWrites: string[] };
    w.__blobs = { created: [], revoked: [] };
    w.__storageWrites = [];
    const create = URL.createObjectURL;
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      const url = create(obj);
      w.__blobs.created.push(url);
      return url;
    };
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url: string) => {
      w.__blobs.revoked.push(url);
      revoke(url);
    };
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      w.__storageWrites.push(key);
      return setItem.call(this, key, value);
    };
  });
}
const exportSideEffects = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __blobs: { created: string[]; revoked: string[] }; __storageWrites: string[] };
    return { blobs: w.__blobs, storage: w.__storageWrites };
  });

test.describe('DEV pose recorder (?devRecord=1)', () => {
  test('is absent in development without the devRecord query', async ({ page }) => {
    await stubCamera(page, { results: held('Right'), repeat: true });
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await enable(page);
    await expect(page.getByText('Detected hand: Right hand', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Development pose recorder' })).toHaveCount(0);
    await expect(download(page)).toHaveCount(0);
  });

  test('downloads one unreviewed raw-landmark candidate from a real READY sample', async ({ page }) => {
    await watchExportSideEffects(page);
    await stubCamera(page, { results: held('Right'), repeat: true });
    await page.goto(RECORDER_URL);

    await expect(page.getByRole('heading', { name: 'Development pose recorder' })).toBeVisible();
    await expect(page.getByText(UNREVIEWED, { exact: true })).toBeVisible();
    await expect(download(page)).toBeDisabled();
    await page.getByLabel('Source title').fill('Team posing session');
    await page.getByLabel('Captured by (team role or alias)').fill('Developer A');

    await enable(page);
    await expect(download(page)).toBeEnabled();
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    const [file] = await Promise.all([page.waitForEvent('download'), download(page).click()]);

    expect(file.suggestedFilename()).toBe('handson-alphabet-a-pose-v1.json');
    const json = JSON.parse(await readStream(await file.createReadStream()));
    expect(json).toEqual({
      schemaVersion: 1,
      signId: 'alphabet-a',
      coordinateSpace: 'MEDIAPIPE_IMAGE_NORMALIZED',
      frame: { width: 240, height: 240, landmarks: points },
      handedness: 'RIGHT',
      provenance: { sourceTitle: 'Team posing session', sourceUrl: '', capturedBy: 'Developer A', reviewedBy: null, reviewedOn: null },
    });
    expect(requests.filter((u) => !u.startsWith('blob:'))).toEqual([]);
    await expect.poll(async () => (await exportSideEffects(page)).blobs.revoked.length).toBe(1);
    const effects = await exportSideEffects(page);
    expect(effects.blobs.revoked).toEqual(effects.blobs.created);
    expect(effects.storage).toEqual([]);
  });

  test('stays disabled when the detected hand is not the selected hand', async ({ page }) => {
    await stubCamera(page, { results: held('Left'), repeat: true });
    await page.goto(RECORDER_URL);
    await enable(page);
    await expect(page.getByText('Detected hand: Left hand', { exact: true })).toBeVisible();
    await expect(download(page)).toBeDisabled();
  });

  test('stays disabled when no hand is in view', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto(RECORDER_URL);
    await enable(page);
    await expect(page.getByText('Detected hand: none', { exact: true })).toBeVisible();
    await expect(download(page)).toBeDisabled();
  });

  test('never exports an injected test fixture, even a READY matching one', async ({ page }) => {
    const frame = { width: 240, height: 240, landmarks: points };
    const records = Array.from({ length: 400 }, (_, i) => ({
      timestampMs: i * 80,
      inferenceMs: 20,
      frame,
      handedness: 'RIGHT',
      luminance: { meanLuminance: 0.6 },
    }));
    await page.addInitScript((r) => {
      (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown }).__HANDSON_TEST_LANDMARKS__ = r;
    }, records);
    await page.goto(RECORDER_URL);
    await enable(page);
    await expect(page.getByText('Detected hand: Right hand', { exact: true })).toBeVisible();
    await expect(download(page)).toBeDisabled();
  });

  test('stays disabled in camera-free self-check', async ({ page }) => {
    await stubCamera(page, { results: held('Right'), repeat: true });
    await page.goto(RECORDER_URL);
    await enable(page);
    await expect(download(page)).toBeEnabled();
    await page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true }).click();
    await expect(download(page)).toBeDisabled();
  });
});

/** Collects a Node readable stream into a string. */
async function readStream(stream: NodeJS.ReadableStream): Promise<string> {
  let text = '';
  for await (const chunk of stream) text += chunk.toString();
  return text;
}
