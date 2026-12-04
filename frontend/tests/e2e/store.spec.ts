import { expect, test, type Locator, type Page } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { answer, finishLesson, prompt } from './support/lessonSteps';
import { expectWallet } from './support/wallet';

// The Sari-Sari Store: play coins (Barya) only, shelves opened by clearing modules, single-use items.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const seed = (page: Page, record: object) =>
  page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
const base = { v: 1, lessons: {}, signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 } };

// Mon's store (user's design, Nov 30): the items sit in the picture, glow when you can buy them, and hop and show
// their card on hover, focus or tap. On phones the picture is only a picture; the list under it is how you buy.
const spot = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const ITEMS = ['Brownout Pass', '3-in-1 Kape', 'Pamato', 'Pandesal']; // left to right along the counter
const openStore = async (page: Page) => {
  await page.goto('/');
  await button(page, 'Open Sari-Sari Store').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeFocused();
};

test.describe('Sari-Sari Store', () => {
  test('is closed until a module is cleared: each item says when it opens', async ({ page }) => {
    await openStore(page);
    await expect(page.getByText('0 Barya', { exact: true })).toBeVisible();
    await expect(page.getByText('Earned today 0 of 50', { exact: true })).toBeVisible();
    await expect(page.getByText('Modules cleared 0 of 4', { exact: true })).toBeVisible();
    await expect(page.getByText('Brownout Pass Locked: opens at 1 of 4 modules', { exact: true })).toBeVisible(); // the wallet card's item list
    await expect(spot(page, 'Brownout Pass')).toHaveAccessibleDescription('50 Barya. Opens when you clear 1 module. You have 0.');
    await expect(spot(page, 'Pamato')).toHaveAccessibleDescription('60 Barya. Opens when you clear every module. You have 0.');
    await spot(page, 'Brownout Pass').click();
    await expect(card(page, 'Brownout Pass')).toContainText('Opens when you clear 1 module');
    await expect(button(page, 'Buy Brownout Pass for 50 Barya')).toBeDisabled();
  });

  test('buys from open shelves with Barya; Mon thanks you; the purchase is saved; Escape returns to the store button', async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m', 'everyday-greetings'], barya: 60 });
    await openStore(page);
    await expect(page.getByText("Ano'ng bibilhin mo?")).toBeVisible();
    await spot(page, 'Pamato').hover();
    await expect(card(page, 'Pamato')).toContainText('Opens when you clear every module');
    await expect(button(page, 'Buy Pamato for 60 Barya')).toBeDisabled();
    await spot(page, 'Pandesal').hover();
    await expect(card(page, 'Pamato')).toHaveCount(0); // one card at a time
    await expect(card(page, 'Pandesal')).toContainText('One extra life in one Boss Fight.');
    await button(page, 'Buy Pandesal for 40 Barya').click();
    await expect(page.getByRole('status')).toHaveText('Bought Pandesal. Barya left: 20');
    await expect(page.getByText('Salamat po!')).toBeVisible();
    await expect(page.getByText('20 Barya', { exact: true })).toBeFocused(); // its Buy button went disabled: focus stays on the page
    await expect(button(page, '20 Barya — open the Sari-Sari Store')).toBeVisible(); // the header chip follows
    await expect(card(page, 'Pandesal')).toContainText('You have 1');
    await expect(page.getByText('Pandesal ×1 owned', { exact: true })).toBeVisible(); // the wallet card's item list follows
    await spot(page, '3-in-1 Kape').hover();
    await expect(card(page, '3-in-1 Kape')).toContainText('You need 20 more Barya');
    await expect(button(page, 'Buy 3-in-1 Kape for 40 Barya')).toBeDisabled();
    await page.keyboard.press('Escape'); // closes the card it opened by hovering, without moving the pointer
    await expect(card(page, '3-in-1 Kape')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Sari-Sari Store')).toBeFocused();
    await page.reload();
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!)).toMatchObject({ barya: 20, items: { PANDESAL: 1 } });
  });

  test('keyboard: focus opens an item card, Tab reaches its Buy button, Escape closes the card before the store', async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m'], barya: 55 });
    await openStore(page);
    await tabTo(page, spot(page, 'Brownout Pass'));
    await expect(spot(page, 'Brownout Pass')).toHaveAttribute('aria-expanded', 'true');
    await expect(spot(page, 'Brownout Pass')).toHaveAccessibleDescription('50 Barya. Ready to buy. You have 0.');
    await expect(card(page, 'Brownout Pass')).toContainText('Keeps your streak if you miss a day (used by itself).');
    await page.keyboard.press('Escape');
    await expect(card(page, 'Brownout Pass')).toHaveCount(0);
    await expect(spot(page, 'Brownout Pass')).toBeFocused();
    await expect(spot(page, 'Brownout Pass')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeVisible(); // still in the store
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(button(page, 'Buy Brownout Pass for 50 Barya')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(spot(page, '3-in-1 Kape')).toBeFocused(); // left to right along the counter
    await expect(card(page, 'Brownout Pass')).toHaveCount(0);
    await expect(card(page, '3-in-1 Kape')).toContainText('Opens when you clear 2 modules');
  });

  test('what you can buy glows (an outline in high contrast); locked items are grey; reduced motion keeps the glow still', async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m', 'everyday-greetings'], barya: 45 });
    await openStore(page);
    const art = (name: string) => page.locator('.store-spot').filter({ has: spot(page, name) }).locator('img');
    const look = (name: string) => art(name).evaluate((el) => ({ filter: getComputedStyle(el).filter, animation: getComputedStyle(el).animationName }));
    expect((await look('3-in-1 Kape')).filter).toContain('drop-shadow'); // 40 Barya: can buy
    expect((await look('3-in-1 Kape')).animation).not.toBe('none'); // the glow pulses
    expect((await look('Brownout Pass')).filter).toBe('none'); // 50 Barya: 5 short
    expect((await look('Pamato')).filter).toContain('grayscale'); // locked
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await look('3-in-1 Kape')).toMatchObject({ animation: 'none' });
    expect((await look('3-in-1 Kape')).filter).toContain('drop-shadow');
    await page.getByRole('banner').getByRole('button', { name: 'High contrast', exact: true }).click();
    expect((await look('3-in-1 Kape')).filter).not.toContain('drop-shadow');
    const outline = await spot(page, '3-in-1 Kape').evaluate((el) => [getComputedStyle(el).outlineStyle, getComputedStyle(el).outlineWidth]);
    expect(outline).toEqual(['solid', '3px']);
  });

  test('fits 1366 × 840 with 44 px items; at 900 px an open card never pushes the page sideways', async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m', 'everyday-greetings'], barya: 75 });
    await page.setViewportSize({ width: 1366, height: 840 });
    await openStore(page);
    const status = await page.getByRole('status').boundingBox();
    expect(status!.y + status!.height).toBeLessThanOrEqual(840); // the picture and the line under it, without scrolling
    const scene = (await page.locator('.store-scene').boundingBox())!;
    const wallet = (await page.getByText('75 Barya', { exact: true }).boundingBox())!;
    expect(wallet.x).toBeGreaterThan(scene.x + scene.width); // the wallet card sits beside the counter
    expect(wallet.y).toBeLessThan(scene.y + 100);
    for (const name of ITEMS) {
      const box = await spot(page, name).boundingBox();
      expect(Math.min(box!.width, box!.height), name).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({ width: 900, height: 800 });
    for (const name of ITEMS) {
      await spot(page, name).hover();
      const box = await card(page, name).boundingBox();
      expect(box!.x, name).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, name).toBeLessThanOrEqual(900);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    }
  });

  test('on a phone the picture is only a picture; the list under it is how you buy', async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m'], barya: 55 });
    await page.setViewportSize({ width: 360, height: 780 });
    await openStore(page);
    for (const name of ITEMS) await expect(spot(page, name)).toHaveCount(0);
    const wallet = (await page.getByText('55 Barya', { exact: true }).boundingBox())!;
    expect(wallet.y).toBeLessThan((await page.locator('.store-scene').boundingBox())!.y); // the wallet comes first
    const item = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
    await expect(item('Pamato')).toContainText('Opens when you clear every module');
    await expect(item('Brownout Pass')).toContainText('Keeps your streak if you miss a day (used by itself).');
    const buy = button(page, 'Buy Brownout Pass for 50 Barya');
    expect((await buy.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await buy.click();
    await expect(page.getByRole('status')).toHaveText('Bought Brownout Pass. Barya left: 5');
    await expect(item('Brownout Pass')).toContainText('You have 1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test("the home page's store card is a wallet: Barya, what they are, passes owned and today's Barya (no picture)", async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m'], barya: 100, items: { BROWNOUT_PASS: 1, KAPE: 0, PANDESAL: 0, PAMATO: 0 } });
    await page.goto('/');
    const home = page.getByRole('region', { name: 'Your progress' });
    await expectWallet(page, { barya: 100, earned: 0, passes: 1 });
    await expect(home.getByText('Play coins, no real money.', { exact: true })).toBeVisible();
    await expect(home.locator('img[src$="store-card.webp"]')).toHaveCount(0); // the store page shows the picture
    const pass = home.locator('img.wallet-pass-art');
    expect(await pass.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  });
});

test("the two wallets match: the store's lists each item with its picture, like the home card's pass row; pictures are never rounded", async ({ page }) => {
  // User review, Dec 4: the rounding every picture gets made the 28 px Brownout Pass a near circle that cut off its tag.
  await seed(page, { ...base, cleared: ['alphabet-a-m'], barya: 100, items: { BROWNOUT_PASS: 1, KAPE: 0, PANDESAL: 0, PAMATO: 0 } });
  await page.goto('/');
  const radius = (img: Locator) => img.evaluate((el) => getComputedStyle(el).borderRadius);
  expect(await radius(page.locator('img.wallet-pass-art'))).toBe('0px');
  await button(page, 'Open Sari-Sari Store').click();
  const pictures = page.locator('.ledger-bag img.bag-art');
  await expect(pictures).toHaveCount(4);
  for (const img of await pictures.all()) {
    expect(await radius(img)).toBe('0px');
    expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.getByText('Brownout Pass ×1 owned', { exact: true })).toBeVisible();
  expect(await radius(page.locator('.store-list-thumb img').first())).toBe('0px');
});

test('a Pandesal bought earlier gives the next Boss Fight a fourth life, and is used up', async ({ page }) => {
  await seed(page, { ...base, cleared: [], barya: 0, items: { PANDESAL: 1, KAPE: 0, PAMATO: 0, BROWNOUT_PASS: 0 } });
  await page.goto('/?module=everyday-greetings');
  await finishLesson(page, 1);
  await button(page, 'Start Boss Fight').click();
  await expect(page.getByLabel(/3-in-1 Kape/)).toHaveCount(0);
  await page.getByLabel('Use Pandesal: One extra life in one Boss Fight. (you have 1)').check();
  await button(page, 'Start Boss Fight').click();
  await expect(page.getByText('Boss HP: 100 of 100 · Lives: 4 of 4', { exact: true })).toBeVisible();
  await expect(page.getByText('Boosters: Pandesal', { exact: true })).toBeVisible();
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!).items.PANDESAL).toBe(0);
});

test('a Pamato bought earlier doubles the damage of every hit, and the hit line says so', async ({ page }) => {
  await seed(page, { ...base, cleared: [], barya: 0, items: { PANDESAL: 0, KAPE: 0, PAMATO: 1, BROWNOUT_PASS: 0 } });
  await page.goto('/?module=everyday-greetings');
  await finishLesson(page, 1);
  await button(page, 'Start Boss Fight').click();
  await page.getByLabel('Use Pamato: Double damage in one Boss Fight. (you have 1)').check();
  await button(page, 'Start Boss Fight').click();
  await expect(prompt(page)).toBeVisible();
  if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) await button(page, 'No camera? Pick instead').click();
  await answer(page, true);
  await expect(page.getByRole('status')).toHaveText('Hit! The boss loses 20 HP');
  await expect(page.getByText('Boss HP: 80 of 100 · Lives: 3 of 3', { exact: true })).toBeVisible();
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`keyboard only (${theme}): open the store, buy, Escape home`, async ({ page }) => {
    await seed(page, { ...base, cleared: ['alphabet-a-m'], barya: 55 });
    await page.goto('/');
    if (theme === 'high-contrast') {
      await tabTo(page, button(page, 'High contrast'));
      await page.keyboard.press('Enter');
    }
    await tabTo(page, button(page, 'Open Sari-Sari Store'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeFocused();
    await tabTo(page, button(page, 'Buy Brownout Pass for 50 Barya'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText('Bought Brownout Pass. Barya left: 5');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Sari-Sari Store')).toBeFocused();
    await expectWallet(page, { barya: 5, passes: 1 });
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  });
}
