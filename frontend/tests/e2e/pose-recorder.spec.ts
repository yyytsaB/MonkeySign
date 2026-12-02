import { expect, test, type Page, enableCamera } from './support/fixtures';
import { readFileSync } from 'node:fs';
import { framedA, stub, stubCamera } from './support/cameraStubs';

// SYNTHETIC_TEST_ONLY: the framed Letter A prototype points with signed (negative) depth,
// as the stubbed detector reports them on the 240x240 test stream.
const points = framedA.map((p, i) => ({ ...p, z: -0.002 * (i + 1) }));
const held = (categoryName: string) => [
  { landmarks: [points], worldLandmarks: [[]], handedness: [[{ categoryName, displayName: categoryName, score: 0.95, index: 0 }]] },
];

const RECORDER_URL = '/?module=alphabet-a-m&practice=alphabet-a&devRecord=1';
const download = (page: Page) => page.getByRole('button', { name: 'Download reference pose JSON', exact: true });
const enable = (page: Page) => enableCamera(page);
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

    expect(file.suggestedFilename()).toBe('monkeysign-alphabet-a-pose-v1.json');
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

// SYNTHETIC_TEST_ONLY: the framed Letter A points as the right hand, and their mirror image as the left hand.
const mirrored = points.map((p) => ({ ...p, x: 1 - p.x }));
const bothHands = [
  {
    landmarks: [mirrored, points],
    worldLandmarks: [[], []],
    handedness: [
      [{ categoryName: 'Left', displayName: 'Left', score: 0.95, index: 0 }],
      [{ categoryName: 'Right', displayName: 'Right', score: 0.95, index: 1 }],
    ],
  },
];
const TWO_HAND_URL = '/?module=common-phrases&practice=thank-you&devRecord=1';

test.describe('DEV pose recorder, two-hand sign (?devRecord=1)', () => {
  test('a self-check two-hand sign opens with the camera and each download saves both hands', async ({ page }) => {
    await stubCamera(page, { results: bothHands, repeat: true });
    await page.goto(TWO_HAND_URL);
    await expect(page.getByText('Two-hand sign: each download saves both hands.', { exact: true })).toBeVisible();
    await enable(page);
    await expect(download(page)).toBeEnabled();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __stub: { options: { numHands?: number } } }).__stub.options.numHands)).toBe(2);
    const [file] = await Promise.all([page.waitForEvent('download'), download(page).click()]);
    expect(file.suggestedFilename()).toBe('monkeysign-thank-you-pose-v1.json');
    const json = JSON.parse(await readStream(await file.createReadStream()));
    expect(json).toMatchObject({
      signId: 'thank-you',
      frame: { width: 240, height: 240, landmarks: points },
      handedness: 'RIGHT',
      otherHand: { frame: { width: 240, height: 240, landmarks: mirrored }, handedness: 'LEFT' },
    });
  });

  test('one hand alone never downloads', async ({ page }) => {
    await stubCamera(page, { results: held('Right'), repeat: true });
    await page.goto(TWO_HAND_URL);
    await enable(page);
    await expect(page.getByText('Detected hand: Right hand', { exact: true })).toBeVisible();
    await expect(download(page)).toBeDisabled();
  });

  test('the timed download waits 3 seconds, then saves both hands', async ({ page }) => {
    await stubCamera(page, { results: bothHands, repeat: true });
    await page.goto(TWO_HAND_URL);
    await enable(page);
    await expect(download(page)).toBeEnabled();
    const timed = page.getByRole('button', { name: 'Download in 3 seconds', exact: true });
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 6000 }), timed.click()]);
    const json = JSON.parse(await readStream(await file.createReadStream()));
    expect(json.otherHand.handedness).toBe('LEFT');
    await expect(page.getByText('Downloaded.', { exact: true })).toBeVisible();
  });
});

// SYNTHETIC_TEST_ONLY: the Letter A prototype spread wider (READY even on a 640x360 frame), with signed depth.
const filePoints = framedA.map((p, i) => ({
  x: 0.5 + ((p.x - 0.5) * 0.9) / 0.6,
  y: 0.5 + ((p.y - 0.5) * 0.9) / 0.6,
  z: -0.002 * (i + 1),
}));
const inFile = (categoryName: string) => ({
  landmarks: [filePoints],
  worldLandmarks: [[]],
  handedness: [[{ categoryName, displayName: categoryName, score: 0.95, index: 0 }]],
});
const NO_HAND = { landmarks: [], worldLandmarks: [], handedness: [] };
const DEMO_VIDEO = readFileSync(new URL('../../public/media/prototype/self-check-demo.webm', import.meta.url));
const FILE_HEADING = 'Capture from image or video file';
const WARNING = 'The declared hand differs from the detected hand. Check the source before review.';
const fileDownload = (page: Page) =>
  page.getByRole('button', { name: 'Download reference pose JSON from file', exact: true });
const quality = (page: Page, code: string) => page.getByText(`File frame quality: ${code}`, { exact: true });
const chooseFile = (page: Page, name: string, mimeType: string, buffer: Buffer) =>
  page.getByLabel('Image or video file', { exact: true }).setInputFiles({ name, mimeType, buffer });
/** A plain grey PNG drawn by the browser itself (no image fixtures in the repo). */
const png = async (page: Page, width: number, height: number, grey: number) =>
  Buffer.from(
    await page.evaluate(
      ([w, h, g]) => {
        const c = document.createElement('canvas');
        Object.assign(c, { width: w, height: h });
        const ctx = c.getContext('2d') as CanvasRenderingContext2D;
        ctx.fillStyle = `rgb(${g}, ${g}, ${g})`;
        ctx.fillRect(0, 0, w, h);
        return c.toDataURL('image/png').split(',')[1];
      },
      [width, height, grey],
    ),
    'base64',
  );
async function describeSource(page: Page, mirrored: boolean, hand: 'Right hand' | 'Left hand') {
  await page.getByLabel('Source title').fill('Reviewer recording');
  await page.getByLabel('Source URL').fill('https://example.org/fsl-a');
  await page.getByRole('radio', { name: mirrored ? 'Mirrored' : 'Not mirrored', exact: true }).check();
  await page.getByRole('radio', { name: hand, exact: true }).check();
}
async function downloadedJson(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), fileDownload(page).click()]);
  expect(file.suggestedFilename()).toBe('monkeysign-alphabet-a-pose-v1.json');
  return JSON.parse(await readStream(await file.createReadStream()));
}

test.describe('DEV file capture (?devRecord=1)', () => {
  test('is absent in development without the devRecord query', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: FILE_HEADING })).toHaveCount(0);
    await expect(page.getByLabel('Image or video file')).toHaveCount(0);
  });

  test('exports one still image as an unmirrored candidate without any camera request', async ({ page }) => {
    await watchExportSideEffects(page);
    await stubCamera(page, { imageResults: [inFile('Right')] });
    await page.goto(RECORDER_URL);
    await expect(page.getByRole('heading', { name: FILE_HEADING })).toBeVisible();
    await expect(fileDownload(page)).toBeDisabled();

    await chooseFile(page, 'signer.png', 'image/png', await png(page, 640, 480, 200));
    await expect(quality(page, 'READY')).toBeVisible();
    await expect(fileDownload(page)).toBeDisabled(); // provenance and hand answers still missing
    await describeSource(page, false, 'Right hand');
    await expect(page.getByText("Detected signer's hand: Right hand", { exact: true })).toBeVisible();
    await expect(fileDownload(page)).toBeEnabled();

    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    expect(await downloadedJson(page)).toEqual({
      schemaVersion: 1,
      signId: 'alphabet-a',
      coordinateSpace: 'MEDIAPIPE_IMAGE_NORMALIZED',
      frame: { width: 640, height: 480, landmarks: filePoints },
      handedness: 'RIGHT',
      provenance: {
        sourceTitle: 'Reviewer recording',
        sourceUrl: 'https://example.org/fsl-a',
        capturedBy: '',
        reviewedBy: null,
        reviewedOn: null,
      },
    });
    expect(requests.filter((u) => !u.startsWith('blob:'))).toEqual([]);

    const s = await stub(page);
    expect(s.gumCalls).toEqual([]);
    expect(s.imageDetections).toEqual([{ tag: 'IMG', currentTime: null }]);
    expect(s.imageOptions).toMatchObject({
      baseOptions: { modelAssetPath: '/mediapipe/hand_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE',
      numHands: 1,
    });
    expect((await exportSideEffects(page)).storage).toEqual([]);
  });

  test('needs a source title, source URL, mirrored answer and signer hand before export', async ({ page }) => {
    await stubCamera(page, { imageResults: [inFile('Right')] });
    await page.goto(RECORDER_URL);
    await chooseFile(page, 'signer.png', 'image/png', await png(page, 640, 480, 200));
    await expect(quality(page, 'READY')).toBeVisible();

    await page.getByLabel('Source title').fill('Reviewer recording');
    await page.getByLabel('Source URL').fill('https://example.org/fsl-a');
    await expect(fileDownload(page)).toBeDisabled(); // mirrored and hand unanswered
    await page.getByRole('radio', { name: 'Not mirrored', exact: true }).check();
    await expect(fileDownload(page)).toBeDisabled(); // hand unanswered
    await page.getByRole('radio', { name: 'Right hand', exact: true }).check();
    await expect(fileDownload(page)).toBeEnabled();
    await page.getByLabel('Source URL').fill('');
    await expect(fileDownload(page)).toBeDisabled();
    await page.getByLabel('Source URL').fill('https://example.org/fsl-a');
    await page.getByLabel('Source title').fill('   ');
    await expect(fileDownload(page)).toBeDisabled(); // a file always has a real origin
  });

  test('stays disabled when the file has no detected hand or is too dark', async ({ page }) => {
    await stubCamera(page, { imageResults: [NO_HAND, inFile('Right')] });
    await page.goto(RECORDER_URL);
    await describeSource(page, false, 'Right hand');
    await chooseFile(page, 'empty.png', 'image/png', await png(page, 640, 480, 200));
    await expect(quality(page, 'NO_HAND')).toBeVisible();
    await expect(fileDownload(page)).toBeDisabled();

    await chooseFile(page, 'dark.png', 'image/png', await png(page, 640, 480, 10));
    await expect(quality(page, 'LOW_LIGHT')).toBeVisible();
    await expect(fileDownload(page)).toBeDisabled();
  });

  test('stores a mirrored source unmirrored and warns when the declared hand disagrees', async ({ page }) => {
    // A horizontally mirrored source shows the signer's right hand as a "Left" hand.
    await stubCamera(page, { imageResults: [inFile('Left')] });
    await page.goto(RECORDER_URL);
    await chooseFile(page, 'selfie.png', 'image/png', await png(page, 640, 480, 200));
    await describeSource(page, true, 'Right hand');
    await expect(page.getByText("Detected signer's hand: Right hand", { exact: true })).toBeVisible();
    await expect(page.getByText(WARNING, { exact: true })).toHaveCount(0);

    let json = await downloadedJson(page);
    expect(json.handedness).toBe('RIGHT');
    expect(json.frame.landmarks).toEqual(filePoints.map((p) => ({ ...p, x: 1 - p.x })));

    await page.getByRole('radio', { name: 'Left hand', exact: true }).check();
    await expect(page.getByText(WARNING, { exact: true })).toBeVisible();
    await expect(fileDownload(page)).toBeEnabled(); // operator judgement, visible to the reviewer
    json = await downloadedJson(page);
    expect(json.handedness).toBe('LEFT');
  });

  test('detects a paused video frame and records its media time', async ({ page }) => {
    await stubCamera(page, { imageResults: [inFile('Right')] });
    await page.goto(RECORDER_URL);
    await chooseFile(page, 'clip.webm', 'video/webm', DEMO_VIDEO);
    const video = page.getByLabel('Chosen video', { exact: true });
    await expect(video).toBeVisible();
    await expect(video).toHaveJSProperty('muted', true);
    await video.evaluate(async (v: HTMLVideoElement) => {
      await new Promise((r) => (v.readyState >= 2 ? r(null) : v.addEventListener('loadeddata', r, { once: true })));
      v.currentTime = 1.5;
      await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
    });
    await expect(page.getByText('Media time: 1.50s', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Detect paused frame', exact: true }).click();
    await expect(quality(page, 'READY')).toBeVisible();
    await describeSource(page, false, 'Right hand');

    const json = await downloadedJson(page);
    expect(json.frame).toEqual({ width: 640, height: 360, landmarks: filePoints });
    expect(json.provenance.sourceTitle).toBe('Reviewer recording @ 1.50s');
    const s = await stub(page);
    expect(s.imageDetections).toEqual([{ tag: 'VIDEO', currentTime: 1.5 }]);
    expect(s.gumCalls).toEqual([]);

    // Moving the video makes the detection stale until the new paused frame is detected.
    await video.evaluate(async (v: HTMLVideoElement) => {
      v.currentTime = 2;
      await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
    });
    await expect(fileDownload(page)).toBeDisabled();
    await expect(quality(page, 'not detected yet')).toBeVisible();
  });

  test('leaves a running live camera untouched', async ({ page }) => {
    await stubCamera(page, { results: held('Right'), repeat: true, imageResults: [inFile('Right')] });
    await page.goto(RECORDER_URL);
    await enable(page);
    await expect(page.getByText('Detected hand: Right hand', { exact: true })).toBeVisible();
    await chooseFile(page, 'signer.png', 'image/png', await png(page, 640, 480, 200));
    await expect(quality(page, 'READY')).toBeVisible();
    const s = await stub(page);
    expect(s.gumCalls).toHaveLength(1);
    expect(s.liveTracks).toBe(1);
    await expect(download(page)).toBeEnabled(); // the live recorder still works alongside
  });

  test('revokes the chosen file URL on replace and on leaving practice, and closes the detector', async ({ page }) => {
    await watchExportSideEffects(page);
    await stubCamera(page, { imageResults: [inFile('Right')] });
    await page.goto(RECORDER_URL);
    await chooseFile(page, 'one.png', 'image/png', await png(page, 640, 480, 200));
    await expect(quality(page, 'READY')).toBeVisible();
    await chooseFile(page, 'two.png', 'image/png', await png(page, 320, 240, 200));
    await expect.poll(async () => (await stub(page)).imageDetections.length).toBe(2);
    expect((await exportSideEffects(page)).blobs.revoked).toHaveLength(1);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: FILE_HEADING })).toHaveCount(0);
    const { blobs } = await exportSideEffects(page);
    expect(blobs.created).toHaveLength(2);
    expect(blobs.revoked).toEqual(blobs.created);
    await expect.poll(async () => (await stub(page)).closed).toBe(1);
  });
});

/** Collects a Node readable stream into a string. */
async function readStream(stream: NodeJS.ReadableStream): Promise<string> {
  let text = '';
  for await (const chunk of stream) text += chunk.toString();
  return text;
}
