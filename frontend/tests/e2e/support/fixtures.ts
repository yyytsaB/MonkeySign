// The shared test: like Playwright's, plus rules for the camera dialogs (the design pass, Nov 29; one consent dialog
// wherever the camera is chosen). Tests about something else get the old behaviour whenever a dialog is in the way:
// - the offer at the start of a lesson or Daily Review is put off ("Decide later"), as ignoring the old inline offer did;
// - the Boss Fight's offer before a fight is answered "Continue without the camera" (most fights are tested by card);
// - so is the Speedrun's offer before a run (most runs are spelled with the tiles);
// - "Turn on the camera?", which follows the test's own click on Enable camera, is confirmed ("Use the camera").
// Tests about a dialog itself call answerCameraOfferMyself(page) first and answer it explicitly.
// The cutscenes (the animation pass, Dec 1: the VS clash before a Boss Fight, the unlock shows) are skipped with a click
// and the celebrations that wait for Continue (the streak ignition, the milestone spotlight) are continued whenever one
// is in the way; tests about them call watchCutscenesMyself(page) first.
import { test as base, type Page } from '@playwright/test';

export * from '@playwright/test';

/** The camera offer at the start of a lesson or review. */
export const cameraOffer = (page: Page) => page.getByRole('dialog', { name: /^Use the camera in this (lesson|review)\?$/ });
/** The Boss Fight's camera offer, before the fight starts. */
export const bossCameraOffer = (page: Page) => page.getByRole('dialog', { name: 'Use the camera in this Boss Fight?' });
/** The Speedrun's camera offer, before the clock starts. */
export const speedrunCameraOffer = (page: Page) => page.getByRole('dialog', { name: 'Use the camera in this Speedrun?' });
/** The consent that follows an Enable camera click (camera steps, Practice, the Finale). */
export const cameraConsent = (page: Page) => page.getByRole('dialog', { name: 'Turn on the camera?' });
/** Any cutscene over the page (each skips on a click or Escape). */
export const cutscene = (page: Page) => page.locator('.cutscene');
/** A celebration dialog waiting for Continue (the streak ignition, the milestone spotlight). */
export const spotlight = (page: Page) => page.locator('dialog.spotlight[open]');

/**
 * A dialog rule's answer; tolerant, because a test's own helper may have answered the same dialog a moment ago. On a
 * slow, long run one press can miss (the dialog still opening): press again while it is still open, since Playwright
 * then waits for the dialog to close and never runs the rule a second time by itself.
 */
const click = (name: string) => async (dialog: import('@playwright/test').Locator) => {
  for (let tries = 0; tries < 3 && (await dialog.isVisible()); tries++) {
    await dialog
      .getByRole('button', { name, exact: true })
      .click({ timeout: 2000 })
      .catch(() => undefined);
  }
};

export const test = base.extend<{ cameraDialogsAnswered: void }>({
  cameraDialogsAnswered: [
    async ({ page }, use) => {
      await page.addLocatorHandler(cameraOffer(page), click('Decide later'));
      await page.addLocatorHandler(bossCameraOffer(page), click('Continue without the camera'));
      await page.addLocatorHandler(speedrunCameraOffer(page), click('Continue without the camera'));
      await page.addLocatorHandler(cameraConsent(page), click('Use the camera'));
      // Forced: a cutscene moves while it plays. Tolerant: it may end by itself a moment before the click.
      await page.addLocatorHandler(cutscene(page), (scene) => scene.click({ force: true, timeout: 2000 }).catch(() => undefined));
      await page.addLocatorHandler(spotlight(page), click('Continue'));
      await use();
    },
    { auto: true },
  ],
});

/** From here on the test answers every camera dialog itself. */
export async function answerCameraOfferMyself(page: Page) {
  await page.removeLocatorHandler(cameraOffer(page));
  await page.removeLocatorHandler(bossCameraOffer(page));
  await page.removeLocatorHandler(speedrunCameraOffer(page));
  await page.removeLocatorHandler(cameraConsent(page));
}

/** From here on the test watches (and skips) the cutscenes and celebrations itself. */
export async function watchCutscenesMyself(page: Page) {
  await page.removeLocatorHandler(cutscene(page));
  await page.removeLocatorHandler(spotlight(page));
}

/**
 * Enable camera, then (the first time on a screen) the consent dialog's "Use the camera". Use it where the test's
 * next step is not a Playwright action (pushing camera frames), which would never trigger the dialog rule.
 */
export async function enableCamera(page: Page) {
  const enable = page.getByRole('button', { name: 'Enable camera', exact: true });
  const consent = cameraConsent(page);
  await enable.click();
  // Either the consent dialog opens (first time on a screen) or the camera simply starts (the button goes). Polled
  // with instant reads: auto-waiting waits run the dialog rule, and two of them at once pressed "Use the camera" twice
  // (the second press landed on whatever lay under the closed dialog).
  let asked = false;
  for (const end = Date.now() + 3000; Date.now() < end; ) {
    if (await consent.isVisible()) {
      asked = true;
      break;
    }
    if (!(await enable.isVisible())) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  // Pressed in the page (not a Playwright click, which would first run the dialog rule and then find nothing left
  // to click while the camera frames already flow).
  // A plain script click: a locator would wait, run the dialog rule (which answers first), then wait for a button
  // already gone while the camera frames flow.
  if (asked)
    await page.evaluate(() => {
      const button = [...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
        (b) => b.textContent?.trim() === 'Use the camera',
      );
      button?.click();
    });
}

/** Boss Fights in this test start with the camera ("Use the camera" in the offer before the fight). */
export async function useCameraInBossFights(page: Page) {
  await page.removeLocatorHandler(bossCameraOffer(page));
  await page.addLocatorHandler(bossCameraOffer(page), click('Use the camera'));
}

/**
 * After Start Boss Fight: answer the camera offer "Continue without the camera" when the next step is only a check
 * (dialog rules run before actions, not before plain reads). Harmless if a rule already answered it.
 */
export async function answerBossOfferWithout(page: Page, offer = bossCameraOffer(page)) {
  await offer.waitFor({ state: 'visible', timeout: 3000 }).catch(() => undefined);
  await offer
    .getByRole('button', { name: 'Continue without the camera', exact: true })
    .click({ timeout: 2000 })
    .catch(() => undefined);
}

/** After Start Speedrun: the camera offer answered "Continue without the camera" (the tiles), as answerBossOfferWithout. */
export const answerSpeedrunOfferWithout = (page: Page) => answerBossOfferWithout(page, speedrunCameraOffer(page));
