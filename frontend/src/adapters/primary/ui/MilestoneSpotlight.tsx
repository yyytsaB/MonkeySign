import { useRef, type CSSProperties, type ReactNode } from 'react';
import { Award } from 'lucide-react';
import { useModal, useSkipKeys } from './cutscene';

/** Confetti pieces: where each starts across the screen (%), its delay (ms), its turn (deg), its colour. */
const CONFETTI = [
  [6, 0, 220, '#ffd36b'], [14, 260, -160, '#ff7a59'], [22, 90, 300, '#7fd1a8'], [30, 420, -240, '#ffffff'],
  [38, 180, 200, '#ffd36b'], [46, 520, -300, '#ff7a59'], [54, 40, 260, '#7fd1a8'], [62, 340, -200, '#ffd36b'],
  [70, 140, 280, '#ffffff'], [78, 460, -260, '#ff7a59'], [86, 220, 240, '#ffd36b'], [94, 380, -220, '#7fd1a8'],
] as const;

export interface MilestoneSpotlightProps {
  /** The small golden line over the title ("Module cleared"). */
  kicker: string;
  title: string;
  /** One short line of what was done. */
  stats: string;
  /** The hero in the middle of the sunburst (the badge art, once it is decided; see PlaceholderMedal). */
  children: ReactNode;
  onContinue: () => void;
}

/**
 * A milestone's celebration (the animation pass, Dec 1): over the dimmed, blurred page (no card) a golden sunburst
 * turns slowly behind the centrepiece and confetti falls once; a golden kicker, the title, one stats line and Continue.
 * A modal dialog (Escape closes it too). Nothing keeps moving: the sunburst stops after about 4.5 s (WCAG 2.2.2);
 * with reduced motion it is still.
 */
export function MilestoneSpotlight({ kicker, title, stats, children, onContinue }: MilestoneSpotlightProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useModal(dialog);
  useSkipKeys(onContinue);
  return (
    <dialog ref={dialog} className="spotlight milestone-spotlight" aria-labelledby="milestone-title" aria-describedby="milestone-stats">
      <span className="confetti-field" aria-hidden="true">
        {CONFETTI.map(([x, delay, turn, colour]) => (
          <span key={x} className="confetti" style={{ '--x': `${x}%`, '--d': `${delay}ms`, '--r': `${turn}deg`, '--c': colour } as CSSProperties} />
        ))}
      </span>
      <div className="milestone-stage" aria-hidden="true">
        <span className="sunburst" />
        <span className="milestone-centre">{children}</span>
      </div>
      <p className="milestone-kicker">{kicker}</p>
      <h2 id="milestone-title" className="milestone-title">
        {title}
      </h2>
      <p id="milestone-stats" className="milestone-stats">
        {stats}
      </p>
      <button type="button" className="primary" onClick={onContinue}>
        Continue
      </button>
    </dialog>
  );
}

/** Today's placeholder medal for the centrepiece, until the badge illustrations are decided with the user. */
export function PlaceholderMedal() {
  return (
    <span className="medal-placeholder">
      <Award size={76} strokeWidth={2} />
    </span>
  );
}
