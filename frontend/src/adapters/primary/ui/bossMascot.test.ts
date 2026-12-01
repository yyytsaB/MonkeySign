import { describe, expect, it } from 'vitest';
import type { BossRun } from '../../../ports/inbound/bossFightPort';
import { arenaFor, BOSS_IDLE_TAUNTS_PINOY, BOSS_LOSE_LINES_PINOY, BOSS_WIN_LINES_PINOY, bossDisplayFor } from './bossMascot';

const baseRun = (overrides: Partial<BossRun> = {}): BossRun => ({
  moduleSlug: 'everyday-greetings',
  prompt: { kind: 'PICK_MEANING', signId: 'hello', optionIds: [] },
  sign: null,
  options: [],
  situation: null,
  spelled: '',
  cameraAnswer: false,
  hp: 100,
  maxHp: 100,
  damage: 10,
  lives: 3,
  maxLives: 3,
  hits: 0,
  misses: 0,
  last: null,
  relaxed: false,
  remainingMs: 10_000,
  timerPaused: false,
  outcome: 'FIGHTING',
  boosters: [],
  ...overrides,
});

describe('bossDisplayFor', () => {
  it('shows the grumpy waving turtle before a fight starts', () => {
    expect(bossDisplayFor(null, 'PINOY').pose).toBe('wave');
    expect(bossDisplayFor(null, 'CLASSROOM').pose).toBe('wave');
  });

  it('picks fierce, sign, and think on opening prompts', () => {
    expect(bossDisplayFor(baseRun(), 'PINOY').pose).toBe('fierce');
    expect(bossDisplayFor(baseRun(), 'PINOY', { signing: true }).pose).toBe('sign');
    expect(bossDisplayFor(baseRun(), 'PINOY', { signing: true, waiting: true }).pose).toBe('think');
    expect(bossDisplayFor(baseRun({ prompt: { kind: 'SPELL_WORD', word: 'LODI', letterIds: [], tileIds: [] } }), 'PINOY').pose).toBe('think');
  });

  it('reacts with worried on a hit and cheer on a miss or timeout', () => {
    const hit = bossDisplayFor(baseRun({ hp: 90, hits: 1, last: { correct: true, timedOut: false, answer: null } }), 'PINOY');
    expect(hit.pose).toBe('worried');
    expect(hit.reaction).toBe('hit');

    const miss = bossDisplayFor(baseRun({ lives: 2, misses: 1, last: { correct: false, timedOut: false, answer: null } }), 'PINOY');
    expect(miss.pose).toBe('cheer');
    expect(miss.reaction).toBe('taunt');

    const timeout = bossDisplayFor(baseRun({ lives: 2, misses: 1, last: { correct: false, timedOut: true, answer: null } }), 'CLASSROOM');
    expect(timeout.pose).toBe('cheer');
    expect(timeout.line).toMatch(/Time expired/);
  });

  it('cycles through all Pinoy win dialogues and always pairs the rematch threat with the frustrated (fierce) sprite', () => {
    const cleared = baseRun({ hp: 0, outcome: 'CLEARED', prompt: null });
    const seen = BOSS_WIN_LINES_PINOY.map((_, i) => bossDisplayFor(cleared, 'PINOY', { outcomeRoll: i }));

    expect(seen.map((d) => d.line)).toEqual([
      "Hmph. Hindi pa 'to ang huli nating pagtutuos!",
      "May bitaw ka ah. Oh, sa'yo na yang saging.",
      'Pwede ba makahingi kahit isang saging lang? 八(•᷄ □•᷅   )',
    ]);
    const frustrated = seen.find((d) => d.line === "Hmph. Hindi pa 'to ang huli nating pagtutuos!");
    expect(frustrated?.pose).toBe('fierce');
    expect(bossDisplayFor(cleared, 'CLASSROOM').pose).toBe('thumbs-up');
  });

  it('cycles through all Pinoy lose dialogues with the taunting cheer sprite', () => {
    const lost = baseRun({ lives: 0, outcome: 'LOST', prompt: null });
    const seen = BOSS_LOSE_LINES_PINOY.map((_, i) => bossDisplayFor(lost, 'PINOY', { outcomeRoll: i }));

    expect(seen.map((d) => d.line)).toEqual([
      "Haha, 'di mo 'ko matatalo, boi. Kilalanin mo kung sino binabangga mo.",
      "Anong gentle, gentle. Masyado na 'kong malakas para sa mundo ng mga tao.",
      'GG EZ.',
      'Kulang ka pa sa HUSS HUSS HUSS!',
    ]);
    for (const d of seen) expect(d.pose).toBe('cheer');
    expect(bossDisplayFor(lost, 'CLASSROOM').pose).toBe('cheer');
  });
});

// The arena (user's Pagong at Matsing mockup, Dec 1): what Mon and the turtle show for each beat of the choreography.
describe('arenaFor', () => {
  const at = (run: BossRun | null, beat: Parameters<typeof arenaFor>[2], tone: 'PINOY' | 'CLASSROOM' = 'PINOY') =>
    arenaFor(run, tone, beat, bossDisplayFor(run, tone, { outcomeRoll: 0 }));

  it('settles on the fight pose the turtle already has (Mon ready, both breathing)', () => {
    expect(at(baseRun(), 'SETTLED')).toEqual({ mon: 'fierce', monMotion: 'breathe', boss: 'fierce', bossMotion: 'breathe', damage: null });
    const afterHit = baseRun({ hp: 90, hits: 1, last: { correct: true, timedOut: false, answer: null } });
    expect(at(afterHit, 'SETTLED')).toMatchObject({ boss: 'worried', bossMotion: 'breathe' });
  });

  it('a hit: Mon attacks, the turtle recoils, and the damage shows (with ! when doubled)', () => {
    const hit = baseRun({ hp: 90, hits: 1, last: { correct: true, timedOut: false, answer: null } });
    expect(at(hit, 'BOSS_HIT')).toEqual({ mon: 'attack', monMotion: 'lunge', boss: 'hit', bossMotion: 'hit', damage: '-10' });
    expect(at({ ...hit, damage: 20 }, 'BOSS_HIT').damage).toBe('-20!');
  });

  it('a miss: the turtle attacks and Mon is hurt; in the Pinoy tone the turtle gloats after', () => {
    const miss = baseRun({ lives: 2, misses: 1, last: { correct: false, timedOut: false, answer: null } });
    expect(at(miss, 'PLAYER_HIT')).toEqual({ mon: 'hurt', monMotion: 'hurt', boss: 'attack', bossMotion: 'lunge', damage: null });
    expect(at(miss, 'GLOAT')).toMatchObject({ mon: 'fierce', boss: 'laugh', bossMotion: 'laugh' });
  });

  it('low on HP the turtle shivers, worried', () => {
    const low = baseRun({ hp: 30, hits: 7, last: { correct: true, timedOut: false, answer: null } });
    expect(at(low, 'SETTLED')).toMatchObject({ boss: 'worried', bossMotion: 'shiver' });
  });

  it('idle personality: a smirk or a laugh, with a cheeky line of its own', () => {
    expect(at(baseRun(), 'SMIRK')).toMatchObject({ boss: 'smirk', bossMotion: 'smirk' });
    expect(at(baseRun(), 'LAUGH')).toMatchObject({ boss: 'laugh', bossMotion: 'laugh' });
    expect(BOSS_IDLE_TAUNTS_PINOY.SMIRK.trim()).not.toBe('');
    expect(BOSS_IDLE_TAUNTS_PINOY.LAUGH.trim()).not.toBe('');
  });

  it('Classroom Mode never gloats, smirks or laughs: those beats stay settled', () => {
    const miss = baseRun({ lives: 2, misses: 1, last: { correct: false, timedOut: false, answer: null } });
    for (const beat of ['GLOAT', 'SMIRK', 'LAUGH'] as const) {
      expect(at(miss, beat, 'CLASSROOM')).toEqual(at(miss, 'SETTLED', 'CLASSROOM'));
    }
  });

  it('the end: Mon cheers over a wobbling turtle, or droops while the turtle laughs', () => {
    const cleared = baseRun({ hp: 0, hits: 10, outcome: 'CLEARED', last: { correct: true, timedOut: false, answer: null } });
    expect(at(cleared, 'SETTLED')).toMatchObject({ mon: 'cheer', monMotion: 'hop', boss: bossDisplayFor(cleared, 'PINOY', { outcomeRoll: 0 }).pose, bossMotion: 'wobble' });
    const lost = baseRun({ lives: 0, misses: 3, outcome: 'LOST', last: { correct: false, timedOut: true, answer: null } });
    expect(at(lost, 'SETTLED')).toMatchObject({ mon: 'worried', monMotion: 'droop', boss: 'laugh', bossMotion: 'laugh' });
    expect(at(lost, 'SETTLED', 'CLASSROOM')).toMatchObject({ mon: 'worried', boss: 'cheer', bossMotion: 'breathe' });
  });
});
