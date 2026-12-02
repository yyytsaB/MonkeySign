import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import promptsJson from '../../content/prompts.json';
import type { BossFightPort, BossRun } from '../../ports/inbound/bossFightPort';
import type { LessonQuizPort } from '../../ports/inbound/lessonQuizPort';
import { createCatalogService } from '../catalog/catalogService';
import { createSessionProgress } from '../progress/progressService';
import { createBossFightService } from './bossFightService';
import { createLessonQuizService } from './lessonQuizService';

// The shipped catalog and content, a fixed random source and a hand-driven clock (ms).
const setup = () => {
  const clock = { now: 0 };
  const catalog = createCatalogService({ readRawCatalog: () => catalogJson });
  const content = { readRawLessonContent: () => promptsJson };
  const progress = createSessionProgress(catalog, () => '2026-11-23');
  const lessons = createLessonQuizService(catalog, () => 0.42, content, progress, () => 0);
  const boss = createBossFightService(catalog, lessons, () => 0.42, content, () => clock.now, progress);
  return { lessons, boss, clock, progress };
};
/** Finishes every lesson (not the bonus round) of a module, answering everything right. */
const finishLessons = (lessons: LessonQuizPort, slug: string) => {
  for (const lesson of lessons.listLessons(slug).filter((l) => !l.bonus)) {
    let run = lessons.startLesson(slug, lesson.number)!;
    while (!run.finished) {
      const step = run.step!;
      if (step.kind === 'MATCH_PAIRS') for (const id of step.leftIds) lessons.matchPair(id, id);
      else if (step.kind === 'SIGN_IT') lessons.recordCameraMatch();
      else if (step.kind !== 'INTRO' && 'signId' in step) lessons.answerStep(step.signId);
      run = lessons.continueLesson();
    }
  }
};
/** The time a prompt gets: 20 s to sign it to the camera, 10 s otherwise. */
const limitOf = (run: BossRun) => (run.prompt?.kind === 'SIGN_IT' ? 20_000 : 10_000);
/** Answers the current prompt right (or wrong). */
const play = (boss: BossFightPort, run: BossRun, right: boolean): BossRun => {
  const p = run.prompt!;
  if (p.kind === 'SPELL_WORD') {
    if (!right) return boss.spellBossLetter(run.options.find((o) => o.id !== p.letterIds[0])!.id);
    let next = run;
    for (const id of p.letterIds) next = boss.spellBossLetter(id);
    return next;
  }
  return boss.answerBoss(right ? p.signId : p.optionIds.find((id) => id !== p.signId)!);
};

describe('BossFightPort', () => {
  it('unlocks once every lesson of the module is done this session', () => {
    const { lessons, boss } = setup();
    expect(boss.isBossFightAvailable('everyday-greetings')).toBe(false);
    expect(boss.startBossFight('everyday-greetings', { relaxed: false })).toBeUndefined();
    finishLessons(lessons, 'everyday-greetings');
    expect(boss.isBossFightAvailable('everyday-greetings')).toBe(true);
    expect(boss.isBossFightAvailable('alphabet-a-m')).toBe(false);
  });

  it('starts a full-health boss with three lives and a 10 s prompt; Relaxed timing has no timer', () => {
    const { lessons, boss } = setup();
    finishLessons(lessons, 'everyday-greetings');
    const run = boss.startBossFight('everyday-greetings', { relaxed: false })!;
    expect(run).toMatchObject({ hp: 100, maxHp: 100, lives: 3, maxLives: 3, remainingMs: limitOf(run), relaxed: false, outcome: 'FIGHTING', last: null });
    expect(['SITUATION', 'PICK_SIGN', 'PICK_MEANING', 'SIGN_IT']).toContain(run.prompt?.kind);
    expect(run.options.map((o) => o.id)).toContain(run.sign?.id);
    expect(boss.startBossFight('everyday-greetings', { relaxed: true })).toMatchObject({ remainingMs: null, relaxed: true });
  });

  it('deals 10 damage for a right answer and costs a life for a wrong one, naming the right sign', () => {
    const { lessons, boss } = setup();
    finishLessons(lessons, 'everyday-greetings');
    let run = boss.startBossFight('everyday-greetings', { relaxed: false })!;
    run = play(boss, run, true);
    expect(run).toMatchObject({ hp: 90, lives: 3, last: { correct: true, timedOut: false } });
    const asked = run.sign;
    run = play(boss, run, false);
    expect(run).toMatchObject({ hp: 90, lives: 2, last: { correct: false, timedOut: false, answer: asked } });
  });

  it('costs a life when a prompt is left for 10 s, and gives the next prompt a fresh 10 s', () => {
    const { lessons, boss, clock } = setup();
    finishLessons(lessons, 'everyday-greetings');
    const first = boss.startBossFight('everyday-greetings', { relaxed: false })!;
    clock.now = limitOf(first) - 1;
    expect(boss.tickBoss()).toMatchObject({ lives: 3, remainingMs: 1 });
    clock.now = limitOf(first);
    const next = boss.tickBoss();
    expect(next).toMatchObject({ lives: 2, last: { correct: false, timedOut: true } });
    expect(next.remainingMs).toBe(limitOf(next));
  });

  it('pauses the prompt timer while a camera answer cannot see a ready hand', () => {
    const { lessons, boss, clock } = setup();
    finishLessons(lessons, 'everyday-greetings');
    const first = boss.startBossFight('everyday-greetings', { relaxed: false })!;
    clock.now = 4_000;
    boss.setBossTimerPaused(true);
    clock.now = 30_000;
    expect(boss.tickBoss()).toMatchObject({ lives: 3, remainingMs: limitOf(first) - 4_000, timerPaused: true });
    boss.setBossTimerPaused(false);
    clock.now = 30_000 + limitOf(first) - 4_000;
    expect(boss.tickBoss()).toMatchObject({ lives: 2 });
  });

  it('starts every new prompt with its timer running (a pause for the camera never carries over)', () => {
    const { lessons, boss } = setup();
    finishLessons(lessons, 'everyday-greetings');
    const run = boss.startBossFight('everyday-greetings', { relaxed: false })!;
    expect(boss.setBossTimerPaused(true).timerPaused).toBe(true);
    expect(play(boss, run, true).timerPaused).toBe(false);
  });

  it('never times out in Relaxed timing, however late the answer', () => {
    const { lessons, boss, clock } = setup();
    finishLessons(lessons, 'everyday-greetings');
    const run = boss.startBossFight('everyday-greetings', { relaxed: true })!;
    clock.now = 600_000;
    expect(boss.tickBoss()).toMatchObject({ lives: 3, remainingMs: null });
    expect(play(boss, run, true)).toMatchObject({ hp: 90, lives: 3, last: { correct: true, timedOut: false } });
  });

  it('clears the boss after ten right answers, and is lost after three misses', () => {
    const { lessons, boss } = setup();
    finishLessons(lessons, 'everyday-greetings');
    let run = boss.startBossFight('everyday-greetings', { relaxed: true })!;
    for (let i = 0; i < 10; i++) run = play(boss, run, true);
    expect(run).toMatchObject({ hp: 0, hits: 10, outcome: 'CLEARED', prompt: null });
    run = boss.startBossFight('everyday-greetings', { relaxed: true })!;
    for (let i = 0; i < 3; i++) run = play(boss, run, false);
    expect(run).toMatchObject({ lives: 0, outcome: 'LOST', prompt: null });
  });

  it('marks the module cleared when the boss is defeated (a lost fight does not)', () => {
    const { lessons, boss, progress } = setup();
    finishLessons(lessons, 'everyday-greetings');
    let run = boss.startBossFight('everyday-greetings', { relaxed: true })!;
    for (let i = 0; i < 3; i++) run = play(boss, run, false);
    expect(progress.isModuleCleared('everyday-greetings')).toBe(false);
    run = boss.startBossFight('everyday-greetings', { relaxed: true })!;
    for (let i = 0; i < 10; i++) run = play(boss, run, true);
    expect(progress.isModuleCleared('everyday-greetings')).toBe(true);
    expect(progress.state().cleared).toEqual(['everyday-greetings']);
  });

  it('moves sign mastery on each answered choice prompt (not on a time-out)', () => {
    const { lessons, boss, progress, clock } = setup();
    finishLessons(lessons, 'everyday-greetings');
    const before = structuredClone(progress.state().signs);
    let run = boss.startBossFight('everyday-greetings', { relaxed: false })!;
    while (run.prompt?.kind === 'SPELL_WORD') run = play(boss, run, true);
    const asked = run.sign!.id;
    run = play(boss, run, false);
    expect(progress.state().signs[asked].m).toBe(Math.max(0, (before[asked]?.m ?? 0) - 1));
    const signs = structuredClone(progress.state().signs);
    clock.now += limitOf(run);
    boss.tickBoss(); // a time-out changes no mastery
    expect(progress.state().signs).toEqual(signs);
  });

  it('uses owned boosters when the fight starts: Pandesal 4 lives, Pamato 20 damage, Kape +5 s', () => {
    const { lessons, boss, progress } = setup();
    finishLessons(lessons, 'everyday-greetings');
    Object.assign(progress.state().items, { KAPE: 1, PANDESAL: 1, PAMATO: 1 }); // test setup: owned items
    expect(boss.ownedBoosters().map((b) => [b.id, b.owned])).toEqual([
      ['KAPE', 1],
      ['PANDESAL', 1],
      ['PAMATO', 1],
    ]);
    let run = boss.startBossFight('everyday-greetings', { relaxed: false, boosters: ['KAPE', 'PANDESAL', 'PAMATO'] })!;
    expect(run).toMatchObject({ lives: 4, maxLives: 4, damage: 20, boosters: ['KAPE', 'PANDESAL', 'PAMATO'] });
    expect(run.remainingMs).toBe(limitOf(run) + 5_000);
    run = play(boss, run, true);
    expect(run.hp).toBe(80);
    expect(progress.state().items).toMatchObject({ KAPE: 0, PANDESAL: 0, PAMATO: 0 });
    expect(boss.ownedBoosters()).toEqual([]);
  });

  it('ignores boosters not owned, and keeps Kape for a timed fight in Relaxed timing', () => {
    const { lessons, boss, progress } = setup();
    finishLessons(lessons, 'everyday-greetings');
    Object.assign(progress.state().items, { KAPE: 1 });
    const run = boss.startBossFight('everyday-greetings', { relaxed: true, boosters: ['KAPE', 'PANDESAL'] })!;
    expect(run).toMatchObject({ lives: 3, maxLives: 3, boosters: [] });
    expect(progress.state().items.KAPE).toBe(1);
  });

  it('asks camera-scorable signs to be signed, with 20 s; a camera match (the asked sign) is a hit', () => {
    const { lessons, boss } = setup();
    finishLessons(lessons, 'everyday-greetings');
    const asked = new Set<string>();
    for (let n = 0; n < 6; n++) {
      let run = boss.startBossFight('everyday-greetings', { relaxed: false })!;
      while (run.prompt && run.prompt.kind !== 'SIGN_IT' && run.outcome === 'FIGHTING') run = play(boss, run, true);
      if (run.prompt?.kind !== 'SIGN_IT') continue;
      asked.add(run.sign!.id);
      expect(run).toMatchObject({ remainingMs: 20_000, cameraAnswer: true });
      const hp = run.hp;
      expect(boss.answerBoss(run.sign!.id)).toMatchObject({ hp: hp - 10, last: { correct: true } });
    }
    expect([...asked]).toEqual(['hello']); // the only camera-scorable greeting
  });

  it('offers the camera for a scenario answered by a camera-scorable sign', () => {
    const { lessons, boss } = setup();
    finishLessons(lessons, 'everyday-greetings');
    for (let n = 0; n < 6; n++) {
      let run = boss.startBossFight('everyday-greetings', { relaxed: true })!;
      for (let i = 0; i < 9 && run.prompt; i++, run = play(boss, run, true)) {
        const scorable = run.sign?.scoringMode !== 'SELF_CHECK_VIDEO';
        expect(run.cameraAnswer).toBe((run.prompt.kind === 'SITUATION' && scorable) || run.prompt.kind === 'SIGN_IT');
      }
    }
  });

  it('fingerspells bonus words in alphabet modules: a finished word hits, a wrong letter misses', () => {
    const { lessons, boss } = setup();
    finishLessons(lessons, 'alphabet-a-m');
    let run = boss.startBossFight('alphabet-a-m', { relaxed: true })!;
    const kinds = new Set<string>();
    while (run.prompt && run.prompt.kind !== 'SPELL_WORD') {
      kinds.add(run.prompt.kind);
      run = play(boss, run, true);
    }
    expect(run.prompt?.kind).toBe('SPELL_WORD');
    const spell = run.prompt as Extract<BossRun['prompt'], { kind: 'SPELL_WORD' }>;
    const hp = run.hp;
    expect(() => boss.answerBoss('alphabet-a')).toThrow('NOT_A_CHOICE');
    run = boss.spellBossLetter(spell.letterIds[0]);
    expect(run).toMatchObject({ spelled: spell.word[0], hp, lives: 3 });
    for (const id of spell.letterIds.slice(1)) run = boss.spellBossLetter(id);
    expect(run).toMatchObject({ hp: hp - 10, spelled: '', last: { correct: true } });
    if (run.prompt?.kind !== 'SPELL_WORD') expect(() => boss.spellBossLetter('alphabet-a')).toThrow('NOT_A_SPELL_WORD');
    while (run.prompt) {
      kinds.add(run.prompt.kind);
      run = play(boss, run, true);
    }
    expect([...kinds].some((k) => k !== 'SPELL_WORD')).toBe(true); // card-pick questions are mixed in too
  });
});
