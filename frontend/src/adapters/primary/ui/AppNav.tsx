import { BookOpen, CalendarCheck, Check, ChevronRight, Gamepad2, House, Settings, Store, type LucideIcon } from 'lucide-react';
import { Mascot } from './Mascot';

export type NavDestination = 'HOME' | 'LESSONS' | 'DAILY' | 'GAMES' | 'STORE' | 'SETTINGS' | 'PROFILE';

const ITEMS: { id: NavDestination; label: string; icon: LucideIcon }[] = [
  { id: 'HOME', label: 'Home', icon: House },
  { id: 'LESSONS', label: 'Lessons', icon: BookOpen },
  { id: 'DAILY', label: 'Daily', icon: CalendarCheck },
  { id: 'GAMES', label: 'Games', icon: Gamepad2 },
  { id: 'STORE', label: 'Store', icon: Store },
  { id: 'SETTINGS', label: 'Settings', icon: Settings },
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * This week's streak days as dots on a line (Monday to Sunday); one text alternative for screen readers. `stamp` (a
 * day, 0 = Monday) is checked in with a pop: today, in the streak ignition (the animation pass, Dec 1).
 */
export function WeeklyActivity({ week, className = '', stamp }: { week: readonly boolean[]; className?: string; stamp?: number }) {
  const active = WEEKDAYS.filter((_, i) => week[i]);
  return (
    <div
      className={`weekly ${className}`}
      role="img"
      aria-label={`Weekly activity: ${active.length ? `streak days this week: ${active.join(', ')}` : 'no streak days yet this week'}`}
    >
      <p className="weekly-head" aria-hidden="true">
        <span>Weekly activity</span>
        <span>{active.length} / 7</span>
      </p>
      <ol className="weekly-days" aria-hidden="true">
        {WEEKDAYS.map((d, i) => (
          <li key={d} className={[week[i] ? 'is-active' : '', i === stamp ? 'is-stamp' : ''].join(' ').trim() || undefined}>
            <span className="weekly-dot">{week[i] && <Check size={10} strokeWidth={3.5} />}</span>
            {d}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * The main navigation: a sidebar on wide screens (weekly activity and the learner at its foot), a bottom tab bar on
 * phones (same buttons, one landmark).
 */
export function AppNav({
  current,
  onNavigate,
  learner,
  week,
  xp,
  earnedBadges,
}: {
  current: NavDestination | null;
  onNavigate: (to: NavDestination) => void;
  learner: string | null;
  week: readonly boolean[];
  xp: number;
  earnedBadges: number;
}) {
  return (
    <nav aria-label="Main" className="app-nav">
      <div className="nav-inner">
        <p className="nav-brand" aria-hidden="true">
          MonkeySign
        </p>
        <ul>
          {ITEMS.map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <button type="button" aria-current={current === id ? 'page' : undefined} onClick={() => onNavigate(id)}>
                <Icon aria-hidden="true" size={20} />
                <span>{label}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="nav-foot">
          <WeeklyActivity week={week} />
          <button
            type="button"
            className="nav-learner"
            aria-current={current === 'PROFILE' ? 'page' : undefined}
            onClick={() => onNavigate('PROFILE')}
          >
            <Mascot pose="avatar" size={38} />
            <span className="nav-learner-meta">
              <strong>{learner ?? 'Learner'}</strong>
              <span>
                {xp} XP · {earnedBadges} {earnedBadges === 1 ? 'badge' : 'badges'}
              </span>
            </span>
            {/* The name is the visible words (label in name), then where it goes. */}
            <span className="visually-hidden">. View badges and achievements</span>
            <ChevronRight aria-hidden="true" size={16} className="nav-learner-arrow" />
          </button>
        </div>
      </div>
    </nav>
  );
}
