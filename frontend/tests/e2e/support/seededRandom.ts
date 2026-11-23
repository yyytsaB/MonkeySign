// Deterministic Math.random for E2E tests that search for a random prompt. The app takes Math.random in
// src/main.tsx, so an unseeded fight can fail to ever reach the prompt; a seeded one plays the same every run.
import type { Page } from '@playwright/test';

/** Replaces Math.random with a mulberry32 sequence before the app loads (the page keeps it across reloads). */
export async function seedMathRandom(page: Page, seed: number) {
  await page.addInitScript((s) => {
    let a = s >>> 0;
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
}
