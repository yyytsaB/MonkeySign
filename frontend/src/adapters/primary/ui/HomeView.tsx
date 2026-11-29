import { ArrowDown, Award, BookOpen, Check, ChevronRight, Clock, Lock, Play, Search, Star, Trophy, Zap } from 'lucide-react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { LessonSummary } from '../../../ports/inbound/lessonQuizPort';
import type { ProgressSummary } from '../../../domain/progress/review';
import { DAILY_BARYA_CAP } from '../../../domain/progress/store';
import { WeeklyActivity } from './AppNav';
import { Mascot } from './Mascot';
import type { MascotTone } from '../../../domain/lesson/mascotLines';

/** Mod's greeting at the top of the home page, in the learner's tone (decorative mascot; the words are plain text). */
export function WelcomeBanner({ nickname, tone, line }: { nickname: string | null; tone: MascotTone; line: string }) {
  const greeting = !nickname ? 'Welcome to MonkeySign!' : tone === 'CLASSROOM' ? `Welcome back, ${nickname}.` : `Kumusta, ${nickname}!`;
  return (
    <div className="welcome-banner">
      <Mascot pose="wave" size={76} />
      <div>
        <p className="banner-title">{greeting}</p>
        <p>{line}</p>
      </div>
    </div>
  );
}

/** The Alphabet Finale between the alphabet units and the rest (user decision, Nov 29): every letter, A to Z. */
function FinaleStop({ finale }: { finale: NonNullable<LearningPathProps['finale']> }) {
  const state = finale.done ? 'done' : finale.open ? 'open' : 'locked';
  return (
    <div className={`finale-stop is-${state}`}>
      <p className="unit-divider" aria-hidden="true">
        <span>Alphabet milestone</span>
      </p>
      <div className="finale-row">
        <button type="button" className="node finale-node" ref={finale.buttonRef} aria-label="Start Alphabet Finale" disabled={!finale.open} onClick={finale.onStart}>
          {finale.done ? <Check aria-hidden="true" size={30} strokeWidth={3} /> : finale.open ? <Trophy aria-hidden="true" size={30} /> : <Lock aria-hidden="true" size={26} />}
        </button>
        <div>
          <h3>Alphabet Finale</h3>
          <p>
            {finale.done
              ? 'Completed — alphabet complete'
              : finale.open
                ? 'Sign all 26 letters in a row with the camera.'
                : 'Locked — beat both alphabet Boss Fights to unlock'}
          </p>
          <p className={`stop-badge${finale.done ? ' is-earned' : ''}`}>
            <span className="badge-art" aria-hidden="true">
              <Award size={16} />
            </span>
            {finale.done ? 'Alphabet badge earned' : 'Earn the Alphabet badge'}
          </p>
        </div>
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
  /** Mod's cheers along the path follow the learner's tone. */
  tone: MascotTone;
  /** The Alphabet Finale, a trophy stop after the last alphabet unit (absent in builds without it). */
  finale?: { open: boolean; done: boolean; onStart: () => void; buttonRef: React.RefObject<HTMLButtonElement | null> };
}

/** Mod's short cheers beside the path (decoration: nothing here is information). */
const CHEERS: Record<MascotTone, readonly string[]> = {
  PINOY: ['Galing!', 'Tara na!', "Kaya mo 'yan!"],
  CLASSROOM: ['Well done!', "Let's go!", 'You can do it!'],
};

const nodeId = (slug: string, n: number) => `path-${slug}-${n}`;

/**
 * The home learning path: one unit per module (banner with its lessons-done count and Open button), then its
 * lessons as round nodes on a winding trail. The first open lesson not yet done carries the START cue.
 */
export function LearningPath({ modules, lessonsOf, isCleared, onOpenModule, openButtonRef, onStartLesson, onOpenDictionary, dictionaryButtonRef, tone, finale }: LearningPathProps) {
  const lastAlphabet = modules.reduce((last, m, i) => (m.signs.some((s) => s.category === 'ALPHABET') ? i : last), -1);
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
      {/* The button is the name only (its visible label); the whole row is its click area. */}
      <div className="dictionary-row">
        <Search aria-hidden="true" size={18} />
        <button type="button" ref={dictionaryButtonRef} aria-describedby="dictionary-desc" onClick={onOpenDictionary}>
          Sign Dictionary
        </button>
        <span id="dictionary-desc">Look up any sign by its Filipino or English word.</span>
        <ChevronRight aria-hidden="true" size={18} />
      </div>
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
                {unitIndex === 0 && (
                  <span className="banner-hanger" aria-hidden="true">
                    <Mascot pose="hanging" size={84} />
                  </span>
                )}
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
                      {!isCurrent && (
                        <span className={`node-caption${l.completed ? ' is-done' : ''}`} aria-hidden="true">
                          {l.bonus ? 'Bonus' : `Lesson ${l.number}`}
                          {l.completed ? ' · Done' : ''}
                        </span>
                      )}
                      <span id={tipId} role="tooltip" className="node-tip">
                        <strong>{l.bonus ? 'Bonus round' : `Lesson ${l.number}`}</strong>{' '}
                        {l.bonus ? `Spell ${l.signCount} slang words.` : `Learn and practice ${l.signCount} signs in ${m.titleEnglish}.`}{' '}
                        <em>{l.completed ? 'Done' : l.available ? 'Ready to start' : `Locked — finish Lesson ${l.number - 1} first`}</em>
                      </span>
                      {/* Mod cheers beside the 2nd node, then every 5th, alternating sides of the trail. */}
                      {nodeCount % 5 === 2 && (
                        <span className={`path-mascot${nodeCount % 10 === 7 ? ' is-right' : ''}`} aria-hidden="true">
                          <span className="mon-bubble">{CHEERS[tone][Math.floor(nodeCount / 5) % CHEERS[tone].length]}</span>
                          <Mascot pose={nodeCount % 10 === 7 ? 'cheer' : 'thumbs-up'} size={76} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {finale && unitIndex === lastAlphabet && <FinaleStop finale={finale} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** A placeholder drawing of a sari-sari store (the real illustration is not delivered yet). */
function StoreArt() {
  return (
    <div className="store-art" aria-hidden="true">
      <span className="placeholder-tag">Placeholder</span>
      <svg viewBox="0 0 160 84" width="160" height="84">
        <path d="M20 26 h120 l-8 -16 h-104 z" className="store-awning" />
        <path d="M28 26 h16 v8 h-16 z M60 26 h16 v8 h-16 z M92 26 h16 v8 h-16 z M124 26 h8 v8 h-8 z" className="store-awning-stripe" />
        <rect x="28" y="34" width="104" height="44" rx="6" className="store-wall" />
        <rect x="38" y="44" width="48" height="16" rx="8" className="store-window" />
        <circle cx="50" cy="52" r="4" className="store-dot" />
        <circle cx="62" cy="52" r="4" className="store-dot store-dot-leaf" />
        <circle cx="74" cy="52" r="4" className="store-dot" />
        <rect x="100" y="44" width="22" height="34" rx="3" className="store-door" />
      </svg>
    </div>
  );
}

/** The home page's right column: the Daily Review (with the streak) and the Sari-Sari Store, as two cards. */
interface ProgressRailProps {
  summary: ProgressSummary;
  saved: boolean;
  awayLine: string;
  reviewAvailable: boolean;
  onStartReview: () => void;
  reviewButtonRef: React.RefObject<HTMLButtonElement | null>;
  onOpenStore: () => void;
  storeButtonRef: React.RefObject<HTMLButtonElement | null>;
}

export function ProgressRail({ summary, saved, awayLine, reviewAvailable, onStartReview, reviewButtonRef, onOpenStore, storeButtonRef }: ProgressRailProps) {
  return (
    <section aria-labelledby="progress-heading" className="dashboard-progress">
      <h2 id="progress-heading" className="visually-hidden">
        Your progress
      </h2>
      {!saved && <p className="callout callout-warn">This browser can&apos;t save progress: it lasts until you close this page.</p>}
      <div className="home-card daily-card">
        <div className="card-head">
          <Mascot pose={summary.bored ? 'worried' : 'think'} size={64} />
          <div>
            <h3>Daily Review</h3>
            <p>Keep learned signs fresh with a quick check.</p>
          </div>
        </div>
        {summary.bored && (
          <p className="mon-bubble">
            <span className="visually-hidden">Mascot: </span>
            {awayLine}
          </p>
        )}
        <p className="due-pill">
          <Clock aria-hidden="true" size={14} /> Due for review today: {summary.due}
        </p>
        {/* The header's chips show these at a glance; written out here for screen readers. */}
        <p className="visually-hidden">
          Streak: {days(summary.streak)} · Best: {summary.bestStreak} · Signs mastered: {summary.mastered} of {summary.total}
        </p>
        {/* Phones have no sidebar: the week shows here instead. */}
        <WeeklyActivity week={summary.week} className="phone-only" />
        <button type="button" className="primary" ref={reviewButtonRef} disabled={!reviewAvailable} onClick={onStartReview}>
          Start Daily Review
        </button>
        {!reviewAvailable && <p className="card-note">Nothing to review yet — finish a lesson first</p>}
      </div>
      <div className="home-card store-card">
        <StoreArt />
        <h3>Sari-Sari Store</h3>
        <p className="card-meta">
          Barya: {summary.barya} (play coins, no real money){summary.brownoutPasses > 0 ? ` · Brownout Passes: ${summary.brownoutPasses}` : ''} · Earned today: {summary.baryaToday} of {DAILY_BARYA_CAP}
        </p>
        <button type="button" className="sunlight" ref={storeButtonRef} onClick={() => onOpenStore()}>
          Open Sari-Sari Store
        </button>
      </div>
      <p className="fine-print">
        {saved
          ? 'Progress is saved in this browser on this device only. Nothing about you is collected. To move it to another device, download it in Settings.'
          : 'Nothing about you is collected.'}
      </p>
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
