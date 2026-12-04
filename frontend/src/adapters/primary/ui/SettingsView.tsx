import { Contrast, Download, GraduationCap, Hand, RotateCcw, UserRound, type LucideIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import type { HandednessMode } from '../../../domain/content/catalog.types';
import type { ProgressPort } from '../../../ports/inbound/progressPort';
import type { HandChoice } from './CameraChoice';
import { ProgressBackup } from './ProgressBackup';
import { ClearProgress, NicknameLineView, type NicknameLine } from './ProgressControls';

interface SettingsViewProps {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  classroom: boolean;
  onToggleClassroom: () => void;
  highContrast: boolean;
  onToggleContrast: () => void;
  /** Remembered signing hand for all camera screens. */
  hands: HandChoice;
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

/** One setting: its icon, name and what it does on the left; its control on the right. */
function SettingRow({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children: ReactNode; action: ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-info">
        <span className="setting-icon" aria-hidden="true">
          <Icon size={18} />
        </span>
        <div className="setting-copy">
          <h3>{title}</h3>
          {children}
        </div>
      </div>
      <div className="setting-action">{action}</div>
    </div>
  );
}

/** An on/off setting: its name says the state ("Classroom Mode: Off"), the switch shows it. */
function Switch({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="switch" aria-pressed={on} onClick={onToggle}>
      {label}: {on ? 'On' : 'Off'}
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </button>
  );
}

/**
 * Every setting in one place (the Neon pass 4 design): preferences in one card, the progress file in another, and
 * Clear Device Progress on its own, apart. All of it stays in this browser; nothing about the learner is collected.
 */
export function SettingsView({ headingRef, classroom, onToggleClassroom, highContrast, onToggleContrast, hands, nickname, onOpenWelcome, welcomeButtonRef, backup, onRestored, onClear, offlineReady }: SettingsViewProps) {
  const [hand, setHand] = useState<HandednessMode>(() => hands.preferredHand());
  const handGroupName = useId();
  const chooseHand = (next: HandednessMode) => {
    setHand(next);
    hands.preferHand(next);
  };
  return (
    <section aria-labelledby="settings-heading" className="settings-page">
      <div className="page-head">
        <div>
          <h2 id="settings-heading" ref={headingRef} tabIndex={-1}>
            Settings
          </h2>
          <p className="page-lead">All preferences and progress are stored locally in this browser. Nothing about you is collected.</p>
        </div>
      </div>

      <div className="settings-card">
        <SettingRow icon={UserRound} title="Nickname" action={nickname ? <NicknameLineView line={nickname} /> : <p>Not available in this version.</p>}>
          <p>Mon greets you by the nickname you fingerspell. It stays on this device.</p>
        </SettingRow>
        <SettingRow icon={GraduationCap} title="Classroom Mode" action={<Switch label="Classroom Mode" on={classroom} onToggle={onToggleClassroom} />}>
          <p>Switches Mon's feedback between the friendly Pinoy tone and a formal classroom tone.</p>
        </SettingRow>
        <SettingRow icon={Contrast} title="High contrast theme" action={<Switch label="High contrast" on={highContrast} onToggle={onToggleContrast} />}>
          <p>Switches to dark, high-contrast colours for easier reading.</p>
        </SettingRow>
        <SettingRow
          icon={Hand}
          title="Signing hand"
          action={
            <div role="radiogroup" aria-label="Signing hand" className="hand-options settings-hand">
              {(['RIGHT', 'LEFT'] as const).map((h) => (
                <label key={h} className="hand-option">
                  <input type="radio" name={handGroupName} checked={hand === h} onChange={() => chooseHand(h)} />
                  {h === 'RIGHT' ? 'Right hand' : 'Left hand'}
                </label>
              ))}
            </div>
          }
        >
          <p>Choose which hand the camera tracks by default. Saved on this device.</p>
        </SettingRow>
        <SettingRow
          icon={RotateCcw}
          title="Welcome screens"
          action={
            <button type="button" ref={welcomeButtonRef} onClick={onOpenWelcome}>
              Open welcome screens
            </button>
          }
        >
          <p>See the welcome again and change your learning goal and experience.</p>
        </SettingRow>
      </div>

      <section aria-labelledby="device-progress-heading" className="settings-card progress-card">
        <div className="setting-info">
          <span className="setting-icon" aria-hidden="true">
            <Download size={18} />
          </span>
          <div className="setting-copy">
            <h3 id="device-progress-heading">Device progress</h3>
            <p>Move your progress with a file, or reset completed lessons, streaks, Barya and store items on this device.</p>
            {offlineReady && <p>This site now works offline on this device.</p>}
          </div>
        </div>
        <div className="backup-actions">
          <ProgressBackup progress={backup} onRestored={onRestored} />
        </div>
      </section>

      <ClearProgress onClear={onClear} />
    </section>
  );
}
