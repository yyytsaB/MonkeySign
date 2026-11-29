// The shared test: like Playwright's, plus one rule for the camera offer that now opens as a dialog at the start of
// every lesson and Daily Review (the design pass, Nov 29). Tests about something else put it off ("Decide later")
// whenever it is in the way, which is what ignoring the old inline offer did. Tests about the offer itself call
// answerCameraOfferMyself(page) first and answer it explicitly.
import { test as base, type Page } from '@playwright/test';

export * from '@playwright/test';

/** The camera offer at the start of a lesson or review. */
export const cameraOffer = (page: Page) => page.getByRole('dialog', { name: /^Use the camera in this (lesson|review)\?$/ });

export const test = base.extend<{ cameraOfferPutOff: void }>({
  cameraOfferPutOff: [
    async ({ page }, use) => {
      await page.addLocatorHandler(cameraOffer(page), async (offer) => {
        await offer.getByRole('button', { name: 'Decide later', exact: true }).click();
      });
      await use();
    },
    { auto: true },
  ],
});

/** From here on the test answers the camera offer itself. */
export const answerCameraOfferMyself = (page: Page) => page.removeLocatorHandler(cameraOffer(page));
