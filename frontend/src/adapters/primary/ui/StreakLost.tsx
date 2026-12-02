import { useRef } from 'react';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import { Mascot } from './Mascot';
import { Flame } from './StreakIgnition';
import { useModal, useSkipKeys } from './cutscene';

/** Mon's line and the way back, in the learner's tone (user's line, Dec 1: "Kinalimutan mo na ako"). */
const WORDS: Record<MascotTone, { mon: string; back: string }> = {
  PINOY: { mon: 'Kinalimutan mo na ako…', back: 'Isang lesson lang ngayon, simula na ulit ang streak mo.' },
  CLASSROOM: { mon: 'We missed you.', back: 'One lesson today starts a new streak.' },
};

export interface StreakLostProps {
  /** The streak that ended, in days. */
  days: number;
  best: number;
  tone: MascotTone;
  onDone: () => void;
}

/**
 * The streak lost (user decision, Dec 1): the first time the learner is back after the streak ended, Mon is sad over
 * the dimmed page (no card), the flame goes out and the count rolls down to 0. Continue (or Escape) only: no "start
 * again" button, since a lesson is short. Shown once: closing it settles the ended streak.
 */
export function StreakLost({ days, best, tone, onDone }: StreakLostProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useModal(dialog);
  useSkipKeys(onDone);
  const words = WORDS[tone];
  return (
    <dialog ref={dialog} className="spotlight streak-lost" aria-labelledby="lost-title" aria-describedby="lost-mon lost-back">
      <div className="lost-stage" aria-hidden="true">
        <div className="lost-mon">
          <p id="lost-mon" className="mon-bubble lost-bubble">
            {words.mon}
          </p>
          <Mascot pose="worried" size={140} />
        </div>
        <span className="lost-flame">
          <Flame />
          <span className="lost-smoke" />
          <span className="lost-smoke" />
        </span>
      </div>
      <p className="lost-count" aria-hidden="true">
        <span className="odometer">
          <span className="odo-reel">
            <span>{days}</span>
            <span>0</span>
          </span>
        </span>
        <span className="streak-unit">day streak</span>
      </p>
      <h2 id="lost-title" className="lost-title">
        Your {days}-day streak ended
      </h2>
      <p id="lost-back" className="streak-line">
        {words.back}
      </p>
      <p className="lost-best">Best: {best} days</p>
      <button type="button" className="primary" onClick={onDone}>
        Continue
      </button>
    </dialog>
  );
}
