import { Contrast, GraduationCap, RotateCcw, Trash, UserRound } from 'lucide-react';
import type { ProgressPort } from '../../../ports/inbound/progressPort';
import { ProgressBackup } from './ProgressBackup';
import { ClearProgress, NicknameLineView, type NicknameLine } from './ProgressControls';

interface SettingsViewProps {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  classroom: boolean;
  onToggleClassroom: () => void;
  highContrast: boolean;
  onToggleContrast: () => void;
  /** Absent where there is no alphabet to spell a nickname with. */
  nickname?: NicknameLine;
  onOpenWelcome: () => void;
  welcomeButtonRef: React.RefObject<HTMLButtonElement | null>;
  backup: ProgressPort;
  onRestored: () => void;
  onClear: () => void;
  /** The site now opens on this device without internet. */
  offlineReady: boolean;
}

/** Every setting in one place. All of it stays in this browser; nothing about the learner is collected. */
export function SettingsView({ headingRef, classroom, onToggleClassroom, highContrast, onToggleContrast, nickname, onOpenWelcome, welcomeButtonRef, backup, onRestored, onClear, offlineReady }: SettingsViewProps) {
  return (
    <section aria-labelledby="settings-heading" className="panel settings">
      <h2 id="settings-heading" ref={headingRef} tabIndex={-1}>
        Settings
      </h2>
      <p>All preferences and progress are stored locally in this browser. Nothing about you is collected.</p>
      <div className="setting-row">
        <div>
          <h3>
            <UserRound aria-hidden="true" size={18} /> Nickname
          </h3>
          <p>Mod greets you by the nickname you fingerspell. It stays on this device.</p>
        </div>
        <div>{nickname ? <NicknameLineView line={nickname} /> : <p>Not available in this version.</p>}</div>
      </div>
      <div className="setting-row">
        <div>
          <h3>
            <GraduationCap aria-hidden="true" size={18} /> Classroom Mode
          </h3>
          <p>Switches Mod's feedback between the friendly Pinoy tone and a formal classroom tone.</p>
        </div>
        <button type="button" aria-pressed={classroom} onClick={onToggleClassroom}>
          Classroom Mode: {classroom ? 'On' : 'Off'}
        </button>
      </div>
      <div className="setting-row">
        <div>
          <h3>
            <Contrast aria-hidden="true" size={18} /> High contrast theme
          </h3>
          <p>Switches to dark, high-contrast colours for easier reading.</p>
        </div>
        <button type="button" aria-pressed={highContrast} onClick={onToggleContrast}>
          High contrast: {highContrast ? 'On' : 'Off'}
        </button>
      </div>
      <div className="setting-row">
        <div>
          <h3>
            <RotateCcw aria-hidden="true" size={18} /> Welcome screens
          </h3>
          <p>See the welcome again and change your learning goal and experience.</p>
        </div>
        <button type="button" ref={welcomeButtonRef} onClick={onOpenWelcome}>
          Open welcome screens
        </button>
      </div>
      <div className="setting-row setting-row-stack">
        <div>
          <h3>
            <Trash aria-hidden="true" size={18} /> Device progress
          </h3>
          <p>Move your progress with a file, or reset completed lessons, streaks, Barya and store items on this device.</p>
          {offlineReady && <p>This site now works offline on this device.</p>}
        </div>
        <div>
          <ProgressBackup progress={backup} onRestored={onRestored} />
          <ClearProgress onClear={onClear} />
        </div>
      </div>
    </section>
  );
}
