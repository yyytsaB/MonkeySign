import { BossMascot, Mascot } from './Mascot';
import { keepFocus, useBeats, useSkipKeys, type Timeline } from './cutscene';

type VsBeat = 'ENTER' | 'CLASH' | 'SPLIT';
/** The brief's pacing (~2.2 s): the halves slam in, VS lands and holds, the halves slide apart. */
const TIMELINE: Timeline<VsBeat> = [
  ['ENTER', 450],
  ['CLASH', 1200],
  ['SPLIT', 550],
];

/** The seam both halves share (the VS sits on it): 60 % across the top to 40 % across the bottom; upright on a tall screen. */
const Seam = () => (
  <svg className="vs-seam" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <line className="is-wide" x1="60" y1="0" x2="40" y2="100" />
    <line className="is-tall" x1="0" y1="58" x2="100" y2="42" />
  </svg>
);

/** The spark burst behind VS as it lands. */
const Burst = () => (
  <svg className="vs-burst" viewBox="0 0 100 100" aria-hidden="true">
    <path d="M50 2l7 30 27-16-17 26 31 8-31 8 17 26-27-16-7 30-7-30-27 16 17-26-31-8 31-8-17-26 27 16z" />
  </svg>
);

/**
 * The VS clash before a Boss Fight (the animation pass, Dec 1): a diagonal split slams in from both edges (Mon on warm
 * mahogany and gold, Pagong on crimson and forest), VS lands on the seam with a flash and a shake, then the halves slide
 * apart onto the arena already waiting underneath. Decoration (the fight is written out under it); a click or any key
 * skips it. Not shown with reduced motion.
 */
export function VsIntro({ onDone }: { onDone: () => void }) {
  const beat = useBeats(TIMELINE, onDone);
  useSkipKeys(onDone, true);
  return (
    <div className={`cutscene vs-intro is-${beat.toLowerCase()}`} data-beat={beat} aria-hidden="true" onMouseDown={keepFocus} onClick={onDone}>
      <div className="vs-half is-mon">
        <span className="vs-lines" />
        <div className="vs-side">
          <span className="vs-fighter">
            <Mascot pose="fierce" size={300} />
          </span>
          <p className="vs-name">MON</p>
        </div>
      </div>
      <div className="vs-half is-boss">
        <span className="vs-lines" />
        <div className="vs-side">
          <span className="vs-fighter">
            <BossMascot pose={beat === 'ENTER' ? 'smirk' : 'fierce'} size={300} />
          </span>
          <p className="vs-name">PAGONG</p>
          <p className="vs-sub" lang="fil">
            Ang Pagong at ang Matsing
          </p>
        </div>
      </div>
      <Seam />
      <div className="vs-center">
        <Burst />
        <p className="vs-badge">VS</p>
      </div>
    </div>
  );
}
