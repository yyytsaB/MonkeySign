import { useEffect, useRef, type RefObject } from 'react';
import { Swords } from 'lucide-react';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import { BossMascot } from './Mascot';
import { keepFocus, useBeats, useSkipKeys, type Timeline } from './cutscene';
import { usePrefersReducedMotion } from './useReducedMotion';

type UnlockBeat = 'ENTER' | 'TAUNT' | 'FLY' | 'IMPACT';
/** The brief's pacing (~3.4 s): Pagong and the emblem enter, his taunt holds, the emblem flies, the node takes the hit. */
const TIMELINE: Timeline<UnlockBeat> = [
  ['ENTER', 450],
  ['TAUNT', 1650],
  ['FLY', 850],
  ['IMPACT', 450],
];
const FLIGHT_MS = 800;
const LINE: Record<MascotTone, string> = { PINOY: "Subukan mo 'ko.", CLASSROOM: 'Module Boss Fight Unlocked' };

/**
 * The emblem's flight onto the node: points along a curve that rises before it drops (a quadratic Bézier from the
 * emblem's centre to the node's), shrinking to the node's size and speeding up into the hit.
 */
function flightKeyframes(from: DOMRect, to: DOMRect): Keyframe[] {
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const scale = to.width / from.width;
  const control = { x: dx * 0.35, y: Math.min(0, dy) - 160 };
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    const u = 0.25 * t + 0.75 * t * t; // eases in: the slam is the fastest part
    const x = 2 * (1 - u) * u * control.x + u * u * dx;
    const y = 2 * (1 - u) * u * control.y + u * u * dy;
    const s = 1 + (scale - 1) * u;
    return { transform: `translate(${x}px, ${y}px) rotate(${-14 * Math.sin(Math.PI * u)}deg) scale(${s})` };
  });
}

export interface BossUnlockCutsceneProps {
  tone: MascotTone;
  /** The Boss Fight node the emblem lands on. */
  target: RefObject<HTMLElement | null>;
  /** The emblem hits the node: its padlock shatters and it lights up. */
  onImpact: () => void;
  onDone: () => void;
}

/**
 * The Boss Fight unlock (the animation pass, Dec 1), played once on the module page after the lesson that opens the
 * fight: over the dimmed path Pagong and a big crossed-swords emblem appear with his taunt; then the emblem flies into
 * the Boss Fight node, whose padlock shatters as it lights up with a glow. A click or Escape skips it. With reduced motion the beats
 * simply cut (no flight); the words are announced.
 */
export function BossUnlockCutscene({ tone, target, onImpact, onDone }: BossUnlockCutsceneProps) {
  const reduce = usePrefersReducedMotion();
  const beat = useBeats(TIMELINE, onDone);
  useSkipKeys(onDone);
  const emblem = useRef<HTMLSpanElement>(null);
  const impact = useRef(onImpact);
  useEffect(() => {
    impact.current = onImpact;
  });

  useEffect(() => {
    // The node in view under the scrim (again before the flight: focus may have scrolled the page meanwhile).
    if (beat === 'ENTER' || beat === 'FLY') target.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (beat === 'IMPACT') impact.current();
    if (beat !== 'FLY' || reduce || !emblem.current || !target.current) return;
    const flight = emblem.current.animate(flightKeyframes(emblem.current.getBoundingClientRect(), target.current.getBoundingClientRect()), {
      duration: FLIGHT_MS,
      fill: 'forwards',
    });
    return () => flight.cancel();
  }, [beat, reduce, target]);

  return (
    <div className={`cutscene boss-unlock is-${beat.toLowerCase()}`} data-beat={beat} onMouseDown={keepFocus} onClick={onDone}>
      <span className="unlock-scrim" aria-hidden="true" />
      <div className="unlock-stage" aria-hidden="true">
        <span className="unlock-glow" />
        <span className="unlock-boss">
          <BossMascot pose={beat === 'ENTER' ? 'smirk' : 'fierce'} size={240} />
        </span>
        <span className="unlock-emblem" ref={emblem}>
          <Swords size={76} strokeWidth={2.4} />
        </span>
      </div>
      <p className="unlock-line" aria-hidden="true">
        {LINE[tone]}
      </p>
      <p className="visually-hidden" role="status">
        {beat === 'ENTER' ? '' : 'Boss Fight unlocked.'}
      </p>
    </div>
  );
}
