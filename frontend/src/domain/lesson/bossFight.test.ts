import { describe, expect, it } from 'vitest';
import { advanceBossFight, currentPrompt, startBossFight, type BossFightState } from './bossFight';

// SYNTHETIC_TEST_ONLY: prompts are opaque to the rules; strings stand in for questions.
const prompts = ['p1', 'p2', 'p3'];
const answer = (s: BossFightState<string>, results: ('hit' | 'miss' | 'timeout')[]) =>
  results.reduce(
    (state, r) => advanceBossFight(state, r === 'timeout' ? { timedOut: true } : { correct: r === 'hit' }),
    s,
  );

describe('startBossFight', () => {
  it('starts a full-health boss, three lives, on the first prompt', () => {
    const s = startBossFight(prompts);
    expect(s).toMatchObject({ hp: 100, lives: 3, hits: 0, misses: 0, outcome: 'FIGHTING' });
    expect(currentPrompt(s)).toBe('p1');
  });

  it('refuses an empty prompt list', () => {
    expect(() => startBossFight([])).toThrow(new RangeError('INVALID_BOSS_FIGHT'));
  });
});

describe('startBossFight with boosters', () => {
  it('can start with an extra life and double damage', () => {
    let s = startBossFight(['p'], { lives: 4, damage: 20 });
    expect(s).toMatchObject({ lives: 4, maxLives: 4, damage: 20 });
    s = advanceBossFight(s, { correct: true });
    expect(s.hp).toBe(80);
  });
});

describe('advanceBossFight', () => {
  it('deals 10 damage for a correct answer and moves to the next prompt', () => {
    const s = answer(startBossFight(prompts), ['hit']);
    expect(s).toMatchObject({ hp: 90, lives: 3, hits: 1 });
    expect(currentPrompt(s)).toBe('p2');
  });

  it('costs a life for a wrong answer or a time-out, and still moves on', () => {
    const s = answer(startBossFight(prompts), ['miss', 'timeout']);
    expect(s).toMatchObject({ hp: 100, lives: 1, misses: 2, outcome: 'FIGHTING' });
    expect(currentPrompt(s)).toBe('p3');
  });

  it('repeats the prompts when the boss outlasts them', () => {
    expect(currentPrompt(answer(startBossFight(prompts), ['hit', 'hit', 'hit']))).toBe('p1');
  });

  it('clears the boss at 0 HP after ten correct answers', () => {
    const s = answer(startBossFight(prompts), [...Array(9).fill('hit'), 'miss', 'hit']);
    expect(s).toMatchObject({ hp: 0, lives: 2, hits: 10, outcome: 'CLEARED' });
    expect(currentPrompt(s)).toBeNull();
  });

  it('ends the fight when the third life is lost', () => {
    const s = answer(startBossFight(prompts), ['hit', 'miss', 'timeout', 'miss']);
    expect(s).toMatchObject({ hp: 90, lives: 0, outcome: 'LOST' });
    expect(currentPrompt(s)).toBeNull();
  });

  it('ignores answers once the fight is over', () => {
    const lost = answer(startBossFight(prompts), ['miss', 'miss', 'miss']);
    expect(advanceBossFight(lost, { correct: true })).toBe(lost);
  });
});
