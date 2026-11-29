import { useId, type ReactNode, type RefObject } from 'react';
import { ArrowRight, Award, Check, ClipboardCheck, Info, Lock, Play, Star, Swords, Trophy } from 'lucide-react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { LessonSummary } from '../../../ports/inbound/lessonQuizPort';
import type { FinaleAvailability } from '../../../ports/inbound/alphabetFinalePort';
import { Mascot } from './Mascot';
import { SignCard } from './SignReference';

type StopState = 'done' | 'open' | 'locked';

interface PathStopProps {
  state: StopState;
  icon: ReactNode;
  /** The stop's name under its node ("Lesson 2", "Boss Fight"). */
  title: string;
  /** Its state in words, always visible (never hover-only). */
  note: ReactNode;
  /** More detail: the open card for the current stop, a hover/focus bubble for the others. */
  detail: string;
  /** What the action does ("Start Lesson 2"): the node's name, or the open card's button for the current stop. */
  label: string;
  onStart: () => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  /** The learner's next stop: the START cue, a bigger node and its card open. */
  current?: boolean;
  /** The open card's heading ("Lesson 2 · 4 signs"). */
  cardTitle?: string;
  /** A badge under the note (placeholder art for now). */
  badge?: ReactNode;
  /** Mon beside the trail with a short cheer (decoration). */
  companion?: ReactNode;
  big?: boolean;
}

/**
 * One stop on a module's path: a round node, its name and state under it, and its details beside it. The node is
 * the stop's button; for the current stop the open card's button is (the node then only repeats it for the mouse).
 */
function PathStop({ state, icon, title, note, detail, label, onStart, buttonRef, current = false, cardTitle, badge, companion, big = false }: PathStopProps) {
  const tipId = useId();
  return (
    <li className={`path-stop is-${state}${current ? ' is-current' : ''}${big ? ' is-big' : ''}`}>
      {current && (
        <span className="start-cue" aria-hidden="true">
          Up next
        </span>
      )}
      {current ? (
        <button type="button" className="stop-node" tabIndex={-1} aria-hidden="true" onClick={onStart}>
          {icon}
        </button>
      ) : (
        <button type="button" className="stop-node" ref={buttonRef} aria-label={label} aria-describedby={tipId} disabled={state === 'locked'} onClick={onStart}>
          {icon}
        </button>
      )}
      <h4 className="stop-title">{title}</h4>
      <p className="stop-note">{note}</p>
      {badge}
      {current ? (
        <div className="stop-card">
          <p className="stop-card-title">{cardTitle ?? title}</p>
          <p>{detail}</p>
          <button type="button" className="primary" ref={buttonRef} onClick={onStart}>
            {label} <ArrowRight aria-hidden="true" size={18} />
          </button>
        </div>
      ) : (
        <p className="stop-tip" id={tipId} role="tooltip">
          {detail}
        </p>
      )}
      {companion}
    </li>
  );
}

/** A badge for a milestone: placeholder art (a plain medal) until the badge illustrations are delivered. */
function BadgePlaceholder({ earned, label }: { earned: boolean; label: string }) {
  return (
    <p className={`stop-badge${earned ? ' is-earned' : ''}`}>
      <span className="badge-art" aria-hidden="true">
        <Award size={16} />
      </span>
      {label}
    </p>
  );
}

/** Mon beside the trail with a short cheer (decoration: nothing here is information). */
function Companion({ pose, line, side }: { pose: 'cheer' | 'fierce'; line: string; side: 'left' | 'right' }) {
  return (
    <span className={`stop-mon is-${side}`} aria-hidden="true">
      <span className="mon-bubble">{line}</span>
      <Mascot pose={pose} size={84} />
    </span>
  );
}

const CHEERS: Record<MascotTone, { start: string; boss: string }> = {
  PINOY: { start: "Kaya mo 'yan!", boss: 'Handa ka na ba?' },
  CLASSROOM: { start: 'You can do it!', boss: 'Ready for the boss?' },
};

export interface ModuleDetailProps {
  module: LessonModule;
  /** The learner's nickname (display form), for the greeting under the title. */
  nickname: string | null;
  tone: MascotTone;
  lessons: readonly LessonSummary[];
  onStartLesson: (lessonNumber: number) => void;
  lessonButtonRef: (lessonNumber: number, el: HTMLButtonElement | null) => void;
  quizAvailable: boolean;
  onStartQuiz: () => void;
  quizButtonRef: RefObject<HTMLButtonElement | null>;
  bossAvailable: boolean;
  /** The Boss Fight was won on this device. */
  cleared: boolean;
  onStartBoss: () => void;
  bossButtonRef: RefObject<HTMLButtonElement | null>;
  /** Alphabet modules only: the Alphabet Finale step after the Boss Fight. */
  finale?: { availability: FinaleAvailability; done: boolean; onStart: () => void; buttonRef: RefObject<HTMLButtonElement | null> };
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Every module, for the switcher tabs. */
  modules: readonly LessonModule[];
  onSwitch: (slug: string) => void;
  onBack: () => void;
  onPractice: (signId: string) => void;
  practiceButtonRef: (signId: string, el: HTMLButtonElement | null) => void;
  /** A sign reached full mastery on this device. */
  isMastered: (signId: string) => boolean;
}

const setRef = (ref: RefObject<HTMLButtonElement | null>) => (el: HTMLButtonElement | null) => void (ref.current = el);

/** A module: its header, the module tabs, one winding path of stops on the page, then every sign's reference card. */
export function ModuleDetail(props: ModuleDetailProps) {
  const { module, nickname, tone, lessons, onStartLesson, lessonButtonRef, quizAvailable, onStartQuiz, quizButtonRef, bossAvailable, cleared, onStartBoss, bossButtonRef, finale } = props;
  const { headingRef, modules, onSwitch, onBack, onPractice, practiceButtonRef, isMastered } = props;
  const current = lessons.find((l) => l.available && !l.completed)?.number;
  const alphabet = module.signs.some((s) => s.category === 'ALPHABET');
  /** "Letters F, G, H, I" for the alphabet, the signs' meanings elsewhere. */
  const taught = (l: LessonSummary) => {
    const signs = l.signIds.map((id) => module.signs.find((s) => s.id === id)).filter((s) => s !== undefined);
    return alphabet ? `Letters ${signs.map((s) => s.fslGloss).join(', ')}` : signs.map((s) => s.englishMeaning).join(', ');
  };
  const cheers = CHEERS[tone];
  return (
    <section aria-labelledby="module-heading" className="module-page">
      <div className="module-intro">
        <Mascot pose="sign" size={72} />
        <div>
          <h2 id="module-heading" ref={headingRef} tabIndex={-1}>
            {module.titleEnglish}
          </h2>
          <p lang="fil" className="module-fil">
            {module.titleFilipino}
          </p>
          <p>
            {lessons.some((l) => l.completed)
              ? `Let's pick up where you left off${nickname ? `, ${nickname}` : ''}.`
              : `Start with Lesson 1 when you are ready${nickname ? `, ${nickname}` : ''}.`}
          </p>
        </div>
        <button type="button" onClick={onBack}>
          Back to modules
        </button>
      </div>
      <nav aria-label="Switch module" className="module-tabs">
        <ul>
          {modules.map((m) => (
            <li key={m.slug}>
              <button type="button" aria-current={m.slug === module.slug ? 'page' : undefined} onClick={() => m.slug !== module.slug && onSwitch(m.slug)}>
                {m.titleEnglish}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {module.notes.length > 0 && (
        <div className="module-notes">
          <Info aria-hidden="true" size={18} />
          <div>
            {module.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </div>
      )}
      {/* The path sits on the page itself (no box around it), as in the design. */}
      <div className="module-path">
        <h3 className="visually-hidden">Lessons</h3>
        <ol className="lesson-path">
          {lessons.map((l, i) => {
            const state: StopState = l.completed ? 'done' : l.available ? 'open' : 'locked';
            const label = l.bonus ? 'Start Bonus round' : `Start Lesson ${l.number}`;
            const count = l.bonus ? `${l.signCount} slang words to spell` : `${l.signCount} signs`;
            return (
              <PathStop
                key={l.number}
                state={state}
                current={l.number === current}
                icon={l.completed ? <Check size={28} strokeWidth={3} /> : !l.available ? <Lock size={24} /> : l.bonus ? <Star size={28} /> : <Play size={28} fill="currentColor" />}
                title={l.bonus ? 'Bonus' : `Lesson ${l.number}`}
                note={
                  l.completed ? (
                    <>
                      {count} · <span>Done</span>
                    </>
                  ) : l.available ? (
                    count
                  ) : (
                    `Locked — finish Lesson ${l.number - 1} first`
                  )
                }
                cardTitle={l.bonus ? `Bonus · ${count}` : `Lesson ${l.number} · ${count}`}
                detail={
                  l.number === current
                    ? `${l.bonus ? 'Fingerspell modern Filipino slang' : taught(l)} · Ready to start`
                    : `${count} · ${l.bonus ? 'Fingerspell modern Filipino slang' : taught(l)} · ${l.completed ? 'Done' : 'Locked'}`
                }
                label={label}
                onStart={() => onStartLesson(l.number)}
                buttonRef={(el) => lessonButtonRef(l.number, el)}
                companion={i === 1 ? <Companion pose="cheer" line={cheers.start} side="left" /> : undefined}
              />
            );
          })}
        </ol>
        <p className="path-divider" aria-hidden="true">
          <span>Module milestones</span>
        </p>
        <ol className="lesson-path milestone-path" aria-label="Module milestones">
          <PathStop
            state={quizAvailable ? 'open' : 'locked'}
            icon={quizAvailable ? <ClipboardCheck size={26} /> : <Lock size={24} />}
            title="Module quiz"
            note={quizAvailable ? `Review ${module.titleEnglish}` : 'Locked — finish a lesson first'}
            detail="Up to 8 questions from the lessons you finished."
            label="Start Module quiz"
            onStart={onStartQuiz}
            buttonRef={setRef(quizButtonRef)}
          />
          <PathStop
            state={cleared ? 'done' : bossAvailable ? 'open' : 'locked'}
            big
            icon={cleared ? <Check size={30} strokeWidth={3} /> : bossAvailable ? <Swords size={30} /> : <Lock size={26} />}
            title="Boss Fight"
            note={cleared ? 'Cleared — boss defeated' : bossAvailable ? 'Timed challenge' : 'Locked — finish every lesson of this module first'}
            badge={<BadgePlaceholder earned={cleared} label={cleared ? 'Module badge earned' : 'Win the module badge'} />}
            detail="Sign every sign of this module against the clock, with lives."
            label="Start Boss Fight"
            onStart={onStartBoss}
            buttonRef={setRef(bossButtonRef)}
            companion={<Companion pose="fierce" line={cheers.boss} side="right" />}
          />
          {finale && (
            <PathStop
              state={finale.done ? 'done' : finale.availability === 'OPEN' ? 'open' : 'locked'}
              icon={finale.done ? <Check size={28} strokeWidth={3} /> : finale.availability === 'OPEN' ? <Trophy size={26} /> : <Lock size={24} />}
              title="Alphabet Finale"
              note={
                finale.done
                  ? 'Completed — alphabet complete'
                  : finale.availability === 'LOCKED'
                    ? 'Locked — beat both alphabet Boss Fights to unlock'
                    : 'Sign all 26 letters in a row with the camera.'
              }
              badge={<BadgePlaceholder earned={finale.done} label={finale.done ? 'Alphabet badge earned' : 'Earn the Alphabet badge'} />}
              detail="All 26 letters, A to Z, signed to the camera in one run."
              label="Start Alphabet Finale"
              onStart={finale.onStart}
              buttonRef={setRef(finale.buttonRef)}
            />
          )}
        </ol>
      </div>
      <div className="module-signs">
        <div className="section-head">
          <h3>All signs</h3>
          <p className="fine-print">
            {module.signs.filter((s) => isMastered(s.id)).length} of {module.signs.length} mastered · Full notes on each reference are in the Sign Dictionary.
          </p>
        </div>
        <div className="sign-grid is-tiles">
          {module.signs.map((sign) => (
            <SignCard
              key={sign.id}
              sign={sign}
              variant="tile"
              mastered={isMastered(sign.id)}
              onPractice={() => onPractice(sign.id)}
              practiceButtonRef={(el) => practiceButtonRef(sign.id, el)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
