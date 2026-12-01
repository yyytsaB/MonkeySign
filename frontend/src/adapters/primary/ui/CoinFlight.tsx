import { useEffect, useRef, useState, type RefObject } from 'react';
import { flightKeyframes, useBeats, type Timeline } from './cutscene';

const COINS = 4;
const FLIGHT_MS = 550;
const STAGGER_MS = 70;
type CoinBeat = 'FLY' | 'TICK';
/** The coins fly (the last one leaves 3 staggers after the first), then the chip counts up. */
const TIMELINE: Timeline<CoinBeat> = [
  ['FLY', FLIGHT_MS + (COINS - 1) * STAGGER_MS],
  ['TICK', 450],
];

/**
 * Barya earned in an activity (the animation pass, Dec 1): a few small coins arc from the middle of the page into the
 * header's Barya chip, then the chip counts up (`onLanded`). Decoration that never blocks: no pointer events, hidden
 * from screen readers (the chip's name already says the new total). Not shown with reduced motion.
 */
export function CoinFlight({ target, onLanded, onDone }: { target: RefObject<HTMLElement | null>; onLanded: () => void; onDone: () => void }) {
  const beat = useBeats(TIMELINE, onDone);
  const field = useRef<HTMLDivElement>(null);
  const landed = useRef(onLanded);
  useEffect(() => {
    landed.current = onLanded;
  });
  useEffect(() => {
    if (beat === 'TICK') landed.current();
  }, [beat]);
  useEffect(() => {
    const chip = target.current?.getBoundingClientRect();
    if (!chip || !field.current) return;
    const flights = [...field.current.children].map((coin, i) =>
      coin.animate(flightKeyframes(coin.getBoundingClientRect(), chip, { lift: 90, land: false }), {
        duration: FLIGHT_MS,
        delay: i * STAGGER_MS,
        fill: 'both',
      }),
    );
    return () => flights.forEach((f) => f.cancel());
  }, [target]);
  return (
    <div ref={field} className={`coin-flight is-${beat.toLowerCase()}`} data-beat={beat} aria-hidden="true">
      {Array.from({ length: COINS }, (_, i) => (
        <span key={i} className="coin" />
      ))}
    </div>
  );
}

/** The chip's number counting up from `from` to `to` once `run` (a few steps, about 0.4 s). */
export function TickingCount({ from, to, run }: { from: number; to: number; run: boolean }) {
  const [shown, setShown] = useState(from);
  useEffect(() => {
    if (!run) return;
    const step = Math.max(1, Math.ceil((to - from) / 8));
    let value = from;
    const timer = window.setInterval(() => {
      value = Math.min(to, value + step);
      setShown(value);
      if (value >= to) window.clearInterval(timer);
    }, 45);
    return () => window.clearInterval(timer);
  }, [run, from, to]);
  return <>{run ? shown : from}</>;
}
