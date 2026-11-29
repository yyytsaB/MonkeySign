import { ArrowDown, BookOpen, Check, Flame, Lock, Play, Star, Trophy, Zap } from 'lucide-react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { LessonSummary } from '../../../ports/inbound/lessonQuizPort';
import type { ProgressPort } from '../../../ports/inbound/progressPort';
import type { ProgressSummary } from '../../../domain/progress/review';
import { DAILY_BARYA_CAP } from '../../../domain/progress/store';
import { ProgressBackup } from './ProgressBackup';
import { ClearProgress, NicknameLineView, type NicknameLine } from './ProgressControls';
import { Mascot } from './Mascot';
import type { MascotTone } from '../../../domain/lesson/mascotLines';

/** Mon's greeting at the top of the home page, in the learner's tone (decorative mascot; the words are plain text). */
export function WelcomeBanner({ nickname, tone, line }: { nickname: string | null; tone: MascotTone; line: string }) {
  const greeting = !nickname ? 'Welcome to HandsOn!' : tone === 'CLASSROOM' ? `Welcome back, ${nickname}.` : `Kumusta, ${nickname}!`;
  return (
    <div className="welcome-banner">
      <Mascot pose="wave" size={64} />
      <div>
        <p className="banner-title">{greeting}</p>
        <p>{line}</p>
      </div>
    </div>
  );
}

interface LearningPathProps {
  modules: readonly LessonModule[];
  lessonsOf: (slug: string) => readonly LessonSummary[];
  isCleared: (slug: string) => boolean;
  onOpenModule: (slug: string) => void;
  openButtonRef: (slug: string, el: HTMLButtonElement | null) => void;
  onStartLesson: (slug: string, lessonNumber: number) => void;
  onOpenDictionary: () => void;
  dictionaryButtonRef: React.RefObject<HTMLButtonElement | null>;
}

const nodeId = (slug: string, n: number) => `path-${slug}-${n}`;

/**
 * The home learning path: one unit per module (banner with its lessons-done count and Open button), then its
 * lessons as round nodes on a winding trail. The first open lesson not yet done carries the START cue.
 */
export function LearningPath({ modules, lessonsOf, isCleared, onOpenModule, openButtonRef, onStartLesson, onOpenDictionary, dictionaryButtonRef }: LearningPathProps) {
  const units = modules.map((m) => ({ module: m, lessons: lessonsOf(m.slug) }));
  const current = units
    .flatMap(({ module, lessons }) => lessons.filter((l) => l.available && !l.completed).map((l) => ({ slug: module.slug, number: l.number })))
    .at(0);
  let nodeCount = 0;
  return (
    <section aria-labelledby="modules-heading" className="dashboard-modules">
      <div className="section-head">
        <h2 id="modules-heading">
          <BookOpen aria-hidden="true" size={22} /> Learning Path
        </h2>
        {current && (
          <button
            type="button"
            className="quiet"
            onClick={() => {
              const node = document.getElementById(nodeId(current.slug, current.number));
              node?.scrollIntoView({ block: 'center' });
              node?.focus();
            }}
          >
            <ArrowDown aria-hidden="true" size={18} /> Jump to current lesson
          </button>
        )}
      </div>
      <p className="dictionary-line">
        <button type="button" ref={dictionaryButtonRef} onClick={onOpenDictionary}>
          Sign Dictionary
        </button>{' '}
        Look up any sign by its Filipino or English word.
      </p>
      <ol className="unit-list">
        {units.map(({ module: m, lessons }, unitIndex) => {
          const path = lessons.filter((l) => !l.bonus);
          const done = path.filter((l) => l.completed).length;
          const cleared = isCleared(m.slug);
          return (
            <li key={m.slug} className="unit">
              <div className="unit-banner">
                <div>
                  <p className="unit-kicker">
                    Unit {unitIndex + 1} · {done} of {path.length} {path.length === 1 ? 'lesson' : 'lessons'} done
                    {cleared && <span> · Cleared</span>}
                  </p>
                  <h3>{m.titleEnglish}</h3>
                  <p lang="fil">{m.titleFilipino}</p>
                </div>
                <button type="button" ref={(el) => openButtonRef(m.slug, el)} onClick={() => onOpenModule(m.slug)}>
                  <BookOpen aria-hidden="true" size={18} /> Open {m.titleEnglish}
                </button>
              </div>
              <p className="unit-divider" aria-hidden="true">
                <span>{m.titleEnglish}</span>
              </p>
              <ol className="path" aria-label={`${m.titleEnglish} lessons`}>
                {lessons.map((l) => {
                  nodeCount += 1;
                  const isCurrent = current?.slug === m.slug && current.number === l.number;
                  const state = l.completed ? 'done' : isCurrent ? 'current' : l.available ? 'open' : 'locked';
                  const tipId = `${nodeId(m.slug, l.number)}-tip`;
                  const Icon = l.completed ? Check : !l.available ? Lock : l.bonus ? Star : Play;
                  return (
                    <li key={l.number} className={`path-node is-${state}`}>
                      {isCurrent && (
                        <span className="start-cue" aria-hidden="true">
                          START
                        </span>
                      )}
                      <button
                        type="button"
                        id={nodeId(m.slug, l.number)}
                        className="node"
                        aria-describedby={tipId}
                        disabled={!l.available}
                        onClick={() => onStartLesson(m.slug, l.number)}
                      >
                        <Icon aria-hidden="true" size={26} fill={isCurrent ? 'currentColor' : 'none'} />
                        <span className="visually-hidden">{l.bonus ? `Bonus round of ${m.titleEnglish}` : `Lesson ${l.number} of ${m.titleEnglish}`}</span>
                      </button>
                      <span id={tipId} role="tooltip" className="node-tip">
                        <strong>{l.bonus ? 'Bonus round' : `Lesson ${l.number}`}</strong>{' '}
                        {l.bonus ? `Spell ${l.signCount} slang words.` : `Learn and practice ${l.signCount} signs in ${m.titleEnglish}.`}{' '}
                        <em>{l.completed ? 'Done' : l.available ? 'Ready to start' : `Locked — finish Lesson ${l.number - 1} first`}</em>
                      </span>
                      {nodeCount % 5 === 0 && (
                        <span className="path-mascot" aria-hidden="true">
                          <Mascot pose={nodeCount % 10 === 0 ? 'cheer' : 'thumbs-up'} size={72} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** This device's progress: streak, mastery and due counts, the bored mascot after days away, and where it is kept. */
interface ProgressRailProps {
  summary: ProgressSummary;
  saved: boolean;
  awayLine: string;
  reviewAvailable: boolean;
  onStartReview: () => void;
  reviewButtonRef: React.RefObject<HTMLButtonElement | null>;
  onOpenStore: () => void;
  storeButtonRef: React.RefObject<HTMLButtonElement | null>;
  onClear: () => void;
  /** Download my progress / Restore progress. */
  backup: ProgressPort;
  onRestored: () => void;
  /** The site now opens on this device without internet. */
  offlineReady: boolean;
  /** The optional nickname line (absent where there is no alphabet to spell it with). */
  nickname?: NicknameLine;
}

export function ProgressRail({ summary, saved, awayLine, reviewAvailable, onStartReview, reviewButtonRef, onOpenStore, storeButtonRef, onClear, backup, onRestored, offlineReady, nickname }: ProgressRailProps) {
  const goal = Math.min(1, summary.baryaToday / DAILY_BARYA_CAP);
  const ring = 2 * Math.PI * 34;
  const activeDays = WEEKDAYS.filter((_, i) => summary.week[i]);
  return (
    <section aria-labelledby="progress-heading" className="panel dashboard-progress">
      <h2 id="progress-heading">Your progress</h2>
      {summary.bored && (
        <p className="mascot-note">
          <Mascot pose="worried" size={40} /> Mascot: {awayLine}
        </p>
      )}
      {/* At a glance (the same numbers are written out below for screen readers). */}
      <div className="rail-glance" aria-hidden="true">
        <span className="goal-ring">
          <svg viewBox="0 0 80 80" width="88" height="88">
            <circle cx="40" cy="40" r="34" className="goal-track" />
            {goal > 0 && <circle cx="40" cy="40" r="34" className="goal-fill" strokeDasharray={`${goal * ring} ${ring}`} transform="rotate(-90 40 40)" />}
            <text x="40" y="36" textAnchor="middle" className="goal-number">
              {summary.streak}
            </text>
            <text x="40" y="49" textAnchor="middle" className="goal-label">
              {summary.streak === 1 ? 'day' : 'days'}
            </text>
          </svg>
          <Flame className="goal-flame" size={14} />
        </span>
        <div>
          <p className="glance-big">{summary.barya} Barya</p>
          <p className="glance-small">
            Earned today: {summary.baryaToday} of {DAILY_BARYA_CAP}
          </p>
          <p className="glance-big">
            {summary.mastered}/{summary.total}
          </p>
          <p className="glance-small">Signs mastered</p>
        </div>
      </div>
      <div className="stat-grid">
        <p className="stat">
          Streak: {days(summary.streak)} · Best: {summary.bestStreak}
        </p>
        <p className="stat">
          Signs mastered: {summary.mastered} of {summary.total} · Due for review today: {summary.due}{' '}
          <button type="button" className="primary" ref={reviewButtonRef} disabled={!reviewAvailable} onClick={onStartReview}>
            Start Daily Review
          </button>
          {!reviewAvailable && <span className="stat-note"> Nothing to review yet — finish a lesson first</span>}
        </p>
        <p className="stat">
          Barya: {summary.barya} (play coins, no real money){summary.brownoutPasses > 0 ? ` · Brownout Passes: ${summary.brownoutPasses}` : ''} · Earned today: {summary.baryaToday} of {DAILY_BARYA_CAP}{' '}
          <button type="button" className="sunlight" ref={storeButtonRef} onClick={onOpenStore}>
            Open Sari-Sari Store
          </button>
        </p>
      </div>
      <div className="week" role="img" aria-label={`Weekly activity: ${activeDays.length ? `streak days this week: ${activeDays.join(', ')}` : 'no streak days yet this week'}`}>
        <p className="week-title" aria-hidden="true">
          Weekly activity
        </p>
        <ol className="week-days" aria-hidden="true">
          {WEEKDAYS.map((d, i) => (
            <li key={d} className={summary.week[i] ? 'is-active' : undefined}>
              <span className="week-dot" />
              {d}
            </li>
          ))}
        </ol>
      </div>
      <p className="fine-print">
        {saved
          ? 'Progress is saved in this browser on this device only. Nothing about you is collected. Download it to move it to another device.'
          : "This browser can't save progress: it lasts until you close this page."}
      </p>
      {nickname && <NicknameLineView line={nickname} />}
      {offlineReady && <p>This site now works offline on this device.</p>}
      <ProgressBackup progress={backup} onRestored={onRestored} />
      <ClearProgress onClear={onClear} />
    </section>
  );
}

interface GamesPanelProps {
  speedrunAvailable: boolean;
  onOpenSpeedrun: () => void;
  speedrunButtonRef: React.RefObject<HTMLButtonElement | null>;
  finaleOpen: boolean;
  finaleDone: boolean;
  /** Best no-cue-card time, or null. */
  finaleBest: string | null;
  onOpenFinale: () => void;
  finaleButtonRef: React.RefObject<HTMLButtonElement | null>;
  /** On the Games page the heading takes focus when the page opens. */
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}

/** The games: the Fingerspell Speedrun and (once unlocked) the Alphabet Finale. */
export function GamesPanel({ speedrunAvailable, onOpenSpeedrun, speedrunButtonRef, finaleOpen, finaleDone, finaleBest, onOpenFinale, finaleButtonRef, headingRef }: GamesPanelProps) {
  return (
    <section aria-labelledby="games-heading" className="dashboard-games">
      <h2 id="games-heading" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
        Games
      </h2>
      <div className="game-grid">
        {speedrunAvailable && (
          <div className="game-card">
            <Zap aria-hidden="true" size={28} />
            <p>Fingerspell as many letters as you can in 60 seconds, with picture tiles or the camera.</p>
            <button type="button" className="primary" ref={speedrunButtonRef} onClick={onOpenSpeedrun}>
              Open Fingerspell Speedrun
            </button>
          </div>
        )}
        {finaleOpen && (
          <div className="game-card">
            <Trophy aria-hidden="true" size={28} />
            <p>
              Alphabet Finale — sign all 26 letters in a row with the camera.
              {finaleDone ? ' Alphabet complete.' : ''}
              {finaleBest ? ` Best time with no cue cards: ${finaleBest}.` : ''}
            </p>
            <button type="button" className="primary" ref={finaleButtonRef} onClick={onOpenFinale}>
              Open Alphabet Finale
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
