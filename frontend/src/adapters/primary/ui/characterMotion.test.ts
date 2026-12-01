import { describe, expect, it } from 'vitest';
import type { BossRun } from '../../../ports/inbound/bossFightPort';
import { bossMotionFor, isBossLowHp, monMotionFor } from './characterMotion';

const fakeBossRun = (overrides: Partial<BossRun> = {}): BossRun => ({
  moduleSlug: 'alphabet-a-m',
  outcome: 'FIGHTING',
  hp: 100,
  maxHp: 100,
  lives: 3,
  maxLives: 3,
  damage: 10,
  hits: 0,
  misses: 0,
  relaxed: true,
  boosters: [],
  remainingMs: null,
  timerPaused: false,
  prompt: null,
  sign: null,
  options: [],
  situation: null,
  cameraAnswer: false,
  spelled: '',
  last: null,
  ...overrides,
});

describe('monMotionFor', () => {
  it('keeps avatar and still contexts completely motionless', () => {
    expect(monMotionFor('avatar', 'idle')).toBe('none');
    expect(monMotionFor('wave', 'still')).toBe('none');
  });

  it('uses reaction-only motions during active exercises (no continuous idle loops)', () => {
    expect(monMotionFor('cheer', 'reaction')).toBe('celebrate');
    expect(monMotionFor('thumbs-up', 'reaction')).toBe('celebrate');
    expect(monMotionFor('worried', 'reaction')).toBe('droop');
    expect(monMotionFor('think', 'reaction')).toBe('tilt');
    expect(monMotionFor('sign', 'reaction')).toBe('settle');
    expect(monMotionFor('fierce', 'reaction')).toBe('settle');
  });

  it('uses gentle idle motions in non-exercise screens', () => {
    expect(monMotionFor('wave', 'idle')).toBe('bob');
    expect(monMotionFor('hanging', 'idle')).toBe('swing');
    expect(monMotionFor('cheer', 'idle')).toBe('bob');
    expect(monMotionFor('thumbs-up', 'idle')).toBe('bob');
  });

  it('uses peek entrance inside the camera consent dialog', () => {
    expect(monMotionFor('peek', 'dialog')).toBe('peek');
    expect(monMotionFor('sign', 'dialog')).toBe('settle');
  });
});

describe('bossMotionFor', () => {
  it('sways reluctantly pre-fight and pulses as a module companion', () => {
    expect(bossMotionFor({ pose: 'wave', reaction: 'idle' }, 'pre-fight')).toBe('sway');
    expect(bossMotionFor({ pose: 'fierce', reaction: 'idle' }, 'companion')).toBe('pulse');
  });

  it('uses settle for active battle idle poses to avoid distracting loops', () => {
    expect(bossMotionFor({ pose: 'fierce', reaction: 'idle' }, 'battle')).toBe('settle');
    expect(bossMotionFor({ pose: 'sign', reaction: 'idle' }, 'battle')).toBe('settle');
    expect(bossMotionFor({ pose: 'think', reaction: 'idle' }, 'battle')).toBe('settle');
  });

  it('maps hit, taunt, and each defeated outcome pose distinctly', () => {
    expect(bossMotionFor({ pose: 'worried', reaction: 'hit' }, 'battle')).toBe('hit');
    expect(bossMotionFor({ pose: 'cheer', reaction: 'taunt' }, 'battle')).toBe('taunt');
    expect(bossMotionFor({ pose: 'fierce', reaction: 'defeated' }, 'battle')).toBe('defeated-fierce');
    expect(bossMotionFor({ pose: 'thumbs-up', reaction: 'defeated' }, 'battle')).toBe('defeated-nod');
    expect(bossMotionFor({ pose: 'worried', reaction: 'defeated' }, 'battle')).toBe('defeated-droop');
  });

  it('keeps boss avatar motionless', () => {
    expect(bossMotionFor({ pose: 'avatar', reaction: 'idle' }, 'battle')).toBe('none');
  });
});

describe('isBossLowHp', () => {
  it('is true only while fighting at or below 30% HP', () => {
    expect(isBossLowHp(null)).toBe(false);
    expect(isBossLowHp(fakeBossRun({ hp: 40, maxHp: 100 }))).toBe(false);
    expect(isBossLowHp(fakeBossRun({ hp: 30, maxHp: 100 }))).toBe(true);
    expect(isBossLowHp(fakeBossRun({ hp: 10, maxHp: 100 }))).toBe(true);
    expect(isBossLowHp(fakeBossRun({ hp: 0, maxHp: 100, outcome: 'CLEARED' }))).toBe(false);
  });
});
