import { defineConfig } from '@playwright/test';

// Every test starts as a learner who has already seen the first-visit welcome screens (answers skipped), so the
// home page opens as before. welcome.spec.ts clears this to test the welcome screens themselves.
const WELCOMED = JSON.stringify({ v: 1, motivation: null, experience: null });
export const welcomedState = {
  cookies: [],
  origins: [4173, 4174, 4175, 4176, 4177].map((port) => ({
    origin: `http://127.0.0.1:${port}`,
    localStorage: [{ name: 'handson.welcome', value: WELCOMED }],
  })),
};

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  // One retry on CI only (a shared runner is slower than a laptop); the report still names any test that needed it.
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    storageState: welcomedState,
  },
  webServer: {
    command: 'npm run dev -- --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    env: { VITE_REVIEWED_ONLY: '' },
  },
});
