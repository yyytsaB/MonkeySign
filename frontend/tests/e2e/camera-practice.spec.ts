import { expect, test, type Page, enableCamera, answerCameraOfferMyself } from './support/fixtures';
import { framed, injectLandmarks, letterA, observations, setVisibility, type Point } from './support/practiceFixtures';

const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
const NOTICE_EN = /Camera runs only in this browser\. No camera video or images are recorded, saved, or uploaded\./;
const NOTICE_FIL = /Sa browser na ito lamang pinoproseso ang kamera\./;
const SELF_CHECK_DONE = 'Self-check attempt complete — self-reported';

// Records camera requests and storage writes so tests can prove the camera-free path touches neither.
async function watchSideEffects(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __cameraRequests: number; __storageWrites: string[] };
    w.__cameraRequests = 0;
    w.__storageWrites = [];
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => {
        w.__cameraRequests += 1;
        throw new DOMException('blocked by test', 'NotAllowedError');
      };
    }
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      w.__storageWrites.push(key);
      return setItem.call(this, key, value);
    };
  });
}
const sideEffects = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __cameraRequests: number; __storageWrites: string[] };
    return { camera: w.__cameraRequests, storage: w.__storageWrites };
  });

test.describe('camera practice entry and camera-free self-check', () => {
  test('a static sign shows the privacy notice with the camera and completes a self-check without camera or storage', async ({ page }) => {
    await answerCameraOfferMyself(page);
    await watchSideEffects(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Open FSL Alphabet: A–M', exact: true }).click();
    await page.getByRole('button', { name: 'Practice Letter A', exact: true }).click();

    await expect(page.getByRole('heading', { level: 2, name: 'Practice Letter A' })).toBeFocused();
    await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toHaveCount(0); // every sign is reviewed (Dec 4, 2026)
    // The notice opens with the camera: a dialog on Enable camera, before any permission request.
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    const consent = page.getByRole('dialog', { name: 'Turn on the camera?' });
    await expect(consent.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await expect(consent.getByText(NOTICE_EN)).toBeVisible();
    await expect(consent.getByText(NOTICE_FIL)).toBeVisible();
    await consent.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(consent).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('practice')).toBe('alphabet-a');

    await page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Camera-Free Self-Check Mode' })).toBeVisible();
    await page.getByRole('button', { name: 'I practiced this reference', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(SELF_CHECK_DONE);

    expect(await sideEffects(page)).toEqual({ camera: 0, storage: [] });
  });

  test('Escape leaves practice first, returning focus to its Practice button', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Open FSL Alphabet: A–M', exact: true }).click();
    const practiceB = page.getByRole('button', { name: 'Practice Letter B', exact: true });
    await practiceB.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Letter B' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(practiceB).toBeFocused();
    await expect(page.getByRole('heading', { level: 2, name: 'FSL Alphabet: A–M' })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('practice')).toBeNull();
  });

  test('Self-Check Mode on a phrase (every sign is a camera sign since Dec 4): the self-rating, and the camera never asked', async ({ page }) => {
    await watchSideEffects(page);
    await page.goto('/?module=everyday-greetings');
    await page.getByRole('button', { name: 'Practice Goodbye', exact: true }).click();
    await page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Camera-Free Self-Check Mode' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'I need more practice', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(SELF_CHECK_DONE);
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByRole('button', { name: 'I practiced this reference', exact: true })).toBeVisible();
    expect((await sideEffects(page)).camera).toBe(0);
  });

  test('direct practice links focus the practice heading and return to the module heading', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m&practice=alphabet-c');
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Letter C' })).toBeFocused();
    await page.getByRole('button', { name: 'Back to references', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'FSL Alphabet: A–M' })).toBeFocused();
  });

  test('an unknown practice link shows unavailable feedback and a way back', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m&practice=not-a-sign');
    await expect(page.getByText('This sign is not available for practice.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back to references', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'FSL Alphabet: A–M' })).toBeFocused();
  });
});

const reflected = (p: Point) => ({ ...p, x: 1 - p.x });
const PROTOTYPE_MATCH = 'Match complete — a practice check, not a test of fluency';

async function injectAndOpen(page: Page, records: unknown[]) {
  await injectLandmarks(page, records);
  await page.addInitScript(() => {
    // Records whether each stroke on the guide canvas was dashed (target) or solid (live hand).
    const w = window as unknown as { __strokes: string[] };
    w.__strokes = [];
    const stroke: (this: CanvasRenderingContext2D, path?: Path2D) => void = CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, path?: Path2D) {
      w.__strokes.push(this.getLineDash().length ? 'dashed' : 'solid');
      return path ? stroke.call(this, path) : stroke.call(this);
    };
  });
  await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
}
const injectionDrained = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);

test.describe('static camera practice through the injected fixture tracker', () => {
  test('six framed correct observations complete a prototype match with a target and live guide', async ({ page }) => {
    await watchSideEffects(page);
    await injectAndOpen(page, observations(6, framed(letterA)));
    await enableCamera(page);

    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(page.getByText('Phase: COMPLETED', { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Target and live hand guide' })).toBeVisible();
    const strokes = await page.evaluate(() => (window as unknown as { __strokes: string[] }).__strokes);
    expect(strokes).toContain('dashed');
    expect(strokes).toContain('solid');
    await expect(page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true })).toBeVisible();
    expect(await sideEffects(page)).toEqual({ camera: 0, storage: [] });
  });

  test('five observations reach MATCHED without completing', async ({ page }) => {
    await injectAndOpen(page, observations(5, framed(letterA)));
    await enableCamera(page);
    await injectionDrained(page);
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
  });

  test('a wrong thumb never completes', async ({ page }) => {
    const wrist = framed(letterA).landmarks[0];
    const wrongThumb = framed(letterA, (p, i) => (i >= 1 && i <= 4 ? { x: wrist.x, y: wrist.y + i * 0.045, z: 0 } : p));
    await injectAndOpen(page, observations(6, wrongThumb));
    await enableCamera(page);
    await injectionDrained(page);
    await expect(page.getByText('Phase: ALIGNING', { exact: true })).toBeVisible();
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
  });

  test('a reflected LEFT hand is refused with RIGHT selected', async ({ page }) => {
    await injectAndOpen(page, observations(6, framed(letterA, reflected), 'LEFT'));
    await enableCamera(page);
    await expect(page.getByRole('status')).toHaveText('Use the selected hand or change the practice hand');
    await injectionDrained(page);
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
  });

  test('a reflected LEFT hand completes with Practice with left hand pressed', async ({ page }) => {
    await injectAndOpen(page, observations(6, framed(letterA, reflected), 'LEFT'));
    const leftHand = page.getByRole('button', { name: 'Practice with left hand', exact: true });
    await expect(leftHand).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('Selected practice hand: Right hand', { exact: true })).toBeVisible();
    await leftHand.click();
    await expect(leftHand).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Selected practice hand: Left hand', { exact: true })).toBeVisible();
    await enableCamera(page);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('the camera notice asks which hand: Left hand is used at once and remembered for every camera screen', async ({ page }) => {
    await answerCameraOfferMyself(page);
    await injectAndOpen(page, observations(6, framed(letterA, reflected), 'LEFT'));
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    const consent = page.getByRole('dialog', { name: 'Turn on the camera?' });
    const hands = consent.getByRole('group', { name: 'Which hand do you sign with?' });
    await expect(hands.getByRole('radio', { name: 'Right hand' })).toBeChecked();
    await hands.getByRole('radio', { name: 'Left hand' }).check();
    await consent.getByRole('button', { name: 'Use the camera', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(page.getByRole('button', { name: 'Practice with left hand', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('handson.hand'))).toBe('LEFT');
    // Another screen (a lesson's camera, here after a reload) starts with the left hand too.
    await page.reload();
    await expect(page.getByText('Selected practice hand: Left hand', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Practice with left hand', exact: true }).click(); // back to the right hand
    expect(await page.evaluate(() => localStorage.getItem('handson.hand'))).toBe('RIGHT');
  });
});

test.describe('bad observations and discontinuities cannot earn hold time', () => {
  const at = (timestampMs: number, extra: object = {}) => ({
    timestampMs,
    inferenceMs: 20,
    frame: framed(letterA),
    handedness: 'RIGHT',
    luminance: { meanLuminance: 0.6 },
    ...extra,
  });
  const selfCheck = (page: Page) => page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true });
  const enable = (page: Page) => enableCamera(page);

  const dark = (t: number) => at(t, { luminance: { meanLuminance: 0.05 } });

  test('one dark frame only pauses the hold (its time does not count): the match still completes', async ({ page }) => {
    // 240ms held, one dark frame (inside the 250ms grace), then 160ms more: 400ms of matching frames.
    await injectAndOpen(page, [...[0, 80, 160, 240].map((t) => at(t)), dark(320), at(400), at(480)]);
    await enable(page);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('low light for longer than the grace shows its advice and the hold starts over', async ({ page }) => {
    // 320ms held, 320ms dark (past the grace), then only 320ms more: not enough after the reset.
    await injectAndOpen(page, [...[0, 80, 160, 240, 320].map((t) => at(t)), ...[400, 480, 560, 640].map(dark)]);
    await enable(page);
    await injectionDrained(page);
    await expect(page.getByText('Move to a brighter area.', { exact: true })).toBeVisible();
    await expect(page.getByText('Phase: ALIGNING', { exact: true })).toBeVisible();
    await expect(selfCheck(page)).toBeVisible();

    await page.evaluate((records) => {
      (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...records);
    }, [720, 800, 880, 960].map((t) => at(t)));
    await injectionDrained(page);
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
    await expect(page.getByText('Ready to practice.', { exact: true })).toBeVisible();
  });

  test('a 190ms gap still counts toward the hold', async ({ page }) => {
    await injectAndOpen(page, [0, 80, 160, 350, 430].map((t) => at(t)));
    await enable(page);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('a gap over 200ms, slow inference, or broken records never complete or throw', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await injectAndOpen(page, [
      ...[0, 80, 160].map((t) => at(t)),
      at(361), // gap 201ms
      at(441),
      at(521, { inferenceMs: 161 }),
      at(601),
      at(Number.NaN),
      {},
      at(681, { frame: { width: 1 } }),
      at(761),
      at(841),
    ]);
    await enable(page);
    await injectionDrained(page);
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
    await expect(selfCheck(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Retry clears a completed match and the used-up injection never repeats it', async ({ page }) => {
    await injectAndOpen(page, observations(6, framed(letterA)));
    await enable(page);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByText('Phase: IDLE', { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
    await expect(page.getByText('Phase: IDLE', { exact: true })).toBeVisible();
    await expect(selfCheck(page)).toBeVisible();
  });
});

test.describe('slow-device watchdog through the injected fixture tracker', () => {
  const SLOW_NOTICE = 'This device is processing slowly. You can switch to Camera-Free Self-Check Mode.';
  const timed = (inferenceMs: number) =>
    Array.from({ length: 10 }, (_, i) => ({ timestampMs: i * 80, inferenceMs, frame: null, handedness: null, luminance: { meanLuminance: 0.6 } }));

  test('ten detections averaging 101ms show the non-blocking notice beside the quality advice', async ({ page }) => {
    await injectAndOpen(page, timed(101));
    await enableCamera(page);
    await expect(page.getByText(SLOW_NOTICE, { exact: true })).toBeVisible();
    await expect(page.getByText('Place one hand in view.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true })).toBeVisible();
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
  });

  test('ten detections of exactly 100ms keep the normal cadence and show no notice', async ({ page }) => {
    await injectAndOpen(page, timed(100));
    await enableCamera(page);
    await injectionDrained(page);
    await expect(page.getByText('Place one hand in view.', { exact: true })).toBeVisible();
    await expect(page.getByText(SLOW_NOTICE)).toHaveCount(0);
  });

  test('shows hold progress, reaching 100% on completion', async ({ page }) => {
    await injectAndOpen(page, observations(6, framed(letterA)));
    await expect(page.getByText(/^Hold progress:/)).toHaveCount(0); // camera not running yet
    await enableCamera(page);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(page.getByText('Hold progress: 100%', { exact: true })).toBeVisible();
  });
});

test.describe('interruptions and theme changes through the injected fixture tracker', () => {
  const push = (page: Page, records: unknown[]) =>
    page.evaluate((r) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...r), records);

  test('background time never completes a hold: after hiding, the hold restarts from zero', async ({ page }) => {
    await injectAndOpen(page, observations(5, framed(letterA)));
    await enableCamera(page);
    await injectionDrained(page);
    await expect(page.getByText('Hold progress: 80%', { exact: true })).toBeVisible();
    await setVisibility(page, 'hidden');
    await expect(page.getByRole('status')).toHaveText('Camera paused. Select Enable camera to continue.');
    await setVisibility(page, 'visible');
    // One more matching sample 60s later, after an explicit Enable: a fresh delta-0 start, not a completed hold.
    await push(page, [{ ...observations(1, framed(letterA))[0], timestampMs: 60_000 }]);
    await enableCamera(page);
    await injectionDrained(page);
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await expect(page.getByText('Hold progress: 0%', { exact: true })).toBeVisible();
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
  });

  test('switching to high contrast repaints the guide strokes without resetting progress', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __colors: string[] };
      w.__colors = [];
      const stroke: (this: CanvasRenderingContext2D, path?: Path2D) => void = CanvasRenderingContext2D.prototype.stroke;
      CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, path?: Path2D) {
        w.__colors.push(String(this.strokeStyle));
        return path ? stroke.call(this, path) : stroke.call(this);
      };
    });
    await injectAndOpen(page, observations(5, framed(letterA)));
    await enableCamera(page);
    await injectionDrained(page);
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'High contrast', exact: true }).click();
    await page.evaluate(() => ((window as unknown as { __colors: string[] }).__colors.length = 0));
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __colors: string[] }).__colors))
      .toEqual(expect.arrayContaining(['#00ffff', '#00ff00']));
    await expect(page.getByText('Phase: MATCHED', { exact: true })).toBeVisible();
    await expect(page.getByText('Hold progress: 80%', { exact: true })).toBeVisible();
  });
});

test.describe('guide before the camera starts', () => {
  test('shows an empty 320x240 guide and its legend at the notice, before any camera request', async ({ page }) => {
    await watchSideEffects(page);
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    const guide = page.getByRole('img', { name: 'Target and live hand guide' });
    await expect(guide).toBeVisible();
    await expect(guide).toHaveAttribute('width', '320');
    await expect(guide).toHaveAttribute('height', '240');
    await expect(page.getByText('Guide: dashed line is the target hand, solid line is your hand.', { exact: true })).toBeVisible();
    expect(await sideEffects(page)).toEqual({ camera: 0, storage: [] });
  });
});

test.describe('status line placement', () => {
  test('the pause notice is visible without scrolling on a laptop-sized window', async ({ page }) => {
    await page.setViewportSize({ width: 1093, height: 520 }); // a 1366x768 laptop at 125% Windows scaling, minus browser chrome
    await injectAndOpen(page, observations(3, framed(letterA)));
    await enableCamera(page);
    await injectionDrained(page);
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('status')).toHaveText('Camera paused. Select Enable camera to continue.');
    await expect(page.getByRole('status')).toBeInViewport();
  });

  test('a completed hold still says the camera paused when the tab is hidden', async ({ page }) => {
    await injectAndOpen(page, observations(6, framed(letterA)));
    await enableCamera(page);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await setVisibility(page, 'hidden');
    await expect(page.getByRole('status')).toHaveText(`${PROTOTYPE_MATCH}. Camera paused. Select Enable camera to continue.`);
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
  });
});

test.describe('practice layout (Neon pass 4)', () => {
  test('a camera sign: the camera stage leads, its reference beside it; a phrase: the video first, the self-check beside it', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    const stage = page.getByRole('region', { name: 'Camera practice' });
    const reference = page.getByRole('article', { name: 'A', exact: true });
    await expect(stage.getByText('Your camera shows here once you turn it on.')).toBeVisible();
    await expect(stage.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    await expect(stage.getByRole('button', { name: 'Practice with left hand', exact: true })).toBeVisible();
    expect((await stage.boundingBox())!.x).toBeLessThan((await reference.boundingBox())!.x);

    await page.goto('/?module=everyday-greetings&practice=goodbye');
    await page.getByRole('button', { name: 'Switch to Self-Check Mode (No Camera)', exact: true }).click();
    const video = page.getByRole('article', { name: 'GOODBYE', exact: true });
    const selfCheck = page.getByRole('region', { name: 'Camera-Free Self-Check Mode' });
    await expect(selfCheck.getByRole('button', { name: 'I practiced this reference', exact: true })).toBeVisible();
    expect((await video.boundingBox())!.x).toBeLessThan((await selfCheck.boundingBox())!.x);
  });
});
