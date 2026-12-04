import { ArrowDown, ArrowRight, BookOpen, Check, ChevronDown, ChevronRight, Clock, Coins, Crown, Lock, Play, Search, Star, Trophy, Zap } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { LessonSummary } from '../../../ports/inbound/lessonQuizPort';
import type { ProgressSummary } from '../../../domain/progress/review';
import { DAILY_BARYA_CAP } from '../../../domain/progress/store';
import { WeeklyActivity } from './AppNav';
import { Mascot } from './Mascot';
import { FinaleUnlockCutscene } from './FinaleUnlockCutscene';
import { StageRing, STAGE_NOTE } from './StageRing';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import { nextStageName, unfinished } from './lessonFlow';

/** The warning when the streak is at risk, in the learner's tone. */
const AT_RISK: Record<MascotTone, (days: number) => string> = {
  PINOY: (days) => `Ingat! Mawawala ang ${days}-day streak mo mamayang hatinggabi. Mag-practice ka muna.`,
  CLASSROOM: (days) => `Your ${days}-day streak ends at midnight. Practise once today to keep it.`,
};

/**
 * The home page's hero (Neon pass 6, option B, the team's pick, Dec 3): a canopy strip with Mon swinging in on his
 * vine, the greeting in the learner's tone, and one button for the next step (the same lesson as the path's START
 * cue). Decorative art; the words are plain text. `atRisk` (the streak's days, in the evening when it is not kept
 * today): Mon worries and says so instead.
 */
export function WelcomeBanner({
  nickname,
  tone,
  line,
  atRisk,
  next,
}: {
  nickname: string | null;
  tone: MascotTone;
  line: string;
  atRisk?: number;
  /** The next step: its button, and "Jump to current lesson" beside it (on phones that link stays on the path). */
  next?: { label: string; onStart: () => void; onJump: () => void };
}) {
  const greeting = !nickname ? 'Welcome to MonkeySign!' : tone === 'CLASSROOM' ? `Welcome back, ${nickname}.` : `Kumusta, ${nickname}!`;
  return (
    <div className={atRisk ? 'welcome-banner is-at-risk' : 'welcome-banner'}>
      <div className="hero-copy">
        <p className="banner-title">{greeting}</p>
        <p className="hero-line">{atRisk ? AT_RISK[tone](atRisk) : line}</p>
        {next && (
          <div className="hero-actions">
            <button type="button" className="sunlight hero-cta" onClick={next.onStart}>
              <Play aria-hidden="true" size={15} fill="currentColor" /> {next.label}
            </button>
            <button type="button" className="quiet hero-jump" onClick={next.onJump}>
              <ArrowDown aria-hidden="true" size={15} /> Jump to current lesson
            </button>
          </div>
        )}
      </div>
      {/* Two vines from the canopy and Mon gripping the nearer one (decoration). */}
      <span className="hero-art" aria-hidden="true">
        <img className="hero-vine is-back" src="/media/mascot/vine.png" alt="" width={320} height={480} draggable={false} />
        <img className="hero-vine is-swing" src="/media/mascot/vine.png" alt="" width={320} height={480} draggable={false} />
        <span className="hero-mon">
          <Mascot pose={atRisk ? 'worried' : 'hanging'} size={160} />
        </span>
      </span>
    </div>
  );
}

/** The first open lesson not yet done (the path's START cue), and whether the learner has finished any lesson yet. */
export function nextLesson(modules: readonly LessonModule[], lessonsOf: (slug: string) => readonly LessonSummary[]) {
  const units = modules.map((m) => ({ module: m, lessons: lessonsOf(m.slug) }));
  // The first lesson not yet mastered, at its next stage (guide, don't lock; user decision after the HCI demo, Dec 4).
  const next = units
    .flatMap(({ module, lessons }) => lessons.filter(unfinished).map((l) => ({ module, number: l.number, bonus: Boolean(l.bonus), stage: nextStageName(l) })))
    .at(0);
  if (!next) return undefined;
  const first = !units.some((u) => u.lessons.some((l) => l.completed));
  return { slug: next.module.slug, number: next.number, bonus: next.bonus, stage: next.stage, title: next.module.titleEnglish, first };
}

/** The Alphabet Finale between the alphabet units and the rest (user decision, Nov 29): every letter, A to Z. */
function FinaleStop({ finale }: { finale: NonNullable<LearningPathProps['finale']> }) {
  const state = finale.done ? 'done' : finale.open ? 'open' : 'locked';
  // Its unlock show (the animation pass, Dec 1): padlocked until the trophy lands, then a golden ripple and a sheen.
  const pending = Boolean(finale.unlock);
  const [fx, setFx] = useState<'sealed' | 'lit' | undefined>(() => (pending ? 'sealed' : undefined));
  useEffect(() => {
    if (pending) setFx((f) => f ?? 'sealed');
  }, [pending]);
  const endUnlock = () => {
    setFx((f) => (f === 'sealed' ? undefined : f));
    finale.unlock?.onDone();
  };
  return (
    <div className={`finale-stop is-${state}${fx ? ` fx-${fx}` : ''}`}>
      <p className="unit-divider" aria-hidden="true">
        <span>Alphabet milestone</span>
      </p>
      <div className="finale-row">
        <button type="button" className="node finale-node" ref={finale.buttonRef} aria-label="Start Alphabet Finale" disabled={!finale.open} onClick={finale.onStart}>
          {finale.done ? <Check aria-hidden="true" size={30} strokeWidth={3} /> : finale.open ? <Trophy aria-hidden="true" size={30} /> : <Lock aria-hidden="true" size={26} />}
          {fx === 'sealed' && (
            <span className="stop-seal" aria-hidden="true">
              <Lock size={26} />
            </span>
          )}
          {fx === 'lit' && (
            <>
              <span className="finale-ripple" aria-hidden="true" />
              <span className="finale-sheen" aria-hidden="true" />
            </>
          )}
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
          {/* The goal (user's pick, Dec 2: there is no Alphabet badge); once open or done, the line above says it. */}
          {!finale.open && !finale.done && <p>Then sign all 26 letters in a row.</p>}
        </div>
      </div>
      {finale.unlock?.play && <FinaleUnlockCutscene target={finale.buttonRef} onImpact={() => setFx('lit')} onDone={endUnlock} />}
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
  /** Mon's cheers along the path follow the learner's tone. */
  tone: MascotTone;
  /** A lesson just finished: Mon beside the trail does a double hop. */
  celebrate?: boolean;
  /** Filled with "Jump to current lesson" (open its unit, scroll to its node, focus it), for the hero's link. */
  jumpRef?: React.MutableRefObject<(() => void) | null>;
  /** The Alphabet Finale, a trophy stop after the last alphabet unit (absent in builds without it). */
  finale?: {
    open: boolean;
    done: boolean;
    onStart: () => void;
    buttonRef: React.RefObject<HTMLButtonElement | null>;
    /** Both alphabet Boss Fights were just won: play the unlock show once (`play` once nothing else is showing). */
    unlock?: { play: boolean; onDone: () => void };
  };
}

/** Mon's short cheers beside the path (decoration: nothing here is information). */
const CHEERS: Record<MascotTone, readonly string[]> = {
  PINOY: ['Galing!', 'Tara na!', "Kaya mo 'yan!"],
  CLASSROOM: ['Well done!', "Let's go!", 'You can do it!'],
};

const nodeId = (slug: string, n: number) => `path-${slug}-${n}`;

/** A done lesson's tooltip (spec 010): how far it went, and what its node starts next. */
const STAGE_TIP: Record<LessonSummary['stage'], string> = {
  0: 'Done',
  1: 'Learned · Start Practice',
  2: 'Practised · Start Master',
  3: 'Mastered · Play Master again',
};

type Point = readonly [number, number];
/** A smooth line through the points: each step leaves and arrives vertically (the trail's S-curve). */
const curve = (points: readonly Point[]) =>
  points
    .map(([x, y], i) => {
      if (i === 0) return `M ${x} ${y}`;
      const [px, py] = points[i - 1];
      const h = (y - py) / 2;
      return `C ${px} ${py + h}, ${x} ${y - h}, ${x} ${y}`;
    })
    .join(' ');

interface UnitTrailProps {
  id: string;
  label: string;
  hidden: boolean;
  /** The learner just opened the unit: the line traces in and the nodes fade in one by one. */
  entering: boolean;
  /** The line is green up to this node (the current lesson, or the last finished one); -1 for none. */
  doneUpTo: number;
  children: ReactNode;
}

/**
 * A unit's lessons on their trail (the design): a dotted line through the nodes, green up to where the learner is.
 * Measured from the nodes themselves, so it follows the S-curve at every width. The opening animation plays only when
 * the learner opens a unit, never on first paint (and not at all under reduced motion).
 */
function UnitTrail({ id, label, hidden, entering, doneUpTo, children }: UnitTrailProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [trail, setTrail] = useState({ all: '', done: '', length: 0, width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el || hidden) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const points = [...el.querySelectorAll('.path .node')].map((node): Point => {
        const r = node.getBoundingClientRect();
        return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2];
      });
      const all = curve(points);
      const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      probe.setAttribute('d', all);
      setTrail({
        all,
        done: doneUpTo > 0 ? curve(points.slice(0, doneUpTo + 1)) : '',
        length: points.length > 1 ? Math.ceil(probe.getTotalLength()) : 0,
        width: box.width,
        height: box.height,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hidden, doneUpTo]);
  return (
    <div className={`path-wrap${entering ? ' is-entering' : ''}`} id={id} hidden={hidden} ref={wrap}>
      <svg
        className="path-trail"
        aria-hidden="true"
        viewBox={`0 0 ${trail.width} ${trail.height}`}
        style={{ '--trail-length': trail.length } as CSSProperties}
      >
        <defs>
          <mask id={`${id}-mask`} maskUnits="userSpaceOnUse">
            <path className="trail-tracer" d={trail.all} strokeDasharray={trail.length} />
          </mask>
        </defs>
        <g mask={`url(#${id}-mask)`}>
          <path className="trail-line" d={trail.all} />
          {trail.done && <path className="trail-line is-done" d={trail.done} />}
        </g>
      </svg>
      <ol className="path" aria-label={label}>
        {children}
      </ol>
    </div>
  );
}

/**
 * The home learning path: one unit per module (banner with its lessons-done count and Open button), then its
 * lessons as round nodes on a winding trail. The first open lesson not yet done carries the START cue.
 */
export function LearningPath({ modules, lessonsOf, isCleared, onOpenModule, openButtonRef, onStartLesson, onOpenDictionary, dictionaryButtonRef, tone, finale, celebrate = false, jumpRef }: LearningPathProps) {
  const lastAlphabet = modules.reduce((last, m, i) => (m.signs.some((s) => s.category === 'ALPHABET') ? i : last), -1);
  const units = modules.map((m) => ({ module: m, lessons: lessonsOf(m.slug) }));
  const current = nextLesson(modules, lessonsOf);
  // Each unit is a dropdown (user decision, Nov 30): only the current unit starts open, and nothing is remembered.
  const [openUnits, setOpenUnits] = useState<ReadonlySet<string>>(() => new Set([current?.slug ?? modules.at(-1)?.slug ?? '']));
  const [entering, setEntering] = useState<ReadonlySet<string>>(() => new Set());
  const toggleUnit = (slug: string) => {
    const open = !openUnits.has(slug);
    const next = (set: ReadonlySet<string>) => (open ? new Set([...set, slug]) : new Set([...set].filter((u) => u !== slug)));
    setOpenUnits(next);
    setEntering(next);
  };
  const jump = () => {
    if (!current) return;
    if (!openUnits.has(current.slug)) flushSync(() => toggleUnit(current.slug));
    const node = document.getElementById(nodeId(current.slug, current.number));
    node?.scrollIntoView({ block: 'center' });
    node?.focus();
  };
  useEffect(() => {
    if (jumpRef) jumpRef.current = jump;
  });
  let nodeCount = 0;
  return (
    <section aria-labelledby="modules-heading" className="dashboard-modules">
      <div className="section-head">
        <h2 id="modules-heading">
          <BookOpen aria-hidden="true" size={22} /> Learning Path
        </h2>
        {/* From 600 px the link sits in the hero, beside its button (Neon pass 6, option B); phones keep it here. */}
        {current && (
          <button type="button" className={jumpRef ? 'quiet path-jump' : 'quiet'} onClick={jump}>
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
          const open = openUnits.has(m.slug);
          const trailId = `trail-${m.slug}`;
          const currentAt = lessons.findIndex((l) => current?.slug === m.slug && current.number === l.number);
          const doneUpTo = currentAt >= 0 ? currentAt : lessons.reduce((last, l, i) => (l.completed ? i : last), -1);
          return (
            <li key={m.slug} className={`unit${open ? ' is-open' : ''}`}>
              <div className="unit-banner">
                <div>
                  <p className="unit-kicker">
                    Unit {unitIndex + 1} · {done} of {path.length} {path.length === 1 ? 'lesson' : 'lessons'} done
                    {cleared && <span> · Cleared</span>}
                  </p>
                  {/* The unit's name opens and closes its lessons; the whole banner is its click area. */}
                  <h3>
                    <button type="button" className="unit-toggle" aria-expanded={open} aria-controls={trailId} onClick={() => toggleUnit(m.slug)}>
                      {m.titleEnglish}
                      <span className="unit-chevron" aria-hidden="true">
                        <ChevronDown size={18} strokeWidth={2.6} />
                      </span>
                    </button>
                  </h3>
                  <p lang="fil">{m.titleFilipino}</p>
                  <span className="unit-progress" aria-hidden="true">
                    <span style={{ width: `${path.length ? (done / path.length) * 100 : 0}%` }} />
                  </span>
                </div>
                <button type="button" ref={(el) => openButtonRef(m.slug, el)} onClick={() => onOpenModule(m.slug)}>
                  <BookOpen aria-hidden="true" size={18} /> Open {m.titleEnglish}
                </button>
              </div>
              <UnitTrail id={trailId} label={`${m.titleEnglish} lessons`} hidden={!open} entering={entering.has(m.slug)} doneUpTo={doneUpTo}>
                {lessons.map((l, i) => {
                  nodeCount += 1;
                  const isCurrent = current?.slug === m.slug && current.number === l.number;
                  const state = l.completed ? 'done' : isCurrent ? 'current' : l.available ? 'open' : 'locked';
                  const tipId = `${nodeId(m.slug, l.number)}-tip`;
                  // A done lesson goes on to its next stage (a bonus round has only the one): a ring shows how far.
                  const stage = l.bonus ? 0 : l.stage;
                  const staged = l.completed && !l.bonus;
                  const Icon = l.completed ? (stage >= 3 ? Crown : Check) : !l.available ? Lock : l.bonus ? Star : Play;
                  return (
                    <li key={l.number} className={`path-node is-${state}${stage >= 3 ? ' is-mastered' : ''}`} style={{ '--i': i } as CSSProperties}>
                      {isCurrent && (
                        <span className="start-cue" aria-hidden="true">
                          START
                        </span>
                      )}
                      <button
                        type="button"
                        id={nodeId(m.slug, l.number)}
                        className={`node${staged ? ' has-ring' : ''}`}
                        aria-describedby={tipId}
                        disabled={!l.available}
                        onClick={() => onStartLesson(m.slug, l.number)}
                      >
                        <Icon aria-hidden="true" size={26} fill={isCurrent ? 'currentColor' : 'none'} />
                        {staged && <StageRing stage={stage} />}
                        <span className="visually-hidden">{l.bonus ? `Bonus round of ${m.titleEnglish}` : `Lesson ${l.number} of ${m.titleEnglish}`}</span>
                      </button>
                      {/* Up next on a started lesson (guide, don't lock; Dec 4): START, and its caption says which stage. */}
                      {(!isCurrent || l.completed) && (
                        <span className={`node-caption${l.completed ? ' is-done' : ''}`} aria-hidden="true">
                          {l.bonus ? 'Bonus' : `Lesson ${l.number}`}
                          {l.completed ? ` · ${STAGE_NOTE[stage]}` : ''}
                        </span>
                      )}
                      <span id={tipId} role="tooltip" className="node-tip">
                        <strong>{l.bonus ? 'Bonus round' : `Lesson ${l.number}`}</strong>{' '}
                        {l.bonus ? `Spell ${l.signCount} slang words.` : `Learn and practice ${l.signCount} signs in ${m.titleEnglish}.`}{' '}
                        <em>{l.completed ? STAGE_TIP[stage] : l.available ? 'Ready to start' : `Locked — finish Lesson ${l.number - 1} first`}</em>
                      </span>
                      {/* Mon cheers beside the 3rd node, then every 5th, alternating sides of the trail (from the 3rd,
                          so the hero's Mon and the Daily Review's are the only two on the first screen). */}
                      {nodeCount % 5 === 3 && (
                        <span className={`path-mascot${nodeCount % 10 === 8 ? ' is-right' : ''}${celebrate ? ' is-celebrate' : ''}`} aria-hidden="true">
                          <span className="mon-bubble">{CHEERS[tone][Math.floor(nodeCount / 5) % CHEERS[tone].length]}</span>
                          <Mascot pose={nodeCount % 10 === 8 ? 'cheer' : 'thumbs-up'} size={76} motion="bob" />
                        </span>
                      )}
                    </li>
                  );
                })}
              </UnitTrail>
              {finale && unitIndex === lastAlphabet && <FinaleStop finale={finale} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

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
          <span className={summary.bored ? 'card-mon is-droop' : 'card-mon is-think'}>
            <Mascot pose={summary.bored ? 'worried' : 'think'} size={64} />
          </span>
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
      {/* The wallet (Neon pass 5: option A's balance, option C's rows and daily bar; chosen Dec 2): no picture. */}
      <div className="home-card store-card">
        <h3>Sari-Sari Store</h3>
        <div className="wallet">
          <p className="wallet-balance">
            <Coins aria-hidden="true" size={22} /> <span className="wallet-num">{summary.barya}</span> <strong>Barya</strong>
          </p>
          <p className="wallet-sub">Play coins, no real money.</p>
        </div>
        <dl className="wallet-rows">
          {/* The store wallet's item row (user review, Dec 4): its picture, its name, "×1 owned". */}
          {summary.brownoutPasses > 0 && (
            <div className="wallet-pass">
              <dt>
                <img className="wallet-pass-art item-art" src="/media/store/item-brownout-pass.webp" alt="" width={28} height={28} /> Brownout Pass
              </dt>{' '}
              <dd>
                <span aria-hidden="true">×</span>
                {summary.brownoutPasses} owned
              </dd>
            </div>
          )}
          <div>
            <dt>Earned today</dt> <dd>{`${summary.baryaToday} of ${DAILY_BARYA_CAP}`}</dd>
          </div>
        </dl>
        {/* The words above say it; the bar only shows it. */}
        <span className="wallet-track" aria-hidden="true">
          <span style={{ width: `${Math.min(100, (summary.baryaToday / DAILY_BARYA_CAP) * 100)}%` }} />
        </span>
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
  /** The learner's best Speedrun (letters, timed), or 0. */
  speedrunBest?: number;
  finaleOpen: boolean;
  /** The Games page shows the Finale before it opens too, with how to unlock it. */
  finaleLocked?: boolean;
  finaleDone: boolean;
  /** Best no-cue-card time, or null. */
  finaleBest: string | null;
  onOpenFinale: () => void;
  finaleButtonRef: React.RefObject<HTMLButtonElement | null>;
  /** On the Games page the heading takes focus when the page opens. */
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  /** On the Games page: Mon's line beside the title (and the page's one-line lead). */
  mascotLine?: string;
}

/** The games (the Neon pass 4 design): the Fingerspell Speedrun and the Alphabet Finale, as two cards. */
export function GamesPanel({ speedrunAvailable, onOpenSpeedrun, speedrunButtonRef, speedrunBest = 0, finaleOpen, finaleLocked = false, finaleDone, finaleBest, onOpenFinale, finaleButtonRef, headingRef, mascotLine }: GamesPanelProps) {
  return (
    <section aria-labelledby="games-heading" className="dashboard-games">
      <div className="games-head">
        <div>
          <h2 id="games-heading" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            Games
          </h2>
          {mascotLine && <p className="page-lead">Sharpen your FSL fingerspelling speed and alphabet recall.</p>}
        </div>
        {mascotLine && (
          <div className="games-mon">
            <p className="games-bubble">
              <span className="visually-hidden">Mascot: </span>
              {mascotLine}
            </p>
            <Mascot pose="cheer" size={84} />
          </div>
        )}
      </div>
      <div className="game-grid">
        {speedrunAvailable && (
          <article className="game-card" aria-labelledby="game-speedrun">
            <span className="game-emblem is-speed" aria-hidden="true">
              <Zap size={28} />
            </span>
            <div className="game-card-body">
              <h3 id="game-speedrun">Fingerspell Speedrun</h3>
              <p className="game-desc">Fingerspell as many letters as you can in 60 seconds, with picture tiles or the camera.</p>
              <p className="game-meta">
                <span className="mode-badge">
                  <Clock aria-hidden="true" size={14} /> 60 seconds
                </span>
                <span className="meta-pill">Tiles or camera</span>
                {speedrunBest > 0 && <span className="meta-pill is-best">Best: {speedrunBest} letters</span>}
              </p>
            </div>
            <div className="game-card-foot">
              <button type="button" className="primary" ref={speedrunButtonRef} onClick={onOpenSpeedrun}>
                Open Fingerspell Speedrun <ArrowRight aria-hidden="true" size={18} />
              </button>
            </div>
          </article>
        )}
        {(finaleOpen || finaleLocked) && (
          <article className={finaleOpen ? 'game-card' : 'game-card is-locked'} aria-labelledby="game-finale">
            <span className={finaleOpen ? 'game-emblem is-finale' : 'game-emblem is-locked'} aria-hidden="true">
              {finaleOpen ? <Trophy size={28} /> : <Lock size={26} />}
            </span>
            <div className="game-card-body">
              <h3 id="game-finale">Alphabet Finale</h3>
              <p className="game-desc">Sign all 26 letters in a row with the camera.</p>
              {finaleOpen ? (
                <p className="game-meta">
                  {finaleDone && (
                    <span className="mode-badge">
                      <Check aria-hidden="true" size={14} /> Alphabet complete
                    </span>
                  )}
                  <span className="meta-pill">Camera · A to Z</span>
                  {finaleBest && <span className="meta-pill is-best">Best (no cue cards): {finaleBest}</span>}
                </p>
              ) : (
                <p className="lock-note">
                  <Lock aria-hidden="true" size={16} />
                  <span>
                    <strong>How to unlock:</strong> Beat both alphabet Boss Fights to unlock it.
                  </span>
                </p>
              )}
            </div>
            <div className="game-card-foot">
              {finaleOpen ? (
                <button type="button" className="sunlight" ref={finaleButtonRef} onClick={onOpenFinale}>
                  Open Alphabet Finale <ArrowRight aria-hidden="true" size={18} />
                </button>
              ) : (
                <p className="game-locked">
                  <Lock aria-hidden="true" size={16} /> Locked
                </p>
              )}
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
