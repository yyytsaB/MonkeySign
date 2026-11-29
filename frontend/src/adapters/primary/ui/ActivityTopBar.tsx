import type { ReactNode, RefObject } from 'react';
import { X } from 'lucide-react';
import { ShellToggles } from './ShellSettings';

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
  /** The screen's heading is in the page (a hero): the bar's title is then a plain label, not a heading. */
  label?: boolean;
  /** Lessons and quizzes (the design): the bar shows only the progress; the title stays for screen readers. */
  quietTitle?: boolean;
}

/**
 * Every activity's one-line top bar (the design, Nov 29): leave, where you are and how far, the count, then the
 * activity's own controls. Lessons, quizzes, the Daily Review, the games, Practice and the nickname screen share it.
 */
export function ActivityTopBar({ headingId, headingRef, title, leaveLabel, onLeave, leaveRef, progress, count, children, large = false, label = false, quietTitle = false }: ActivityTopBarProps) {
  return (
    <div className={`lesson-topbar${large ? ' is-large' : ''}`}>
      <button type="button" className="icon-button" ref={leaveRef} aria-label={leaveLabel} title={leaveLabel} onClick={onLeave}>
        <X aria-hidden="true" size={22} />
      </button>
      <div className="lesson-topbar-main">
        {label ? (
          <p className="topbar-label">{title}</p>
        ) : (
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className={quietTitle ? 'visually-hidden' : undefined}>
            {title}
          </h2>
        )}
        {progress}
      </div>
      {count && <p className="step-count">{count}</p>}
      {children}
      <ShellToggles />
    </div>
  );
}
