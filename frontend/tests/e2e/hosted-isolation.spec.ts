import { answerBossOfferWithout, answerSpeedrunOfferWithout, enableCamera, expect, test, type Page, type TestInfo } from './support/fixtures';
import { answer, cont, LESSON_DONE, prompt, solve, start, status, tileFor } from './support/lessonSteps';
import { framed, letterA, observations } from './support/practiceFixtures';

// Production builds only (see playwright.production.config.ts); the dev server honours the test hook on purpose.
const productionOnly = (testInfo: TestInfo) => test.skip(!testInfo.project.name, 'hosted builds only');
const reviewedOnly = (testInfo: TestInfo) => testInfo.project.name === 'reviewed-only';

const PRACTICE_A = '/?module=alphabet-a-m&practice=alphabet-a';
const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';
const DENIED = 'Camera permission was denied. Allow camera access for this site and try again, or use Camera-Free Self-Check Mode.';

// SYNTHETIC_TEST_ONLY: enough matching Letter A observations to complete if the hook were honoured.
const matching = observations(6, framed(letterA));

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
      return { camera: w.__cameraRequests, storage: [...new Set(w.__storageWrites)] }; // keys written, in first-write order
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
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0); // opens with the camera
    await enableCamera(page); // the consent dialog (with the notice), then the real permission request
    await expect(page.getByRole('status')).toHaveText(DENIED);
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
    expect(await effects()).toEqual({ camera: 1, storage: [] });
    expect(uploads).toEqual([]);
  });

  test('a camera practice page downloads the hand tracker before Enable, but never with Data Saver on', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    test.skip(reviewedOnly(testInfo), 'no camera signs in a reviewed-only build');
    const models: string[] = [];
    page.on('request', (r) => r.url().endsWith('/mediapipe/hand_landmarker.task') && models.push(r.url()));
    const { uploads, effects } = await watch(page);
    await page.goto(PRACTICE_A);
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    await expect.poll(() => models.length).toBe(1);
    expect(await effects()).toEqual({ camera: 0, storage: [] });

    models.length = 0;
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    await page.reload();
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    await page.waitForTimeout(1000); // time for a warm-up that must not happen
    expect(models).toEqual([]);
    expect(uploads).toEqual([]);
  });

  test('ignores the DEV crash trigger: the app keeps running', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('handson:dev-crash')));
    await page.waitForTimeout(300);
    await expect(page.getByRole('heading', { name: 'Something went wrong' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
  });

  test('never renders the recorder or file capture, even with their query', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    await page.goto(`${PRACTICE_A}&devRecord=1`);
    // The practice page (an activity: no app header), or home where prototype signs are hidden.
    await expect(page.getByRole('heading', { name: /^(Practice Letter A|Learn Filipino Sign Language)$/ })).toBeVisible();
    for (const text of [/Development pose recorder/, /Capture from image or video file/, /Download reference pose JSON/, /Source title/]) {
      await expect(page.getByText(text)).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: /download/i })).toHaveCount(0);
  });

  test('the alphabet run is hosted for team testing: notice first, test hook ignored, real camera required', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto('/?alphabetRun=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Alphabet run' })).toBeVisible();
    if (reviewedOnly(testInfo)) {
      // Every letter is still a prototype: nothing to run in a reviewed-only build.
      await expect(page.getByText('No camera-scored alphabet letters are available.', { exact: true })).toBeVisible();
      return;
    }
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await expect(page.getByText('Prototype reference — pending FSL educator review', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Camera permission was denied. Allow camera access for this site and try again.');
    await expect(page.getByRole('button', { name: 'Try camera again', exact: true })).toBeVisible();
    await expect(page.getByText('Signed so far: none', { exact: true })).toBeVisible();
    expect(await effects()).toEqual({ camera: 1, storage: [] });
    expect(uploads).toEqual([]);
  });

  test('lessons and quizzes: absent in a reviewed-only build; labelled prototypes elsewhere, storing only the settings and the progress record', async ({
    page,
  }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto('/?module=everyday-greetings');
    if (reviewedOnly(testInfo)) {
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      for (const name of [/^Start Lesson/, /Module quiz/, /Bonus round/]) await expect(page.getByRole('button', { name })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Lessons' })).toHaveCount(0);
      expect(await effects()).toEqual({ camera: 0, storage: [] });
      expect(uploads).toEqual([]);
      return;
    }
    await page.getByRole('button', { name: 'Classroom Mode', exact: true }).click();
    await page.getByRole('button', { name: 'High contrast', exact: true }).click();
    await start(page, 1).click();
    while (!/ complete — /.test((await status(page).textContent()) ?? '')) {
      if ((await prompt(page).count()) === 0) await cont(page).click();
      else await solve(page);
    }
    await expect(status(page)).toHaveText(LESSON_DONE(1, 7, 7));
    await page.getByRole('button', { name: 'Back to lessons', exact: true }).click();
    await page.getByRole('button', { name: 'Start Module quiz', exact: true }).click();
    for (let n = 0; n < 3; n++) {
      await answer(page, true);
      await cont(page).click();
    }
    await expect(status(page)).toHaveText('3 of 3 correct — prototype quiz, not a verified FSL result');
    expect(await effects()).toEqual({ camera: 0, storage: ['handson.tone', 'handson.theme', 'handson.progress'] });
    expect(uploads).toEqual([]);
  });

  test('motion greetings: hidden in a reviewed-only build; elsewhere a labelled prototype that asks for the real camera', async ({
    page,
  }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto('/?module=everyday-greetings&practice=hello');
    if (reviewedOnly(testInfo)) {
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toHaveCount(0);
      return;
    }
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Hello' })).toBeFocused();
    await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(DENIED); // the pre-set test hook is ignored
    await expect(page.getByText(PROTOTYPE_MATCH)).toHaveCount(0);
    expect(await effects()).toEqual({ camera: 1, storage: [] });
    expect(uploads).toEqual([]);
    // The other three motion signs are labelled prototypes that offer the camera too.
    for (const [module, id, name] of [
      ['common-phrases', 'understand', 'Understand'],
      ['common-phrases', 'yes', 'Yes'],
      ['common-phrases', 'no', 'No'],
    ]) {
      await page.goto(`/?module=${module}&practice=${id}`);
      await expect(page.getByRole('heading', { level: 2, name: `Practice ${name}` })).toBeFocused();
      await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    }
  });

  test('games: none in a reviewed-only build; elsewhere labelled prototypes that upload nothing and store only progress', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
    await page.goto('/');
    if (reviewedOnly(testInfo)) {
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      for (const name of [/Speedrun/, /Boss Fight/]) await expect(page.getByRole('button', { name })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Games' })).toHaveCount(0);
      expect(await effects()).toEqual({ camera: 0, storage: [] });
      expect(uploads).toEqual([]);
      return;
    }
    // Speedrun by tiles to time-up.
    await page.getByRole('button', { name: 'Open Fingerspell Speedrun', exact: true }).click();
    await expect(page.getByText(/Prototype letters, pending FSL educator review/)).toBeVisible();
    await page.getByRole('button', { name: 'Start Speedrun', exact: true }).click();
    await answerSpeedrunOfferWithout(page);
    const word = /“(.+)”/.exec((await page.locator('#speedrun-word').textContent()) ?? '')![1];
    await tileFor(page, word[0]).click();
    await page.clock.runFor(61_000);
    await expect(status(page)).toHaveText(/^1 letter signed, 0 words — Baguhan \(prototype run, draft word list, not a verified FSL result\)$/);
    await page.keyboard.press('Escape');
    // Boss Fight after the greetings lesson (card pick; the camera is never asked for).
    await page.getByRole('button', { name: 'Open Everyday Greetings', exact: true }).click();
    await start(page, 1).click();
    while (!/ complete — /.test((await status(page).textContent()) ?? '')) {
      if ((await prompt(page).count()) === 0) await cont(page).click();
      else await solve(page);
    }
    await page.getByRole('button', { name: 'Back to lessons', exact: true }).click();
    await page.getByRole('button', { name: 'Start Boss Fight', exact: true }).click();
    await expect(page.getByText(/Prototype prompts, pending FSL educator review/)).toBeVisible();
    await page.getByRole('button', { name: 'Start Boss Fight', exact: true }).click();
    await answerBossOfferWithout(page); // the camera offer before the fight: without, so it is never asked for
    if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) {
      await page.getByRole('button', { name: 'No camera? Pick instead', exact: true }).click();
    }
    await answer(page, true);
    await expect(status(page)).toHaveText('Hit! The boss loses 10 HP');
    expect(await effects()).toEqual({ camera: 0, storage: ['handson.progress'] });
    expect(uploads).toEqual([]);
  });

  // MediaPipe's hand tracker (tasks-vision 1.2.3) has its own usage log: a POST to odml.pa.googleapis.com every minute
  // while a tracker exists (found Dec 4, when a test ran its fake clock a minute past a camera question, which gets
  // the tracker ready). The page allows fetches to its own site only, so the log never leaves.
  test("the hand tracker's own usage log to Google never leaves the site, even after a minute", async ({ page }, testInfo) => {
    productionOnly(testInfo);
    test.skip(reviewedOnly(testInfo), 'no prototype lessons, so no camera question, in a reviewed-only build');
    const { uploads } = await watch(page);
    await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
    await page.goto('/?module=everyday-greetings');
    const built = page.waitForEvent('console', { predicate: (m) => m.text().includes('Graph successfully started running'), timeout: 30_000 });
    await start(page, 1).click(); // the lesson's camera question gets the tracker ready
    await built;
    await page.clock.runFor(61_000); // the log's minute
    await page.waitForTimeout(1500);
    expect(uploads).toEqual([]);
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

  test('progress, Daily Review and the store: none in a reviewed-only build; elsewhere nothing written until used', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto('/');
    if (reviewedOnly(testInfo)) {
      for (const name of ['Start Daily Review', 'Open Sari-Sari Store', 'Clear Device Progress']) {
        await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
      }
      expect(await effects()).toEqual({ camera: 0, storage: [] });
      return;
    }
    await expect(page.getByRole('region', { name: 'Your progress' })).toContainText('Progress is saved in this browser on this device only');
    await page.getByRole('button', { name: 'Open Sari-Sari Store', exact: true }).click();
    await page.getByRole('button', { name: 'Brownout Pass', exact: true }).click(); // its card in the store picture
    await expect(page.getByRole('button', { name: 'Buy Brownout Pass for 50 Barya', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape'); // closes the card
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Settings', exact: true }).click(); // device progress lives in Settings
    await page.getByRole('button', { name: 'Clear Device Progress', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, clear it', exact: true }).click();
    expect(await effects()).toEqual({ camera: 0, storage: [] }); // looking and clearing write nothing
    expect(uploads).toEqual([]);
  });

  test('progress backup: none in a reviewed-only build; elsewhere a download and a restore that upload nothing and store only progress', async ({
    page,
  }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto('/');
    if (reviewedOnly(testInfo)) {
      for (const name of ['Download my progress', 'Restore progress']) {
        await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
      }
      expect(await effects()).toEqual({ camera: 0, storage: [] });
      return;
    }
    await page.getByRole('button', { name: 'Settings', exact: true }).click(); // device progress lives in Settings
    const started = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download my progress', exact: true }).click();
    const file = await started;
    const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8'));
    expect(await effects()).toEqual({ camera: 0, storage: [] }); // downloading writes nothing
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Restore progress', exact: true }).click();
    await (await chooser).setFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.getByRole('button', { name: 'Yes, restore it', exact: true }).click();
    await expect(page.locator('#backup-message')).toHaveText(/^Progress restored from the backup of /);
    expect(await effects()).toEqual({ camera: 0, storage: ['handson.progress'] });
    expect(uploads).toEqual([]);
  });

  test('Sign Dictionary: none in a reviewed-only build; elsewhere searching stores and uploads nothing', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto('/');
    if (reviewedOnly(testInfo)) {
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign Dictionary', exact: true })).toHaveCount(0);
      return;
    }
    await page.getByRole('button', { name: 'Sign Dictionary', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search signs' }).fill('salamat');
    await expect(page.locator('#dictionary-count')).toHaveText('1 sign');
    await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toBeVisible();
    expect(await effects()).toEqual({ camera: 0, storage: [] });
    expect(uploads).toEqual([]);
  });

  test('Alphabet Finale: none in a reviewed-only build; elsewhere notice first, real camera on click only, nothing stored or uploaded', async ({
    page,
  }, testInfo) => {
    productionOnly(testInfo);
    // Both alphabet Boss Fights won (seeded before the watch starts, so the seed itself is not counted as a write).
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(
        'handson.progress',
        JSON.stringify({ v: 1, lessons: {}, cleared: ['alphabet-a-m', 'alphabet-n-z'], signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 } }),
      );
    });
    const { uploads, effects } = await watch(page);
    await page.goto('/');
    if (reviewedOnly(testInfo)) {
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /Alphabet Finale/ })).toHaveCount(0);
      expect(await effects()).toEqual({ camera: 0, storage: [] });
      expect(uploads).toEqual([]);
      return;
    }
    await page.getByRole('button', { name: 'Open Alphabet Finale', exact: true }).click();
    await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toBeVisible();
    await page.getByLabel('No cue cards').check();
    expect(await effects()).toEqual({ camera: 0, storage: [] }); // nothing asks for the camera before the click
    await enableCamera(page); // the consent dialog (with the notice), then the real permission request
    await expect(page.getByRole('status')).toHaveText('Camera permission was denied. Allow camera access for this site and try again.');
    await expect(page.getByText(/^Letter 1 of 26/)).toHaveCount(0); // the test hook is ignored: no run starts
    expect(await effects()).toEqual({ camera: 1, storage: [] });
    expect(uploads).toEqual([]);
  });

  test('nickname: none in a reviewed-only build; elsewhere kept only in the progress record, never uploaded or in the URL or title', async ({
    page,
  }, testInfo) => {
    productionOnly(testInfo);
    // Every alphabet lesson done (seeded before the watch starts, so the seed itself is not counted as a write).
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(
        'handson.progress',
        JSON.stringify({ v: 1, lessons: { 'alphabet-a-m': [1, 2, 3], 'alphabet-n-z': [1, 2, 3] }, cleared: [], signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 } }),
      );
    });
    const { uploads, effects } = await watch(page);
    await page.goto('/');
    if (reviewedOnly(testInfo)) {
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      await expect(page.getByText(/Nickname/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Choose a nickname', exact: true })).toHaveCount(0);
      expect(await effects()).toEqual({ camera: 0, storage: [] });
      return;
    }
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Settings').click(); // the Nickname line lives in Settings
    await button('Choose a nickname').click();
    // The camera path: asked only on the click after the notice; the DEV test hook is ignored (no letter is added).
    await button('Sign the letters with the camera').click();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    expect(await effects()).toEqual({ camera: 0, storage: [] });
    await button('Use the camera').click();
    await expect(page.getByText('Camera permission was denied. Allow camera access for this site and try again, or pick the letters instead.')).toBeVisible();
    for (const letter of 'JOY') await button(letter).click();
    await expect(page.getByText('Your nickname so far: J · O · Y')).toBeVisible();
    expect(await effects()).toEqual({ camera: 1, storage: [] }); // spelling writes nothing until it is saved
    await button('Done').click();
    await button('Yes, save it').click();
    await expect(page.getByText('Nickname: Joy')).toBeVisible();
    await button('Home').click();
    await expect(page.getByText('Kumusta, Joy!')).toBeVisible();
    expect(await effects()).toEqual({ camera: 1, storage: ['handson.progress'] });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('handson.progress') ?? '{}').nickname)).toBe('JOY');
    expect(page.url()).not.toMatch(/joy/i);
    expect(await page.title()).not.toMatch(/joy/i);
    expect(uploads).toEqual([]);
  });

  test('evaluation page: hosted but never linked, writes and uploads nothing; ignored in a reviewed-only build', async ({ page }, testInfo) => {
    productionOnly(testInfo);
    const { uploads, effects } = await watch(page);
    await page.goto('/');
    await expect(page.locator('a[href*="evaluation"]')).toHaveCount(0); // not linked from the app
    await expect(page.getByText(/evaluation/i)).toHaveCount(0);
    await page.goto('/?evaluation=1');
    if (reviewedOnly(testInfo)) {
      // The parameter is ignored: the normal app shows, with no evaluation page and nothing written.
      await expect(page.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: 'Evaluation' })).toHaveCount(0);
      await expect(page.getByLabel('Participant code')).toHaveCount(0);
      expect(await effects()).toEqual({ camera: 0, storage: [] });
      return;
    }
    await expect(page.getByRole('heading', { level: 1, name: 'Evaluation' })).toBeVisible();
    await page.getByLabel('Participant code').selectOption('P01');
    await page.getByRole('button', { name: 'SUS questionnaire', exact: true }).click();
    for (let n = 0; n < 10; n++) await page.locator('fieldset').nth(n).getByRole('radio').nth(2).check();
    await page.getByRole('button', { name: 'Save answers', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('SUS questionnaire saved on this page.');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV', exact: true }).click()]);
    expect(download.suggestedFilename()).toMatch(/^monkeysign-evaluation-P01-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(await effects()).toEqual({ camera: 0, storage: [] }); // answers lived in memory only
    expect(uploads).toEqual([]);
  });
});
