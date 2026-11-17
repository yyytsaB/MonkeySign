import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config';

const builds = [
  { name: 'hosted', flag: '', port: 4174 },
  { name: 'reviewed-only', flag: 'true', port: 4175 },
  { name: 'hosted-false', flag: 'false', port: 4176 },
  { name: 'hosted-other', flag: 'TRUE', port: 4177 },
];

export default defineConfig({
  ...baseConfig,
  grep: /hosted visibility/,
  projects: builds.map(({ name, port }) => ({ name, use: { baseURL: `http://127.0.0.1:${port}` } })),
  webServer: builds.map(({ name, flag, port }) => ({
    command: `node node_modules/vite/bin/vite.js build --outDir .e2e-build/${name} && node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --strictPort --outDir .e2e-build/${name}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    env: { VITE_REVIEWED_ONLY: flag },
    timeout: 120_000,
  })),
});
