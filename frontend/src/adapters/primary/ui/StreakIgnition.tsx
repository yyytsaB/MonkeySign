import { useRef, type CSSProperties } from 'react';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import { WeeklyActivity } from './AppNav';
import { useModal, useSkipKeys } from './cutscene';

/** Mon's line under the counter, in the learner's tone. */
const LINE: Record<MascotTone, (days: number) => string> = {
  PINOY: (days) => (days === 1 ? 'Simula na ang streak mo! Balik ka bukas.' : 'Ang init! Tuloy-tuloy lang, balik ka bukas.'),
  CLASSROOM: (days) =>
    days === 1 ? 'Your streak has started. Come back tomorrow to keep it going.' : 'You practised today. Come back tomorrow to keep it going.',
};
/** Where the surge's golden sparks fly (degrees from straight up). */
const SPARKS = [-70, -48, -26, -8, 10, 30, 52, 72];

/** A layered cartoon flame: outer tongue, a gold middle, a yellow heart, and a tongue on each side. */
export const Flame = () => (
  <svg className="streak-flame" viewBox="0 0 120 160" aria-hidden="true">
    <path className="flame-side is-left" d="M33 96c-12-8-16-26-8-40 2 12 9 18 17 22z" />
    <path className="flame-side is-right" d="M87 96c12-8 16-26 8-40-2 12-9 18-17 22z" />
    <path className="flame-outer" d="M60 6c6 28 32 44 38 78 6 34-12 66-38 70-26-4-44-26-40-56 3-22 18-30 22-52 6 12 10 20 18 24-2-20-6-44 0-64z" />
    <path className="flame-mid" d="M60 50c4 18 26 30 26 58 0 22-12 38-26 40-16-2-28-18-26-40 2-14 10-20 12-34 4 8 8 12 14 14-2-14-2-26 0-38z" />
    <path className="flame-core" d="M60 92c2 10 14 18 14 32 0 12-6 20-14 22-8-2-14-10-14-22 0-8 6-12 8-20 2 4 4 6 6 8 0-8-2-14 0-20z" />
  </svg>
);

export interface StreakIgnitionProps {
  /** The streak before today's first activity, and after it. */
  from: number;
  to: number;
  /** Monday to Sunday: the days of the live streak (today included). */
  week: readonly boolean[];
  /** Today, 0 = Monday. */
  today: number;
  tone: MascotTone;
  onDone: () => void;
}

/**
 * The daily streak ignition (the animation pass, Dec 1), once a day when the first activity raises the streak: a big
 * flame burns over the dimmed page (no card), surges with golden sparks as the old count rolls up out of its slot and
 * the new one rolls in, and today's dot is checked in on the week. A modal dialog: Continue (or Escape) closes it.
 * With reduced motion it simply shows the new count.
 */
export function StreakIgnition({ from, to, week, today, tone, onDone }: StreakIgnitionProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useModal(dialog);
  useSkipKeys(onDone);
  return (
    <dialog ref={dialog} className="spotlight streak-ignition" aria-labelledby="streak-title" aria-describedby="streak-line">
      <div className="streak-stage" aria-hidden="true">
        <span className="streak-glow" />
        <Flame />
        {SPARKS.map((deg) => (
          <span key={deg} className="streak-spark" style={{ '--a': `${deg}deg` } as CSSProperties} />
        ))}
      </div>
      <h2 id="streak-title" className="streak-title">
        <span className="visually-hidden">{to === 1 ? 'Streak started: 1 day!' : `${to}-day streak!`}</span>
        <span className="odometer" aria-hidden="true">
          <span className="odo-reel">
            <span>{from}</span>
            <span>{to}</span>
          </span>
        </span>
        <span className="streak-unit" aria-hidden="true">
          day streak
        </span>
      </h2>
      <WeeklyActivity week={week} stamp={today} className="streak-week" />
      <p id="streak-line" className="streak-line">
        {LINE[tone](to)}
      </p>
      <button type="button" className="primary" onClick={onDone}>
        Continue
      </button>
    </dialog>
  );
}
