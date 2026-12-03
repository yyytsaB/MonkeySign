import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo, enableCamera } from './support/fixtures';
import { cont, start } from './support/lessonSteps';
import { expectWallet } from './support/wallet';

// Offline use (production builds only, see playwright.production.config.ts): after one visit with internet the site,
// its lessons and saved progress open without it; the hand tracker works offline once it has been downloaded.
test.use({ serviceWorkers: 'allow' });

const READY = 'This site now works offline on this device.';
const OFFLINE = 'You are offline. Lessons and saved progress still work.';
const ALLOWED_KEYS = ['handson.theme', 'handson.tone', 'handson.hand', 'handson.progress', 'handson.welcome'];
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The lessons, games and dictionary need prototype content: the plain hosted build only. */
const hostedOnly = (testInfo: TestInfo) => test.skip(testInfo.project.name !== 'hosted', 'the hosted build only');

const cacheNames = (page: Page) => page.evaluate(() => caches.keys());
const storageKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage));
/** "Works offline" is reported in Settings (device progress); the offline line itself shows on every page. */
const readyLine = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  return page.getByText(READY, { exact: true });
};

/** First visit with internet: waits until the worker has cached the site and controls the page. */
async function visitOnline(page: Page, path = '/') {
  await page.goto(path);
  await expect(await readyLine(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

test.describe('hosted visibility: works offline', () => {
  test('after one visit the home page, saved progress, the dictionary and a lesson open offline', async ({ page, context }, testInfo) => {
    hostedOnly(testInfo);
    const record = { v: 1, lessons: {}, cleared: [], signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 }, barya: 7, items: {} };
    await page.addInitScript((r) => localStorage.getItem('handson.progress') ?? localStorage.setItem('handson.progress', JSON.stringify(r)), record);
    const uploads: string[] = [];
    context.on('request', (r) => r.method() !== 'GET' && uploads.push(`${r.method()} ${r.url()}`));
    await visitOnline(page);
    await expect(page.getByText(OFFLINE)).toHaveCount(0); // online: no offline line

    await context.setOffline(true);
    const reload = await page.reload();
    expect(reload?.fromServiceWorker()).toBe(true);
    await expect(page.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
    await expect(page.getByText(OFFLINE, { exact: true })).toBeVisible();
    await expectWallet(page, { barya: 7 });

    await button(page, 'Sign Dictionary').click();
    await page.getByRole('searchbox', { name: 'Search signs' }).fill('letter a');
    await expect(page.locator('#dictionary-count')).toHaveText('1 sign');
    const photo = page.getByRole('article').getByRole('img').first();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

    // A link with a query (here a module) also opens offline.
    const moduleLink = await page.goto('/?module=everyday-greetings');
    expect(moduleLink?.fromServiceWorker()).toBe(true);
    await start(page, 1).click();
    await expect(cont(page)).toBeVisible(); // the first sign's introduction, with its video from the cache
    const video = page.locator('video').first();
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= HTMLMediaElement.HAVE_METADATA)).toBe(true);

    expect((await storageKeys(page)).filter((k) => !ALLOWED_KEYS.includes(k))).toEqual([]);
    expect(uploads).toEqual([]);
  });

  test('the offline line shows when the page came from the cache, even if the browser still says it is online', async ({ page, context }, testInfo) => {
    hostedOnly(testInfo);
    // Chrome on Windows says "online" while any network adapter is up (VPN, WSL, Ethernet), with or without internet.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true }));
    await visitOnline(page);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText(OFFLINE, { exact: true })).toBeVisible();

    await context.setOffline(false);
    await page.reload();
    await expect(await readyLine(page)).toBeVisible();
    await expect(page.getByText(OFFLINE, { exact: true })).toHaveCount(0);
  });

  test('the hand tracker, downloaded once with internet, starts the camera offline', async ({ page, context }, testInfo) => {
    hostedOnly(testInfo);
    // A fake camera (a plain bright canvas): the real tracker runs on it and finds no hand.
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 240, height: 240 });
        const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
        let tick = 0;
        setInterval(() => {
          ctx.fillStyle = `rgb(170, 170, ${170 + (tick++ % 2)})`;
          ctx.fillRect(0, 0, 240, 240);
        }, 30);
        return canvas.captureStream();
      };
    });
    await visitOnline(page);
    const practice = '/?module=alphabet-a-m&practice=alphabet-a';
    await page.goto(practice);
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible(); // the page warms the tracker
    // The page downloads the tracker (S1) through the worker, which keeps it.
    await expect.poll(async () => (await page.evaluate(() => caches.keys().then(async (keys) => {
      const all = await Promise.all(keys.map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)));
      return all.flat().filter((p) => p.startsWith('/mediapipe/')).sort();
    }))), { timeout: 60_000 }).toEqual(['/mediapipe/hand_landmarker.task', '/mediapipe/wasm/vision_wasm_internal.js', '/mediapipe/wasm/vision_wasm_internal.wasm']);

    await context.setOffline(true);
    await page.reload();
    await enableCamera(page);
    await expect(page.getByText(/^Phase:/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('status').filter({ hasText: /could not|failed/i })).toHaveCount(0);
  });

  test('a new build takes over once the old one is closed, and deletes the old cache', async ({ page, context }, testInfo) => {
    hostedOnly(testInfo);
    await visitOnline(page);
    const [current] = await cacheNames(page);
    expect(current).toMatch(/^handson-[0-9a-f]{12}$/);

    // Simulate the next deploy: the same files under a new build id.
    const worker = `.e2e-build/${testInfo.project.name}/sw.js`;
    const original = readFileSync(worker, 'utf8');
    const next = 'handson-000000000000';
    try {
      writeFileSync(worker, original.replace(current.slice('handson-'.length), next.slice('handson-'.length)));
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
      // The open tab keeps the old version (and its cache) while the new one waits.
      await expect.poll(() => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r?.waiting)))).toBe(true);
      expect(await cacheNames(page)).toContain(current);

      await page.close();
      const fresh = await context.newPage();
      await fresh.goto('/');
      await expect.poll(() => cacheNames(fresh)).toEqual([next]);
      await expect(await readyLine(fresh)).toBeVisible();
    } finally {
      writeFileSync(worker, original);
    }
  });
});
