import { BookOpen, CalendarCheck, Gamepad2, House, Settings, Store, type LucideIcon } from 'lucide-react';
import { Mascot } from './Mascot';

export type NavDestination = 'HOME' | 'LESSONS' | 'DAILY' | 'GAMES' | 'STORE' | 'SETTINGS';

const ITEMS: { id: NavDestination; label: string; icon: LucideIcon }[] = [
  { id: 'HOME', label: 'Home', icon: House },
  { id: 'LESSONS', label: 'Lessons', icon: BookOpen },
  { id: 'DAILY', label: 'Daily', icon: CalendarCheck },
  { id: 'GAMES', label: 'Games', icon: Gamepad2 },
  { id: 'STORE', label: 'Store', icon: Store },
  { id: 'SETTINGS', label: 'Settings', icon: Settings },
];

/** The main navigation: a sidebar on wide screens, a bottom tab bar on phones (same buttons, one landmark). */
export function AppNav({ current, onNavigate, learner }: { current: NavDestination | null; onNavigate: (to: NavDestination) => void; learner: string | null }) {
  return (
    <nav aria-label="Main" className="app-nav">
      <p className="nav-brand" aria-hidden="true">
        HandsOn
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
      <p className="nav-learner">
        <Mascot pose="avatar" size={36} />
        <span>
          <strong>{learner ?? 'Learner'}</strong>
          <span>On this device</span>
        </span>
      </p>
    </nav>
  );
}
