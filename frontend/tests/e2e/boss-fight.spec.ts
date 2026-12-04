import { expect, test, type Page, answerBossOfferWithout, answerCameraOfferMyself, useCameraInBossFights, watchCutscenesMyself } from './support/fixtures';
import { GREETING_SAMPLES } from '../../src/domain/pose/greetingSamples.testdata';
import { answer, finishLesson, playLesson, prompt, status } from './support/lessonSteps';
import { injectLandmarks } from './support/practiceFixtures';
import { SEED as PROGRESS } from './support/screens';
import { seedMathRandom } from './support/seededRandom';

// The Boss Fight's 10 s prompt timer is driven with Playwright's fake clock: no real waits.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
// Seeds the random prompt order: the tests below search for a Hello sign-it or a scenario prompt.
const SEED = 1; // chosen so a Hello sign-it prompt and a scenario prompt come up within a few fights (seed 2 never reaches the scenario)
const startBoss = (page: Page) => button(page, 'Start Boss Fight');
const health = (page: Page) => page.getByText(/^Boss HP: /);
/** Answers any prompt by card pick: a "sign it" prompt is first switched to its no-camera card pick. */
async function pick(page: Page, right: boolean) {
  await expect(prompt(page)).toBeVisible();
  if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) await button(page, 'No camera? Pick instead').click();
  return answer(page, right);
}

async function unlockGreetings(page: Page) {
  await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
  await page.goto('/?module=everyday-greetings');
  await expect(startBoss(page)).toBeDisabled();
  await expect(page.getByText('Locked — finish every lesson of this module first', { exact: true })).toBeVisible();
  await finishLesson(page, 1);
  await expect(startBoss(page)).toBeEnabled();
  await startBoss(page).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Boss Fight — Everyday Greetings' })).toBeFocused();
}

// The arena (user's Pagong at Matsing mockup, Dec 1). The page's fake clock is paused so each beat can be checked.
const pauseClock = async (page: Page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
const arena = (page: Page) => page.locator('.boss-arena');
const monInArena = (page: Page) => arena(page).locator('[data-pose]');
const bossInArena = (page: Page) => arena(page).locator('[data-boss-pose]');

test.describe('Boss Fight arena', () => {
  test('Mon and the turtle face off over the prompt; a hit plays the attack and the damage, then both settle', async ({ page }) => {
    await unlockGreetings(page);
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await expect(arena(page).locator('img[src$="/media/boss/arena-bg.webp"]')).toBeVisible();
    await expect(monInArena(page)).toHaveAttribute('data-pose', 'fierce');
    await expect(page.locator('.step-actions .step-mon')).toHaveCount(0); // Mon fights in the arena, not in the bar
    expect((await arena(page).boundingBox())!.y).toBeLessThan((await prompt(page).boundingBox())!.y);
    await pauseClock(page);
    await pick(page, true);
    await expect(monInArena(page)).toHaveAttribute('data-pose', 'attack');
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'hit');
    await expect(arena(page).getByText('-10', { exact: true })).toBeVisible();
    await page.clock.runFor(800);
    await expect(monInArena(page)).toHaveAttribute('data-pose', 'fierce');
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'worried');
    await expect(arena(page).getByText('-10', { exact: true })).toHaveCount(0);
    // The bottom bar (no Mon now): the line centred with its ✓, never colour alone.
    const bar = page.locator('.step-actions');
    await expect(bar.locator('.feedback-icon')).toBeVisible();
    const middle = (box: { x: number; width: number } | null) => box!.x + box!.width / 2;
    expect(Math.abs(middle(await status(page).boundingBox()) - middle(await bar.boundingBox()))).toBeLessThan(40);
  });

  test('a miss: the turtle attacks, Mon is hurt, the lost heart cracks; then the turtle gloats and settles', async ({ page }) => {
    await unlockGreetings(page);
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await expect(prompt(page)).toBeVisible();
    await pauseClock(page);
    await pick(page, false);
    await expect(monInArena(page)).toHaveAttribute('data-pose', 'hurt');
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'attack');
    await expect(page.locator('.heart.is-lost')).toHaveCount(1);
    await page.clock.runFor(700);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'laugh');
    await page.clock.runFor(1200);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'cheer');
    await expect(monInArena(page)).toHaveAttribute('data-pose', 'fierce');
  });

  test('waiting on a prompt, the turtle smirks or laughs once, with a line of his own; never in Classroom Mode', async ({ page }) => {
    await unlockGreetings(page);
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await expect(prompt(page)).toBeVisible();
    await pauseClock(page);
    await page.clock.runFor(7000);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', /^(smirk|laugh)$/);
    await expect(arena(page).locator('.arena-bubble')).toHaveText(/kinakabahan|tagal/);
    await page.clock.runFor(2500);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'fierce');
    await page.clock.runFor(9000);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'fierce'); // once per prompt
    await page.getByRole('button', { name: 'Classroom Mode', exact: true }).click();
    await pick(page, true);
    await page.clock.runFor(9000);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'worried'); // calm: no smirk or laugh
  });

  test('with reduced motion the arena shows the settled poses only: no beats, no damage number, no waiting taunt', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await unlockGreetings(page);
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await expect(prompt(page)).toBeVisible();
    await pauseClock(page);
    await pick(page, true);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'worried');
    await expect(monInArena(page)).toHaveAttribute('data-pose', 'fierce');
    await expect(arena(page).getByText('-10', { exact: true })).toHaveCount(0);
    await page.clock.runFor(9000);
    await expect(bossInArena(page)).toHaveAttribute('data-boss-pose', 'worried');
  });
});

// The VS clash before a fight (the animation pass, Dec 1): after Start Boss Fight only, never on Retry.
const vsIntro = (page: Page) => page.locator('.vs-intro');
test.describe('VS clash intro', () => {
  test('Start plays the clash over the arena: the halves slam in, VS lands, they split; the timer waits for it', async ({ page }) => {
    await unlockGreetings(page);
    await watchCutscenesMyself(page);
    await startBoss(page).click();
    await pauseClock(page);
    await answerBossOfferWithout(page);
    await expect(vsIntro(page)).toHaveAttribute('data-beat', 'ENTER');
    await expect(vsIntro(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(vsIntro(page).locator('.vs-half.is-mon [data-pose]')).toHaveAttribute('data-pose', 'fierce');
    await expect(vsIntro(page).locator('.vs-half.is-boss [data-boss-pose]')).toHaveAttribute('data-boss-pose', 'smirk');
    await expect(vsIntro(page).getByText('MON', { exact: true })).toBeVisible();
    await expect(vsIntro(page).getByText('PAGONG', { exact: true })).toBeVisible();
    await expect(prompt(page)).toBeFocused(); // the fight is under it, ready
    await page.clock.runFor(450);
    await expect(vsIntro(page)).toHaveAttribute('data-beat', 'CLASH');
    await expect(vsIntro(page).locator('.vs-badge')).toHaveText('VS');
    await expect(vsIntro(page).locator('.vs-half.is-boss [data-boss-pose]')).toHaveAttribute('data-boss-pose', 'fierce');
    await page.clock.runFor(1200);
    await expect(vsIntro(page)).toHaveAttribute('data-beat', 'SPLIT');
    await page.clock.runFor(550);
    await expect(vsIntro(page)).toHaveCount(0);
    await expect(prompt(page)).toBeFocused();
    await expect(page.getByText(/^Time left: (10|20) s$/)).toBeAttached(); // 2.2 s went by: none of it counted
  });

  test('a key skips the clash and is not taken as an answer; Escape skips it without leaving the fight', async ({ page }) => {
    await unlockGreetings(page);
    await watchCutscenesMyself(page);
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await pauseClock(page);
    await answerBossOfferWithout(page);
    await expect(vsIntro(page)).toBeVisible();
    // A screenshot shortcut (Shift, the Windows key, Print Screen) is not a skip (user review, Dec 1).
    for (const key of ['Shift', 'Meta', 'Control', 'Alt', 'PrintScreen']) await page.keyboard.press(key);
    await expect(vsIntro(page)).toBeVisible();
    await page.keyboard.press('1');
    await expect(vsIntro(page)).toHaveCount(0);
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 3 of 3');
    await expect(status(page)).toHaveText('');
    await page.keyboard.press('Escape'); // now Escape leaves the fight, as before
    await expect(startBoss(page)).toBeFocused();
    await startBoss(page).click(); // a fresh fight screen: the clash again, and Escape only skips it
    await startBoss(page).click();
    await expect(vsIntro(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(vsIntro(page)).toHaveCount(0);
    await expect(prompt(page)).toBeFocused();
  });

  test('Retry goes straight back into the arena', async ({ page }) => {
    await unlockGreetings(page);
    await watchCutscenesMyself(page);
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await pauseClock(page);
    await answerBossOfferWithout(page);
    await vsIntro(page).click();
    await expect(vsIntro(page)).toHaveCount(0);
    for (let i = 0; i < 3; i++) await pick(page, false);
    await expect(page.getByRole('heading', { level: 3, name: 'Out of lives' })).toBeFocused();
    await button(page, 'Retry Boss Fight').click();
    await expect(prompt(page)).toBeFocused();
    await expect(vsIntro(page)).toHaveCount(0);
  });

  test('with reduced motion there is no clash: the fight starts at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await unlockGreetings(page);
    await watchCutscenesMyself(page);
    await startBoss(page).click();
    await answerBossOfferWithout(page);
    await expect(prompt(page)).toBeFocused();
    await expect(vsIntro(page)).toHaveCount(0);
  });
});

// The unlock show (the animation pass, Dec 1): the lesson that opens a module's Boss Fight plays it once, on the way back.
const unlockShow = (page: Page) => page.locator('.boss-unlock');
const bossStop = (page: Page) => page.locator('.path-stop.is-big');
const centre = (box: { x: number; y: number; width: number; height: number } | null) => ({ x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 });
/** A first lesson on a new device starts the streak: its ignition comes first, and the unlock show waits for Continue. */
const continueStreak = (page: Page) => page.getByRole('dialog', { name: 'Streak started: 1 day!' }).getByRole('button', { name: 'Continue' }).click();
/** Plays Everyday Greetings' only lesson to its summary, then goes back with the clock stopped (the show's beats wait). */
async function lastLessonThenBack(page: Page) {
  await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
  await page.goto('/?module=everyday-greetings');
  await watchCutscenesMyself(page);
  await playLesson(page, 1);
  await pauseClock(page);
  await button(page, 'Back to lessons').click();
  await continueStreak(page);
}
test.describe('Boss Fight unlock', () => {
  test("the last lesson plays it once: Pagong and the swords emblem, his taunt, the emblem flies into the node, the padlock shatters and the node lights up with a glow", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await lastLessonThenBack(page);
    await expect(unlockShow(page)).toHaveAttribute('data-beat', 'ENTER');
    await expect(unlockShow(page).locator('[data-boss-pose]')).toHaveAttribute('data-boss-pose', 'smirk');
    await expect(bossStop(page).locator('.stop-seal')).toBeVisible(); // still padlocked under the scrim
    await page.clock.runFor(450);
    await expect(unlockShow(page)).toHaveAttribute('data-beat', 'TAUNT');
    await expect(unlockShow(page).locator('[data-boss-pose]')).toHaveAttribute('data-boss-pose', 'fierce');
    await expect(unlockShow(page).getByText("Subukan mo 'ko.", { exact: true })).toBeVisible();
    await expect(unlockShow(page).getByRole('status')).toHaveText('Boss Fight unlocked.');
    await page.clock.runFor(1650);
    await expect(unlockShow(page)).toHaveAttribute('data-beat', 'FLY');
    // The emblem flies on its own clock (the page's motion) and lands on the node.
    const emblem = unlockShow(page).locator('.unlock-emblem');
    const node = bossStop(page).locator('button.stop-node');
    await expect.poll(async () => {
      const [a, b] = [centre(await emblem.boundingBox()), centre(await node.boundingBox())];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }).toBeLessThan(4);
    await page.clock.runFor(850);
    await expect(unlockShow(page)).toHaveAttribute('data-beat', 'IMPACT');
    await expect(bossStop(page)).toHaveClass(/fx-lit/);
    await expect(bossStop(page).locator('.stop-seal')).toHaveCount(0);
    await expect(bossStop(page).locator('.seal-shard')).toHaveCount(4);
    await page.clock.runFor(450);
    await expect(unlockShow(page)).toHaveCount(0);
    await expect(node).toBeEnabled();
    await expect(bossStop(page).locator('.boss-glow')).toBeVisible();
    await expect(bossStop(page).locator('.boss-fire')).toHaveCount(0); // a glow, not flames (user review, Dec 1)
    // Once: the module page again shows the open node, glowing still, with no show.
    await button(page, 'Back to modules').click();
    await button(page, 'Open Everyday Greetings').click();
    await expect(bossStop(page).locator('.boss-glow')).toBeVisible();
    await expect(bossStop(page)).not.toHaveClass(/fx-/);
    await expect(unlockShow(page)).toHaveCount(0);
  });

  test('Classroom Mode says what happened instead of the taunt', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
    await page.goto('/?module=everyday-greetings');
    await button(page, 'Classroom Mode').click();
    await watchCutscenesMyself(page);
    await playLesson(page, 1);
    await pauseClock(page);
    await button(page, 'Back to lessons').click();
    await continueStreak(page);
    await page.clock.runFor(450);
    await expect(unlockShow(page).getByText('Module Boss Fight Unlocked', { exact: true })).toBeVisible();
    await expect(unlockShow(page).getByText("Subukan mo 'ko.")).toHaveCount(0);
  });

  test('Escape skips it and stays on the module page; replaying a lesson later plays nothing', async ({ page }) => {
    await lastLessonThenBack(page);
    await expect(unlockShow(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(unlockShow(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Everyday Greetings' })).toBeVisible();
    await expect(bossStop(page).locator('.stop-seal')).toHaveCount(0);
    await expect(bossStop(page).locator('button.stop-node')).toBeEnabled();
    await page.clock.resume();
    await finishLesson(page, 1); // the Boss Fight was already open: no show
    await expect(page.getByRole('heading', { level: 2, name: 'Everyday Greetings' })).toBeVisible();
    await expect(unlockShow(page)).toHaveCount(0);
  });

  test('the last lesson straight into the Boss Fight (Skip to the Boss Fight): the show is not played afterwards', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
    await page.goto('/?module=everyday-greetings');
    await watchCutscenesMyself(page);
    await playLesson(page, 1);
    await button(page, 'Skip to the Boss Fight').click(); // its next stage (Practice) is offered first since Dec 4
    await expect(page.getByRole('heading', { level: 2, name: 'Boss Fight — Everyday Greetings' })).toBeFocused();
    await pauseClock(page); // a show would wait on its first beat
    await button(page, 'Back to lessons').click();
    await continueStreak(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Everyday Greetings' })).toBeVisible();
    await expect(unlockShow(page)).toHaveCount(0);
    await expect(bossStop(page).locator('.stop-seal')).toHaveCount(0);
    await expect(bossStop(page).locator('button.stop-node')).toBeEnabled();
  });

  test('with reduced motion it cuts from beat to beat: no flight, no glow flare', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await lastLessonThenBack(page);
    await page.clock.runFor(450 + 1650);
    await expect(unlockShow(page)).toHaveAttribute('data-beat', 'FLY');
    expect(await unlockShow(page).locator('.unlock-emblem').evaluate((e) => e.getAnimations().length)).toBe(0);
    await page.clock.runFor(850 + 450);
    await expect(unlockShow(page)).toHaveCount(0);
    await expect(bossStop(page).locator('button.stop-node')).toBeEnabled();
  });
});

test.describe('Boss Fight (card pick)', () => {
  test('unlocks after every lesson; ten right answers defeat the boss, by keyboard focus order', async ({ page }) => {
    await unlockGreetings(page);
    const bossSprite = page.locator('.boss-sprite [data-boss-pose]');
    await expect(bossSprite).toHaveAttribute('data-boss-pose', 'wave');
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 3 of 3');
    await expect(page.getByText(/^Time left/)).toHaveCount(0); // relaxed: no timer
    for (let hit = 1; hit <= 10; hit++) {
      await expect(prompt(page)).toBeFocused();
      await pick(page, true);
      if (hit < 10) {
        await expect(status(page)).toHaveText('Hit! The boss loses 10 HP');
        await expect(health(page)).toHaveText(`Boss HP: ${100 - hit * 10} of 100 · Lives: 3 of 3`);
        await expect(bossSprite).toHaveAttribute('data-boss-pose', 'worried');
      }
    }
    await expect(page.getByRole('heading', { level: 3, name: 'Boss defeated' })).toBeFocused();
    await expect(bossSprite).toHaveAttribute('data-boss-pose', /^(fierce|thumbs-up|worried)$/);
    await expect(status(page)).toHaveText('Boss defeated — module cleared in 10 prompts');
  });

  test('a wrong answer names the right sign and costs a life', async ({ page }) => {
    await unlockGreetings(page);
    await startBoss(page).click();
    const correct = await pick(page, false);
    await expect(status(page)).toHaveText(`Missed — the answer was ${correct}. You lose a life`);
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 2 of 3');
    await expect(page.locator('.boss-sprite [data-boss-pose]')).toHaveAttribute('data-boss-pose', 'cheer');
  });

  test('an alphabet fight lays its letter tiles out in rows, not one tall column (user review, Dec 1)', async ({ page }) => {
    await seedMathRandom(page, SEED);
    await page.addInitScript((record) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('handson.progress', JSON.stringify(record));
      }
    }, { ...PROGRESS, lessons: { ...PROGRESS.lessons, 'alphabet-a-m': [1, 2, 3] } });
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.goto('/?module=alphabet-a-m');
    await startBoss(page).click();
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await answerBossOfferWithout(page);
    while (!/^Fingerspell/.test((await prompt(page).textContent()) ?? '')) await pick(page, true);
    const tiles = page.getByRole('group', { name: 'Letter tiles' }).getByRole('button');
    await expect(tiles.first()).toBeVisible();
    const tops = await tiles.evaluateAll(async (all) => {
      await document.fonts.ready;
      return all.map((tile) => Math.round(tile.getBoundingClientRect().top));
    });
    expect(tops.filter((top) => top === tops[0]).length).toBeGreaterThanOrEqual(Math.min(4, tops.length));
    expect(new Set(tops).size).toBeLessThanOrEqual(Math.ceil(tops.length / 4));
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`an alphabet fight fits its spelling tiles above the fold at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await seedMathRandom(page, SEED);
      await page.addInitScript((record) => {
        if (!sessionStorage.getItem('seeded')) {
          sessionStorage.setItem('seeded', '1');
          localStorage.setItem('handson.progress', JSON.stringify(record));
        }
      }, { ...PROGRESS, lessons: { ...PROGRESS.lessons, 'alphabet-a-m': [1, 2, 3] } });
      await page.setViewportSize(viewport);
      await page.goto('/?module=alphabet-a-m');
      await startBoss(page).click();
      await startBoss(page).click();
      await answerBossOfferWithout(page);
      while (!/^Fingerspell/.test((await prompt(page).textContent()) ?? '')) await pick(page, true);
      const tiles = page.getByRole('group', { name: 'Letter tiles' }).getByRole('button');
      await expect(tiles.first()).toBeVisible();
      const boxes = await tiles.evaluateAll((all) =>
        all.map((tile) => {
          const r = tile.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
        }),
      );
      for (const box of boxes) {
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.bottom).toBeLessThanOrEqual(viewport.height);
      }
    });
  }

  test('the start screen shows no empty camera area before a camera is chosen', async ({ page }) => {
    await unlockGreetings(page);
    await expect(page.getByText('Your camera', { exact: false })).toBeHidden();
  });

  test('three unanswered prompts end the fight; Retry starts again and Escape returns to Start Boss Fight', async ({ page }) => {
    await unlockGreetings(page);
    await startBoss(page).click();
    for (let life = 2; life >= 0; life--) {
      await expect(prompt(page)).toBeVisible();
      // Without the camera (chosen before the fight) every prompt is a card pick; a "sign it" one keeps its 20 s.
      const timer = page.getByText(/^Time left: (10|20) s$/);
      await expect(timer).toBeVisible();
      const seconds = Number(/(\d+) s$/.exec((await timer.textContent()) ?? '')![1]);
      await page.clock.runFor(seconds * 1000 + 100);
      if (life > 0) {
        await expect(status(page)).toHaveText("Time's up — you lose a life");
        await expect(health(page)).toHaveText(`Boss HP: 100 of 100 · Lives: ${life} of 3`);
      }
    }
    await expect(page.getByRole('heading', { level: 3, name: 'Out of lives' })).toBeFocused();
    await expect(status(page)).toHaveText('Out of lives — the boss had 100 HP left. Try again!');
    await button(page, 'Retry Boss Fight').click();
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 3 of 3');
    await page.keyboard.press('Escape');
    await expect(startBoss(page)).toBeFocused();
  });

  /** Answers card prompts right until Hello is asked to be signed (retrying the fight if it never comes). */
  async function toHelloSignIt(page: Page) {
    const signHello = page.getByRole('heading', { level: 3, name: 'Sign “Hello”' });
    for (let fight = 0; fight < 8; fight++) {
      await startBoss(page).click(); // the fight screen's Start
      for (let i = 0; i < 12; i++) {
        if (await signHello.isVisible()) return;
        if (await page.getByRole('heading', { level: 3, name: /^(Boss defeated|Out of lives)$/ }).isVisible()) break;
        await pick(page, true);
      }
      if (await signHello.isVisible()) return;
      await page.keyboard.press('Escape'); // back to the module page...
      await startBoss(page).click(); // ...and into a fresh fight screen
    }
    throw new Error('Hello was never asked to be signed');
  }

  test('a camera-scorable sign is asked to be signed, with 20 s that wait for the camera; a camera match is a hit', async ({ page }) => {
    await useCameraInBossFights(page); // the camera is chosen before the fight
    await seedMathRandom(page, SEED);
    await injectLandmarks(page, []);
    await unlockGreetings(page);
    await toHelloSignIt(page);
    await expect(page.getByText('Time left: 20 s — paused until the camera sees your hand', { exact: true })).toBeVisible();
    await expect(button(page, 'Enable camera')).toHaveCount(0); // already on: chosen before the fight
    const hello = GREETING_SAMPLES.hello[0];
    let t = 0;
    const seen = (frame: unknown) => ({ timestampMs: (t += 80), inferenceMs: 20, frame, handedness: 'RIGHT', luminance: { meanLuminance: 0.6 } });
    const blend = (k: number) => ({ ...hello.start, landmarks: hello.start.landmarks.map((p, i) => ({ x: p.x + (hello.end.landmarks[i].x - p.x) * k, y: p.y + (hello.end.landmarks[i].y - p.y) * k, z: p.z })) });
    await page.evaluate(
      (records) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...records),
      [...Array.from({ length: 6 }, () => seen(hello.start)), ...[1, 2, 3, 4, 5, 6].map((k) => seen(blend(k / 6))), seen(hello.end), seen(hello.end)],
    );
    await page.clock.runFor(3_000);
    await expect(status(page)).toHaveText('Hit! The boss loses 10 HP');
  });

  test('the camera is offered before the fight; without it every sign it prompt is a card pick (a greeting shows its video)', async ({ page }) => {
    await seedMathRandom(page, SEED);
    await unlockGreetings(page);
    await answerCameraOfferMyself(page); // after the lesson used to unlock the fight
    await startBoss(page).click();
    const offer = page.getByRole('dialog', { name: 'Use the camera in this Boss Fight?' });
    await expect(offer.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toBeVisible();
    await expect(page.getByText(/^Time left:/)).toHaveCount(0); // the fight has not started: no timer runs
    await offer.getByRole('button', { name: 'Continue without the camera', exact: true }).click();
    let videoPick = false;
    for (let i = 0; i < 10; i++) {
      if (await page.getByRole('heading', { level: 3, name: /^(Boss defeated|Out of lives)$/ }).isVisible()) break;
      await expect(prompt(page)).toBeVisible();
      await expect(prompt(page)).not.toHaveText(/^Sign “/);
      await expect(button(page, 'No camera? Pick instead')).toHaveCount(0);
      if ((await page.locator('.exercise-media video').count()) > 0) videoPick = true;
      await answer(page, true);
      await expect(status(page)).toHaveText(/^(Hit! The boss loses 10 HP|Boss defeated)/);
    }
    expect(videoPick).toBe(true); // a greeting's sign it prompt became "What does this sign mean?" with its video
  });

  test('signing a scenario to the camera hides the cards (the paused timer cannot be gamed); "Pick a card instead" brings them back', async ({ page }) => {
    await useCameraInBossFights(page);
    await seedMathRandom(page, SEED);
    await injectLandmarks(page, []);
    await unlockGreetings(page);
    const signScenario = button(page, 'Or sign it to the camera');
    let found = false;
    for (let fight = 0; fight < 8 && !found; fight++) {
      await startBoss(page).click();
      for (let i = 0; i < 12 && !found; i++) {
        if (await page.getByRole('heading', { level: 3, name: /^(Boss defeated|Out of lives)$/ }).isVisible()) break;
        await expect(prompt(page)).toBeVisible();
        if (await signScenario.isVisible()) found = true;
        else await pick(page, true);
      }
      if (!found) {
        await page.keyboard.press('Escape');
        await startBoss(page).click();
      }
    }
    expect(found).toBe(true);
    await signScenario.click();
    await expect(page.locator('.choices button')).toHaveCount(0);
    await expect(page.getByText(/paused until the camera sees your hand/)).toBeVisible();
    await button(page, 'Pick a card instead').click();
    await expect(page.locator('.choices button').first()).toBeVisible();
    await expect(page.getByText('Time left: 10 s', { exact: true })).toBeVisible(); // running again, no pause
  });
});
