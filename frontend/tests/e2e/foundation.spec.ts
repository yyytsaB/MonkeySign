import { expect, test, type Page } from './support/fixtures';

const MODULES = ['FSL Alphabet: A–M', 'FSL Alphabet: N–Z', 'Everyday Greetings', 'Common Phrases'];
const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
/** The module page's line over its photo tiles. */
const TILES_NOTE = /^Prototype references, pending FSL educator review\./;
const SYNTHETIC_NOTICE = 'Synthetic demonstration — not an FSL teaching reference';

// Records any camera request so tests can prove M0 never asks for one.
async function trackCameraRequests(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __cameraRequests: number };
    w.__cameraRequests = 0;
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => {
        w.__cameraRequests += 1;
        throw new DOMException('blocked by test', 'NotAllowedError');
      };
    }
  });
}

test.describe('FSL module dashboard', () => {
  test('lists the four FSL modules without requesting a camera', async ({ page }) => {
    await trackCameraRequests(page);
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
    await expect(page.getByText('Filipino Sign Language (FSL)', { exact: true })).toBeVisible();
    for (const title of MODULES) {
      await expect(page.getByRole('button', { name: `Open ${title}`, exact: true })).toBeVisible();
    }
    await expect(page.locator('video, img:not(.mascot, .vine-img, .hero-vine, .wallet-pass-art)')).toHaveCount(0); // no sign media until a module opens (Mon, his vines and the store card's Brownout Pass are decoration)
    expect(await page.evaluate(() => (window as unknown as { __cameraRequests: number }).__cameraRequests)).toBe(0);
  });

  test('sign videos play by themselves and loop (muted, controls to pause); in a grid only while pointed at; never with reduced motion', async ({ page }) => {
    const state = (video: import('@playwright/test').Locator) =>
      video.evaluate((v: HTMLVideoElement) => ({ loop: v.loop, muted: v.muted, controls: v.controls, playing: !v.paused }));
    // One sign on screen (Practice's reference card): it plays and loops.
    await page.goto('/?module=everyday-greetings&practice=hello');
    const reference = page.getByRole('article', { name: 'HELLO' }).locator('video');
    await expect.poll(() => state(reference)).toEqual({ loop: true, muted: true, controls: true, playing: true });
    // A grid of signs (the module page): still until pointed at, so the page never fills with moving videos.
    await page.goto('/?module=everyday-greetings');
    const tile = page.getByRole('article', { name: 'HELLO' }).locator('video');
    await expect.poll(() => tile.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
    expect(await state(tile)).toEqual({ loop: true, muted: true, controls: true, playing: false });
    await tile.hover();
    await expect.poll(async () => (await state(tile)).playing).toBe(true);
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await state(tile)).playing).toBe(false);
    // Reduced motion: nothing plays until Play is pressed.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?module=everyday-greetings&practice=hello');
    await expect.poll(() => reference.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
    expect(await state(reference)).toEqual({ loop: true, muted: true, controls: true, playing: false });
  });

  test('shows bilingual prototype cards with working captioned media', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Open Everyday Greetings', exact: true }).click();

    // The module page shows each sign as a photo tile; one line says what the pictures are.
    await expect(page.getByRole('heading', { level: 2, name: 'Everyday Greetings' })).toBeFocused();
    await expect(page.getByText('Pang-araw-araw na pagbati', { exact: true })).toBeVisible();
    await expect(page.getByText(TILES_NOTE)).toBeVisible();
    const tile = page.getByRole('article', { name: 'HELLO' });
    // No sign is on the synthetic placeholder any more: Goodbye shows the team recording.
    await expect(page.getByText(SYNTHETIC_NOTICE)).toHaveCount(0);
    await expect(page.getByRole('article', { name: 'GOODBYE' }).locator('video')).toHaveAttribute('src', '/media/team/goodbye.webm');
    const video = tile.locator('video');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
    await expect
      .poll(() =>
        video.evaluate((v: HTMLVideoElement) => {
          const track = v.textTracks[0];
          return track ? `${track.mode}:${track.cues?.length ?? 0}` : 'none';
        }),
      )
      .toMatch(/^showing:[1-9]/);
    // The module list itself never completes a sign or opens a camera.
    await expect(page.getByRole('button', { name: /complete|camera/i })).toHaveCount(0);
    await expect(tile.getByRole('button', { name: 'Practice Hello', exact: true })).toBeVisible();

    // The full card (meanings, label, source) is in the Sign Dictionary.
    await page.goto('/');
    await page.getByRole('button', { name: 'Sign Dictionary', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search signs' }).fill('hello');
    const hello = page.getByRole('article', { name: 'HELLO' });
    await expect(hello.getByText('Kumusta', { exact: true })).toBeVisible();
    await expect(hello.getByText('Hello', { exact: true })).toBeVisible();
    await expect(hello.getByText(PROTOTYPE_BADGE, { exact: true })).toBeVisible();
    // A real signer video (FSL-105, unreviewed) is not labelled synthetic; it names and links its source.
    await expect(hello.getByText(SYNTHETIC_NOTICE)).toHaveCount(0);
    await expect(hello.getByRole('link', { name: /FSL-105 dataset .* HELLO/ })).toHaveAttribute(
      'href',
      'https://data.mendeley.com/datasets/48y2y99mb9/2',
    );
    await expect(hello.getByText(/reviewed by/i)).toHaveCount(0);
  });

  test('alphabet cards load their illustration', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Open FSL Alphabet: A–M', exact: true }).click();
    const image = page.getByRole('article', { name: 'A' }).getByRole('img');
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  });

  test('keyboard users can open a module and return with Escape or Back', async ({ page }) => {
    await page.goto('/');
    const open = page.getByRole('button', { name: 'Open Common Phrases', exact: true });
    await open.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Common Phrases' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();

    await page.keyboard.press('Space');
    await expect(page.getByRole('heading', { level: 2, name: 'Common Phrases' })).toBeFocused();
    await page.getByRole('button', { name: 'Back to modules', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(open).toBeFocused();
  });
});

test.describe('direct module links', () => {
  test('returning from a linked module focuses that module button', async ({ page }) => {
    await page.goto('/?module=common-phrases');
    await expect(page.getByRole('heading', { level: 2, name: 'Common Phrases' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Open Common Phrases', exact: true })).toBeFocused();
  });
});

test.describe('hosted visibility', () => {
  test('prototype cards follow the exact reviewed-only flag', async ({ page }, testInfo) => {
    const reviewedOnly = testInfo.project.name === 'reviewed-only';

    await page.goto('/');
    for (const title of MODULES) {
      await expect(page.getByRole('button', { name: `Open ${title}`, exact: true })).toHaveCount(reviewedOnly ? 0 : 1);
    }

    await page.goto('/?module=everyday-greetings');
    if (reviewedOnly) {
      await expect(page.getByText('Reviewed teaching references are not available yet', { exact: true })).toBeVisible();
      await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toHaveCount(0);
      await expect(page.getByText(TILES_NOTE)).toHaveCount(0);
    } else {
      await expect(page.getByRole('heading', { level: 2, name: 'Everyday Greetings' })).toBeVisible();
      await expect(page.getByText(TILES_NOTE)).toHaveCount(1);
    }
  });
});

test.describe('high contrast theme', () => {
  const rootTheme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

  test('applies and persists high contrast across reloads', async ({ page }) => {
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'High contrast', exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(await rootTheme(page)).toBe('standard');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(await rootTheme(page)).toBe('high-contrast');
    expect(await page.evaluate(() => localStorage.getItem('handson.theme'))).toBe('high-contrast');

    await page.reload();
    await expect(page.getByRole('button', { name: 'High contrast', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await rootTheme(page)).toBe('high-contrast');
  });

  test('treats an unknown stored value as standard', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('handson.theme', 'neon'));
    await page.goto('/');
    expect(await rootTheme(page)).toBe('standard');
  });

  for (const mode of ['methods throw', 'getter throws'] as const) {
    test(`still works when storage ${mode}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript((m) => {
        if (m === 'getter throws') {
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('denied', 'SecurityError');
            },
          });
        } else {
          Storage.prototype.getItem = () => {
            throw new DOMException('denied', 'SecurityError');
          };
          Storage.prototype.setItem = () => {
            throw new DOMException('denied', 'SecurityError');
          };
        }
      }, mode);
      await page.goto('/');

      expect(await rootTheme(page)).toBe('standard');
      await page.getByRole('button', { name: 'High contrast', exact: true }).click();
      expect(await rootTheme(page)).toBe('high-contrast');
      await page.getByRole('button', { name: 'Open Everyday Greetings', exact: true }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Everyday Greetings' })).toBeFocused();
      expect(errors).toEqual([]);
    });
  }
});
