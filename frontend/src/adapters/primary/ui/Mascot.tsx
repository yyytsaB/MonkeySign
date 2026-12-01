import type { BossMotion, MonMotion } from './characterMotion';

/** Mon's poses, as named in the design (one image each in public/media/mascot/). */
export type MascotPose = 'wave' | 'sign' | 'cheer' | 'think' | 'thumbs-up' | 'worried' | 'fierce' | 'avatar' | 'hanging' | 'peek';

/** The grumpy turtle boss's poses (one image each in public/media/boss/). */
export type BossPose = 'wave' | 'sign' | 'cheer' | 'think' | 'thumbs-up' | 'worried' | 'fierce' | 'avatar';

/**
 * Mon, the salakot-wearing monkey. Decorative only: every mascot message is also written as text. The images are
 * interim cut-outs from the team's sprite sheet (about 260 px each); final exports replace the files, same names.
 */
export function Mascot({ pose = 'wave', size = 96, motion }: { pose?: MascotPose; size?: number; motion?: MonMotion }) {
  return (
    <img
      className="mascot"
      data-pose={pose}
      data-motion={motion && motion !== 'none' ? motion : undefined}
      src={`/media/mascot/${pose}.png`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
    />
  );
}

/** The grumpy turtle boss for Boss Fights. Decorative only: every fight state is also written as text. */
export function BossMascot({
  pose = 'fierce',
  size = 112,
  className,
  motion,
}: {
  pose?: BossPose;
  size?: number;
  className?: string;
  motion?: BossMotion;
}) {
  return (
    <img
      className={className ? `mascot boss-mascot ${className}` : 'mascot boss-mascot'}
      data-boss-pose={pose}
      data-boss-motion={motion && motion !== 'none' ? motion : undefined}
      src={`/media/boss/${pose}.png`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
    />
  );
}

/** While a screen's code downloads: Mon hangs about (gently swinging, still under reduced motion) above the words. */
export function Loading({ label }: { label: string }) {
  return (
    <div className="loading">
      <span className="loading-mon">
        <Mascot pose="hanging" size={110} />
      </span>
      <p>{label}</p>
    </div>
  );
}
