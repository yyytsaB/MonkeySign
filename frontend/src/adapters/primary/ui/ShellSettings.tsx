import { createContext, useContext } from 'react';
import { Contrast, GraduationCap } from 'lucide-react';

export interface ShellSettingsValue {
  classroom: boolean;
  highContrast: boolean;
  onToggleClassroom: () => void;
  onToggleContrast: () => void;
}

/** Classroom Mode and High contrast, for screens that hide the app header (lessons and activities: the design). */
export const ShellSettings = createContext<ShellSettingsValue | null>(null);

/**
 * The two settings as compact buttons (icon, the full name for screen readers and as a tooltip): High contrast stays one
 * click away on every screen (an accessibility rule), Classroom Mode changes Mon's lines mid-lesson.
 */
export function ShellToggles() {
  const shell = useContext(ShellSettings);
  if (!shell) return null;
  return (
    <span className="shell-toggles">
      <button type="button" className="icon-button" aria-pressed={shell.classroom} aria-label="Classroom Mode" title="Classroom Mode" onClick={shell.onToggleClassroom}>
        <GraduationCap aria-hidden="true" size={20} />
      </button>
      <button type="button" className="icon-button" aria-pressed={shell.highContrast} aria-label="High contrast" title="High contrast" onClick={shell.onToggleContrast}>
        <Contrast aria-hidden="true" size={20} />
      </button>
    </span>
  );
}
