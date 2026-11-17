import { expect, test, type Page } from '@playwright/test';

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
  test('a static sign shows the privacy notice and completes a self-check without camera or storage', async ({ page }) => {
    await watchSideEffects(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Open FSL Alphabet: A–M', exact: true }).click();
    await page.getByRole('button', { name: 'Practice Letter A', exact: true }).click();

    await expect(page.getByRole('heading', { level: 2, name: 'Practice Letter A' })).toBeFocused();
    await expect(page.getByText(PROTOTYPE_BADGE, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await expect(page.getByText(NOTICE_EN)).toBeVisible();
    await expect(page.getByText(NOTICE_FIL)).toBeVisible();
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

  test('a self-check-video sign enters self-check directly and never offers the camera', async ({ page }) => {
    await watchSideEffects(page);
    await page.goto('/?module=everyday-greetings');
    await page.getByRole('button', { name: 'Practice Hello', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Camera-Free Self-Check Mode' })).toBeVisible();
    await expect(page.getByText(/facial expressions .* not automatically scored/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /camera/i })).toHaveCount(0);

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
