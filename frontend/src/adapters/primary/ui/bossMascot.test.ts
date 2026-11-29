import { describe, expect, it } from 'vitest';
import type { BossRun } from '../../../ports/inbound/bossFightPort';
import { BOSS_LOSE_LINES_PINOY, BOSS_WIN_LINES_PINOY, bossDisplayFor } from './bossMascot';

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
