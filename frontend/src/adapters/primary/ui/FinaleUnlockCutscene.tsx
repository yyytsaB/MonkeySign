import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { Trophy } from 'lucide-react';
import { flightKeyframes, keepFocus, useBeats, useSkipKeys, type Timeline } from './cutscene';
import { usePrefersReducedMotion } from './useReducedMotion';

type FinaleBeat = 'ENTER' | 'UNLOCK' | 'FLY' | 'IMPACT';
/** The brief's pacing (~3.35 s): the sealed trophy appears, the padlock bursts open, the trophy flies to its stop. */
const TIMELINE: Timeline<FinaleBeat> = [
  ['ENTER', 1100],
  ['UNLOCK', 1000],
  ['FLY', 850],
  ['IMPACT', 400],
];
const FLIGHT_MS = 750;
/** Where the padlock's golden sparks fly (degrees). */
const SPARKS = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

/** A big brass padlock: its shackle lifts off the body when it opens. */
const Padlock = () => (
  <svg className="brass-lock" viewBox="0 0 100 120" aria-hidden="true">
    <defs>
      <linearGradient id="brass-body" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#f8dc84" />
        <stop offset="0.5" stopColor="#c8932f" />
        <stop offset="1" stopColor="#8a5a14" />
      </linearGradient>
    </defs>
    <path className="lock-shackle" d="M29 54V35a21 21 0 0 1 42 0v19" fill="none" stroke="#8a6a26" strokeWidth="11" strokeLinecap="round" />
    <rect x="12" y="50" width="76" height="62" rx="14" fill="url(#brass-body)" stroke="#5c3d0c" strokeWidth="4" />
    <path d="M50 70a8 8 0 0 0-4 15v10h8V85a8 8 0 0 0-4-15z" fill="#4a300a" />
  </svg>
);

export interface FinaleUnlockCutsceneProps {
  /** The Alphabet Finale stop on the home path, where the trophy lands. */
  target: RefObject<HTMLElement | null>;
  /** The trophy lands: the stop's padlock goes and a golden ripple spreads. */
  onImpact: () => void;
  onDone: () => void;
}

/**
 * The Alphabet Finale unlock (the animation pass, Dec 1), played once on the home path after both alphabet Boss Fights
 * are won: over the dimmed page a golden trophy sealed by a brass padlock appears; the padlock rattles, its shackle
 * pops and it bursts into golden sparks; the trophy gleams, then flies into the Finale stop. A click or Escape skips
 * it. With reduced motion the beats simply cut (no flight); the words are announced.
 */
export function FinaleUnlockCutscene({ target, onImpact, onDone }: FinaleUnlockCutsceneProps) {
  const reduce = usePrefersReducedMotion();
  const beat = useBeats(TIMELINE, onDone);
  useSkipKeys(onDone);
  const trophy = useRef<HTMLSpanElement>(null);
  const impact = useRef(onImpact);
  useEffect(() => {
    impact.current = onImpact;
  });

  useEffect(() => {
    if (beat === 'ENTER' || beat === 'FLY') target.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (beat === 'IMPACT') impact.current();
    if (beat !== 'FLY' || reduce || !trophy.current || !target.current) return;
    const flight = trophy.current.animate(flightKeyframes(trophy.current.getBoundingClientRect(), target.current.getBoundingClientRect()), {
      duration: FLIGHT_MS,
      fill: 'forwards',
    });
    return () => flight.cancel();
  }, [beat, reduce, target]);

  const open = beat !== 'ENTER';
  return (
    <div className={`cutscene finale-unlock is-${beat.toLowerCase()}`} data-beat={beat} onMouseDown={keepFocus} onClick={onDone}>
      <span className="unlock-scrim" aria-hidden="true" />
      <p key={open ? 'open' : 'sealed'} className="finale-unlock-title" aria-hidden="true">
        {open ? 'Alphabet Finale Unlocked' : 'Alphabet Finale'}
      </p>
      <div className="finale-unlock-stage" aria-hidden="true">
        <span className="finale-aura" />
        <span className="unlock-trophy" ref={trophy}>
          <Trophy size={84} strokeWidth={2.2} />
          <span className="trophy-sheen" />
        </span>
        <span className="finale-lock">
          <Padlock />
        </span>
        {SPARKS.map((deg) => (
          <span key={deg} className="lock-spark" style={{ '--a': `${deg}deg` } as CSSProperties} />
        ))}
      </div>
      <p className="finale-unlock-sub" aria-hidden="true">
        Sign all 26 letters A–Z
      </p>
      <p className="visually-hidden" role="status">
        {open ? 'Alphabet Finale unlocked: sign all 26 letters, A to Z.' : ''}
      </p>
    </div>
  );
}
