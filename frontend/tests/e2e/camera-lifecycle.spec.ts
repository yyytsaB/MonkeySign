import { answerCameraOfferMyself, expect, test, type Page, enableCamera } from './support/fixtures';
import { detected, endCameraTracks, releaseStub, setStub, stub, stubCamera } from './support/cameraStubs';
import { setVisibility } from './support/practiceFixtures';

/** Any request for the SDK, model or WASM (not our own adapter source files). */
function watchMediaPipeRequests(page: Page) {
  const urls: string[] = [];
  page.on('request', (r) => /tasks-vision|hand_landmarker\.task|vision_wasm/.test(r.url()) && urls.push(r.url()));
  return urls;
}
function watchPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

const PRACTICE_A = '/?module=alphabet-a-m&practice=alphabet-a';
const enable = (page: Page) => enableCamera(page);
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Try camera again', exact: true });
const selfCheck = (page: Page) => page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true });
const PROTOTYPE_MATCH = 'Match complete — a practice check, not a test of fluency';

test.describe('real MediaPipe adapter behind browser-boundary stubs', () => {
  test('no SDK, model or WASM loads on the dashboard, a module page, or the Sign Dictionary', async ({ page }) => {
    await stubCamera(page, {});
    const requests = watchMediaPipeRequests(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Open FSL Alphabet: A–M', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Practice Letter A', exact: true })).toBeVisible();
    // Every sign is a camera sign since Dec 4 (its practice page gets the tracker ready): the dictionary shows signs
    // without one.
    await page.goto('/');
    await page.getByRole('button', { name: /Sign Dictionary/ }).first().click();
    await expect(page.getByRole('heading', { level: 2, name: 'Sign Dictionary' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    expect(requests).toEqual([]);
    expect((await stub(page)).gumCalls).toEqual([]);
  });

  test('the practice page of a camera sign gets the hand tracker ready without asking for the camera; Enable uses it', async ({ page }) => {
    await stubCamera(page, { results: detected('Right', 8) });
    await page.goto(PRACTICE_A);
    // The privacy notice opens with the camera (a dialog on Enable camera); the tracker downloads meanwhile (S1).
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    await expect.poll(async () => (await stub(page)).modelsCreated).toBe(1);
    expect((await stub(page)).gumCalls).toEqual([]);
    await enable(page);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    expect((await stub(page)).modelsCreated).toBe(1); // the warmed tracker, not a second download
  });

  test('a camera-choice panel gets the tracker ready too; a held warm-up still lets the camera start', async ({ page }) => {
    await stubCamera(page, { holdModel: true });
    await page.goto('/?module=alphabet-a-m');
    await answerCameraOfferMyself(page);
    await page.getByRole('button', { name: 'Start Lesson 1', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Use the camera', exact: true })).toBeVisible();
    await expect.poll(async () => (await stub(page)).pending).toBe(1); // the warm-up is downloading
    expect((await stub(page)).gumCalls).toEqual([]);
    await page.getByRole('button', { name: 'Use the camera', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Starting camera…', exact: true })).toBeDisabled();
    await releaseStub(page);
    await expect(page.getByRole('button', { name: 'Starting camera…', exact: true })).toHaveCount(0);
    expect(await stub(page)).toMatchObject({ modelsCreated: 1, liveTracks: 1 });
  });

  test('enable requests low-end capture, configures one-hand CPU video tracking and completes a match', async ({ page }) => {
    const errors = watchPageErrors(page);
    await stubCamera(page, { results: detected('Right', 8) });
    await page.goto(PRACTICE_A);
    await enable(page);

    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(page.getByText('Detected hand: none', { exact: true })).toBeVisible(); // detections exhausted
    const s = await stub(page);
    expect(s.gumCalls).toEqual([
      { audio: false, video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 24 } } },
    ]);
    expect(s.wasmPath).toBe('/mediapipe/wasm');
    expect(s.options).toEqual({
      baseOptions: { modelAssetPath: '/mediapipe/hand_landmarker.task', delegate: 'CPU' },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    // The guide uses the stream's actual 240x240 size, not the 320x240 ideal.
    await expect(page.getByRole('img', { name: 'Target and live hand guide' })).toHaveAttribute('width', '240');
    await expect(page.locator('video.mirrored-preview')).toBeVisible();
    expect(errors).toEqual([]);
  });

  // Verified on a real webcam (Nov 20, 2026, readout-confirmed): a raised right hand is labelled "Right".
  test("the detector label is the learner's actual hand: Left means the left hand", async ({ page }) => {
    await stubCamera(page, { results: detected('Left', 8) });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByRole('status')).toHaveText('Use the selected hand or change the practice hand');
    await expect(page.getByText('Detected hand: Left hand', { exact: true })).toBeVisible();
  });

  test('leaving practice stops the camera tracks and closes the model', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByText(/^Phase: /)).toBeVisible();
    await page.getByRole('button', { name: 'Back to references', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'FSL Alphabet: A–M' })).toBeVisible();
    expect(await stub(page)).toMatchObject({ liveTracks: 0, closed: 1 });
  });
});

test.describe('camera failures give written advice, Try camera again, and a working self-check', () => {
  const cases = [
    { name: 'permission denied', config: { gum: 'deny' }, advice: 'Camera permission was denied. Allow camera access for this site and try again, or use Camera-Free Self-Check Mode.' },
    { name: 'no camera device', config: { gum: 'notfound' }, advice: 'No camera was found. Connect a camera and try again, or use Camera-Free Self-Check Mode.' },
    { name: 'missing media API', config: { gum: 'missing' }, advice: 'This browser cannot use a camera here. Try another browser, or use Camera-Free Self-Check Mode.' },
    { name: 'video playback failure', config: { play: 'fail' }, advice: 'The camera video could not start playing. Try again, or use Camera-Free Self-Check Mode.' },
    { name: 'model or WASM failure', config: { model: 'fail' }, advice: 'Hand tracking could not run on this device. Try again, or use Camera-Free Self-Check Mode.' },
  ] as const;

  for (const { name, config, advice } of cases) {
    test(name, async ({ page }) => {
      const errors = watchPageErrors(page);
      await stubCamera(page, config);
      await page.goto(PRACTICE_A);
      await enable(page);
      await expect(page.getByRole('status')).toHaveText(advice);
      await expect(tryAgain(page)).toBeVisible();
      expect((await stub(page)).liveTracks).toBe(0);
      await selfCheck(page).click();
      await page.getByRole('button', { name: 'I practiced this reference', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Self-check attempt complete — self-reported');
      expect(errors).toEqual([]);
    });
  }

  test('an inference exception stops the camera and closes the model', async ({ page }) => {
    await stubCamera(page, { inference: 'fail' });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByRole('status')).toHaveText(
      'Hand tracking could not run on this device. Try again, or use Camera-Free Self-Check Mode.',
    );
    expect(await stub(page)).toMatchObject({ liveTracks: 0, closed: 1 });
  });

  test('Try camera again starts the camera once the problem is fixed', async ({ page }) => {
    await stubCamera(page, { gum: 'deny' });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(tryAgain(page)).toBeVisible();
    await setStub(page, { gum: 'ok' });
    await tryAgain(page).click();
    await expect(page.getByText(/^Phase: /)).toBeVisible();
    expect((await stub(page)).liveTracks).toBe(1);
  });
});

test.describe('bounded inference cadence and the slow-device watchdog', () => {
  const SLOW_NOTICE = 'This device is processing slowly. You can switch to Camera-Free Self-Check Mode.';
  const spacing = (d: { timestampMs: number }[]) => d.slice(1).map((x, i) => x.timestampMs - d[i].timestampMs);

  test('detects each decoded frame once, never overlapping, at least 80ms start to start', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect.poll(async () => (await stub(page)).videoDetections.length).toBeGreaterThanOrEqual(12);
    const d = (await stub(page)).videoDetections;
    expect(Math.min(...spacing(d))).toBeGreaterThanOrEqual(80);
    expect(new Set(d.map((x) => x.currentTime)).size).toBe(d.length);
    expect(d.some((x) => x.overlapped)).toBe(false);
    // The observation timestamp is the detection start, taken just before the detector runs.
    for (const x of d) expect(x.enteredAt - x.timestampMs).toBeGreaterThanOrEqual(0);
    await expect(page.getByText(SLOW_NOTICE)).toHaveCount(0);
  });

  test('detects on a copy of the picture as displayed, so a camera the browser crops (e.g. 16:9 to 4:3) still lines up', async ({ page }) => {
    await stubCamera(page, {});
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect.poll(async () => (await stub(page)).videoDetections.length).toBeGreaterThanOrEqual(2);
    const shown = await page.evaluate(() => {
      const v = document.querySelector('video')!;
      return v.videoWidth + 'x' + v.videoHeight;
    });
    for (const d of (await stub(page)).videoDetections) expect({ tag: d.tag, size: d.size }).toEqual({ tag: 'CANVAS', size: shown });
  });

  test('ten 101ms detections switch to 125ms spacing and show the slow-device notice', async ({ page }) => {
    const errors = watchPageErrors(page);
    await stubCamera(page, { inferenceDelayMs: 101 });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByText(SLOW_NOTICE, { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Place one hand in view.', { exact: true })).toBeVisible(); // advice still shown
    await expect.poll(async () => (await stub(page)).videoDetections.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(16);
    const after = spacing((await stub(page)).videoDetections.slice(11));
    expect(Math.min(...after)).toBeGreaterThanOrEqual(125);
    // Processing consumes the interval: no extra 125ms wait after each 101ms detection.
    expect(Math.min(...after)).toBeLessThan(101 + 125);
    await expect(selfCheck(page)).toBeVisible();
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('one camera owner across exits, races and interruptions', () => {
  const PAUSED = 'Camera paused. Select Enable camera to continue.';
  const back = (page: Page) => page.getByRole('button', { name: 'Back to references', exact: true }).click();
  /** Long enough for any wrongly restarted loop to detect several frames. */
  const settle = (page: Page) => page.waitForTimeout(400);

  for (const [name, hold] of [['permission prompt', { holdGum: true }], ['model download', { holdModel: true }]] as const) {
    for (const [exit, leave] of [
      ['Back', back],
      ['Escape', (page: Page) => page.keyboard.press('Escape')],
      ['Self-Check', (page: Page) => selfCheck(page).click()],
    ] as const) {
      test(`${exit} during a pending ${name} stops the late stream and closes the late model`, async ({ page }) => {
        const errors = watchPageErrors(page);
        await stubCamera(page, hold);
        await page.goto(PRACTICE_A);
        await enable(page);
        await expect.poll(async () => (await stub(page)).pending).toBe(1);
        // The notice's warm-up is itself a held download: wait until this start has played the video and taken it.
        if (name === 'model download') await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
        await leave(page);
        await releaseStub(page);
        await settle(page);
        const s = await stub(page);
        expect(s).toMatchObject({ liveTracks: 0, detections: 0 });
        // Left during the prompt, the start never took the tracker warmed by the notice: it stays ready for the next Enable.
        expect(s.closed).toBe(s.modelsCreated - (name === 'permission prompt' ? 1 : 0));
        await expect(page.getByText(/^Phase: /)).toHaveCount(0);
        expect(errors).toEqual([]);
      });
    }
  }

  test('while the camera starts, Enable shows Starting camera and cannot be pressed again; self-check still works', async ({ page }) => {
    await stubCamera(page, { holdGum: true });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByRole('button', { name: 'Starting camera…', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toHaveCount(0);
    await expect(selfCheck(page)).toBeEnabled();
    await releaseStub(page);
    await expect(page.getByText(/^Phase: /)).toBeVisible();
    await settle(page);
    const s = await stub(page);
    expect(s.gumCalls).toHaveLength(1);
    expect(s.liveTracks).toBe(1);
    expect(s.modelsCreated - s.closed).toBe(1);
  });

  test('announces the quality tip and the slow-device notice politely', async ({ page }) => {
    await stubCamera(page, { inferenceDelayMs: 101 });
    await page.goto(PRACTICE_A);
    await enable(page);
    await expect(page.getByText('Place one hand in view.', { exact: true })).toHaveAttribute('aria-live', 'polite');
    await expect(page.getByText(/^This device is processing slowly/)).toHaveAttribute('aria-live', 'polite', { timeout: 10_000 });
  });


  for (const [name, interrupt] of [
    ['a hidden page', (page: Page) => setVisibility(page, 'hidden')],
    ['pagehide', (page: Page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))],
    ['an ended camera track', endCameraTracks],
  ] as const) {
    test(`${name} stops the camera; returning needs an explicit Enable`, async ({ page }) => {
      const errors = watchPageErrors(page);
      await stubCamera(page, {});
      await page.goto(PRACTICE_A);
      await enable(page);
      await expect(page.getByText(/^Phase: /)).toBeVisible();
      await interrupt(page);
      await expect(page.getByRole('status')).toHaveText(PAUSED);
      await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
      await setVisibility(page, 'visible');
      await settle(page);
      const s = await stub(page);
      expect(s).toMatchObject({ liveTracks: 0, closed: 1, modelsCreated: 1 });
      expect(s.gumCalls).toHaveLength(1); // never auto-restarted
      await expect(selfCheck(page)).toBeVisible();

      await enable(page);
      await expect(page.getByText(/^Phase: /)).toBeVisible();
      expect((await stub(page)).liveTracks).toBe(1);
      expect(errors).toEqual([]);
    });
  }
});
