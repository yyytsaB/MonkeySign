import { describe, expect, it } from 'vitest';
import { addXp, emptyProgress, parseProgress, recordBossOutcome, recordModuleCleared, recordPowerupUsed } from './progress';
import {
  ACHIEVEMENTS,
  evaluateAchievements,
  moduleBadgeArt,
  moduleBadgeFor,
  newlyEarnedAchievements,
} from './achievements';

describe('achievements domain', () => {
  it('starts with all 20 badges (4 module + 16 progression) not started on fresh progress', () => {
    const overview = evaluateAchievements(emptyProgress());
    expect(overview.all).toHaveLength(20);
    expect(overview.earned).toHaveLength(0);
    expect(overview.inProgress).toHaveLength(0);
    expect(overview.notStarted).toHaveLength(20);
    expect(overview.bananaStage.currentTitle).toBe('Seedling');
    expect(overview.bananaStage.nextTitle).toBe('Puso ng Saging');
  });

  it('unlocks each module badge when its Boss Fight is cleared and filters by visible catalog modules', () => {
    const cleared = recordModuleCleared(recordModuleCleared(emptyProgress(), 'alphabet-a-m'), 'everyday-greetings');
    const overview = evaluateAchievements(cleared);
    expect(overview.earned.map((a) => a.id)).toEqual(['module-alphabet-a-m', 'module-everyday-greetings']);
    expect(moduleBadgeFor('alphabet-n-z')?.title).toBe('Titik N–Z');
    expect(moduleBadgeArt('common-phrases')).toBe('module-common-phrases');
    expect(moduleBadgeArt('unknown-module')).toBe('module-alphabet-a-m');

    const filtered = evaluateAchievements(cleared, ['alphabet-a-m']);
    expect(filtered.all).toHaveLength(17); // 1 visible module badge + 16 progression badges
    expect(filtered.earned.map((a) => a.id)).toEqual(['module-alphabet-a-m']);
  });

  it('progresses through all 6 banana growth stages as lifetime XP grows', () => {
    let s = addXp(emptyProgress(), 50);
    let ov = evaluateAchievements(s);
    expect(ov.bananaStage.currentTitle).toBe('Puso ng Saging');
    expect(ov.earned.map((a) => a.id)).toEqual(['xp-puso']);
    expect(ov.inProgress.map((a) => a.id)).toContain('xp-dahon');

    s = addXp(s, 1950); // 2000 XP
    ov = evaluateAchievements(s);
    expect(ov.bananaStage.currentTitle).toBe('Isang Buwig');
    expect(ov.bananaStage.nextTitle).toBeNull();
    expect(ov.earned.filter((a) => a.category === 'XP')).toHaveLength(6);
  });

  it('unlocks Walang Sablay only on a 0-miss boss victory', () => {
    const sloppy = recordBossOutcome(emptyProgress(), { cleared: true, misses: 1 });
    expect(evaluateAchievements(sloppy).earned.some((a) => a.id === 'ape-together-strong')).toBe(false);

    const flawless = recordBossOutcome(sloppy, { cleared: true, misses: 0 });
    expect(evaluateAchievements(flawless).earned.some((a) => a.id === 'ape-together-strong')).toBe(true);
  });

  it('tracks Slow and Steady Wins the Race across 5 consecutive losses and resets streak on win', () => {
    let s = emptyProgress();
    for (let i = 0; i < 4; i++) s = recordBossOutcome(s, { cleared: false, misses: 3 });
    expect(evaluateAchievements(s).inProgress.find((a) => a.id === 'slow-and-steady')?.current).toBe(4);

    // Winning resets the active loss streak before reaching 5
    s = recordBossOutcome(s, { cleared: true, misses: 1 });
    expect(s.achievements.bossLossStreak).toBe(0);
    expect(evaluateAchievements(s).earned.some((a) => a.id === 'slow-and-steady')).toBe(false);

    // 5 losses in a row unlocks it permanently
    for (let i = 0; i < 5; i++) s = recordBossOutcome(s, { cleared: false, misses: 3 });
    expect(evaluateAchievements(s).earned.some((a) => a.id === 'slow-and-steady')).toBe(true);
  });

  it('tracks Suki ni Mon store item tiers at 5, 10, 15, and 20 items', () => {
    let s = recordPowerupUsed(emptyProgress(), 3);
    expect(evaluateAchievements(s).inProgress.find((a) => a.id === 'suki-5')?.current).toBe(3);

    s = recordPowerupUsed(s, 17); // 20 total
    const earnedStore = evaluateAchievements(s).earned.filter((a) => a.category === 'STORE').map((a) => a.id);
    expect(earnedStore).toEqual(['suki-5', 'suki-10', 'suki-15', 'suki-20']);
  });

  it('carries the numeric goal in every multi-step badge description so locked rows stay self-explanatory', () => {
    for (const def of ACHIEVEMENTS) {
      if (def.target > 1) {
        expect(def.description).toContain(def.target.toLocaleString());
      }
    }
  });

  it('reports newly earned badges compared to an earlier snapshot', () => {
    const before = new Set(evaluateAchievements(emptyProgress()).earned.map((a) => a.id));
    const after = evaluateAchievements(addXp(emptyProgress(), 160));
    expect(newlyEarnedAchievements(before, after).map((a) => a.id)).toEqual(['xp-puso', 'xp-dahon']);
  });

  it('preserves xp and achievement stats across parseProgress serialization', () => {
    let s = addXp(emptyProgress(), 400);
    s = recordPowerupUsed(s, 6);
    s = recordBossOutcome(s, { cleared: true, misses: 0 });
    const parsed = parseProgress(JSON.parse(JSON.stringify(s)));
    expect(parsed.xp).toBe(400);
    expect(parsed.achievements.powerupsUsed).toBe(6);
    expect(parsed.achievements.bossFlawlessWins).toBe(1);
  });
});
