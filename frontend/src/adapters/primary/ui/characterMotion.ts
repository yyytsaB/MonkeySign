import type { BossRun } from '../../../ports/inbound/bossFightPort';
import type { BossPose, MascotPose } from './Mascot';
import type { BossDisplay } from './bossMascot';

/** Mon's GPU-composited motion states. Continuous loops are reserved for non-exercise contexts. */
export type MonMotion = 'bob' | 'swing' | 'peek' | 'celebrate' | 'droop' | 'tilt' | 'settle' | 'none';

/** Where Mon appears: active exercises use reaction-only motion to keep cognitive load low. */
export type MonMotionContext = 'idle' | 'reaction' | 'dialog' | 'still';

/** The grumpy turtle boss's GPU-composited motion states. */
export type BossMotion =
  | 'sway'
  | 'pulse'
  | 'hit'
  | 'taunt'
  | 'defeated-fierce'
  | 'defeated-nod'
  | 'defeated-droop'
  | 'settle'
  | 'none';

export type BossMotionContext = 'pre-fight' | 'battle' | 'companion';

/** Chooses an HCI-safe motion state for Mon given his pose and screen context. */
export function monMotionFor(pose: MascotPose, context: MonMotionContext = 'idle'): MonMotion {
  if (context === 'still' || pose === 'avatar') return 'none';
  if (context === 'dialog') return pose === 'peek' ? 'peek' : 'settle';

  if (context === 'reaction') {
    if (pose === 'cheer' || pose === 'thumbs-up') return 'celebrate';
    if (pose === 'worried') return 'droop';
    if (pose === 'think') return 'tilt';
    if (pose === 'peek') return 'peek';
    return 'settle';
  }

  // Non-exercise idle contexts (Welcome, Home, Loading, Module companions).
  if (pose === 'hanging') return 'swing';
  if (pose === 'wave' || pose === 'cheer' || pose === 'thumbs-up') return 'bob';
  if (pose === 'peek') return 'peek';
  if (pose === 'think') return 'tilt';
  if (pose === 'worried') return 'droop';
  return 'settle';
}

/** Chooses a motion state for the turtle boss based on his display state and screen context. */
export function bossMotionFor(
  display: Pick<BossDisplay, 'pose' | 'reaction'>,
  context: BossMotionContext = 'battle',
): BossMotion {
  if (display.pose === 'avatar') return 'none';
  if (context === 'companion') return 'pulse';
  if (context === 'pre-fight') return display.reaction === 'idle' ? 'sway' : bossMotionFor(display, 'battle');

  if (display.reaction === 'hit') return 'hit';
  if (display.reaction === 'taunt') return 'taunt';
  if (display.reaction === 'defeated') {
    if (display.pose === 'fierce') return 'defeated-fierce';
    if (display.pose === 'worried') return 'defeated-droop';
    return 'defeated-nod';
  }
  return 'settle';
}

/** True when the boss is actively fighting and at or below 30% HP. */
export function isBossLowHp(run: BossRun | null): boolean {
  if (!run || run.outcome !== 'FIGHTING' || run.maxHp <= 0) return false;
  return run.hp > 0 && run.hp / run.maxHp <= 0.3;
}

/** Helper type export for callers wiring BossPose directly. */
export type { BossPose };
