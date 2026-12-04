import { expect, type Page } from './fixtures';

/**
 * The home page's store card (Neon pass 5, Dec 2): "<n> Barya", then "Brownout Pass ×<n> owned" (only when you have any;
 * the store wallet's item row since Dec 4)
 * and "Earned today <n> of 50". Checks the parts given.
 */
export async function expectWallet(page: Page, wallet: { barya?: number; earned?: number; passes?: number }) {
  const home = page.getByRole('region', { name: 'Your progress' });
  if (wallet.barya !== undefined) await expect(home.getByText(`${wallet.barya} Barya`, { exact: true })).toBeVisible();
  if (wallet.earned !== undefined) await expect(home.getByText(`Earned today ${wallet.earned} of 50`, { exact: true })).toBeVisible();
  if (wallet.passes === 0) await expect(home.locator('.wallet-pass')).toHaveCount(0);
  else if (wallet.passes !== undefined) await expect(home.getByText(`Brownout Pass ×${wallet.passes} owned`, { exact: true })).toBeVisible();
}
