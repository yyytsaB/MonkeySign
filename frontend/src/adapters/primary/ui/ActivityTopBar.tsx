import type { ReactNode, RefObject } from 'react';
import { X } from 'lucide-react';

export interface ActivityTopBarProps {
  headingId: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  title: ReactNode;
  /** The leave button's name ("Back to lessons"): it shows as ✕, its name is what screen readers announce. */
  leaveLabel: string;
  onLeave: () => void;
  leaveRef?: RefObject<HTMLButtonElement | null>;
  /** A progress bar under the title (lesson steps, quiz questions, boss HP, time left). */
  progress?: ReactNode;
  /** The count beside it ("Step 2 of 18", "Question 1 of 8"). */
  count?: ReactNode;
  /** Anything on the right: the camera pill, a chip. */
  children?: ReactNode;
  /** The title is the screen's headline (no big prompt under it): shown large, not as a small label. */
  large?: boolean;
}

/**
 * Every activity's one-line top bar (the design, Nov 29): leave, where you are and how far, the count, then the
 * activity's own controls. Lessons, quizzes, the Daily Review, the games, Practice and the nickname screen share it.
 */
export function ActivityTopBar({ headingId, headingRef, title, leaveLabel, onLeave, leaveRef, progress, count, children, large = false }: ActivityTopBarProps) {
  return (
    <div className={`lesson-topbar${large ? ' is-large' : ''}`}>
      <button type="button" className="icon-button" ref={leaveRef} aria-label={leaveLabel} title={leaveLabel} onClick={onLeave}>
        <X aria-hidden="true" size={22} />
      </button>
      <div className="lesson-topbar-main">
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          {title}
        </h2>
        {progress}
      </div>
      {count && <p className="step-count">{count}</p>}
      {children}
    </div>
  );
}
