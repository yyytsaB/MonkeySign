import { useId, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { ArrowRight, Award, Check, ClipboardCheck, Info, Lock, Play, Star, Swords } from 'lucide-react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { LessonSummary } from '../../../ports/inbound/lessonQuizPort';
import { BossMascot, Mascot } from './Mascot';
import { BossUnlockCutscene } from './BossUnlockCutscene';
import { SignCard } from './SignReference';

type StopState = 'done' | 'open' | 'locked';
/** The Boss Fight node during its unlock show: still padlocked, then hit (the padlock shatters, the node ignites). */
type StopFx = 'sealed' | 'igniting';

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
  fx?: StopFx;
  /** The open Boss Fight burns (still flames; they flare and flicker while it ignites). */
  fire?: boolean;
}

/** One flame tongue pointing up from its base: `h` tall, `w` half-wide. */
const tongue = (h: number, w: number) => `M${-w} 0C${-w} ${-h * 0.5} ${-w * 0.2} ${-h * 0.72} 0 ${-h}C${w * 0.2} ${-h * 0.72} ${w} ${-h * 0.5} ${w} 0Z`;
/** Tongues around the node's rim, from low on the left over the top to low on the right; taller at the top, side ones leaning out. */
const TONGUES = [160, -168, -146, -124, -102, -80, -58, -36, -14, 20].map((deg, i) => {
  const rad = (deg * Math.PI) / 180;
  const top = Math.max(0, -Math.sin(rad));
  return { i, x: 45 * Math.cos(rad), y: 45 * Math.sin(rad), lean: 30 * Math.cos(rad), h: 14 + 22 * top + (i % 2) * 6 };
});

/** The Boss Fight's fire (the animation pass, Dec 1): flame tongues licking up from the node's rim, a glowing rim, embers. */
function BossFire() {
  return (
    <>
      <span className="fire-glow" aria-hidden="true" />
      <svg className="boss-fire" viewBox="-80 -100 160 160" aria-hidden="true">
        <circle className="fire-rim" r="45.5" />
        {TONGUES.map((t) => (
          <g key={t.i} transform={`translate(${t.x.toFixed(1)} ${t.y.toFixed(1)}) rotate(${t.lean.toFixed(1)})`}>
            <path className="flame" style={{ '--i': t.i } as CSSProperties} d={tongue(t.h, 8.5)} />
            <path className="flame-core" style={{ '--i': t.i } as CSSProperties} d={tongue(t.h * 0.55, 4.2)} />
          </g>
        ))}
        {[-22, -8, 6, 18, 30].map((x, i) => (
          <circle key={x} className="ember" style={{ '--i': i } as CSSProperties} cx={x} cy={-52 - (i % 2) * 8} r={i % 2 ? 2 : 2.6} />
        ))}
      </svg>
    </>
  );
}

/** The padlock over the node until the emblem hits; then four shards of it fly off, behind a shockwave ring. */
function Seal({ fx }: { fx: StopFx }) {
  if (fx === 'sealed')
    return (
      <span className="stop-seal" aria-hidden="true">
        <Lock size={26} />
      </span>
    );
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`seal-shard is-${i}`} aria-hidden="true">
          <Lock size={26} />
        </span>
      ))}
      <span className="stop-shock" aria-hidden="true" />
    </>
  );
}

/**
 * One stop on a module's path: a round node, its name and state under it, and its details beside it. The node is
 * the stop's button; for the current stop the open card's button is (the node then only repeats it for the mouse).
 */
function PathStop({ state, icon, title, note, detail, label, onStart, buttonRef, current = false, cardTitle, badge, companion, big = false, fx, fire = false }: PathStopProps) {
  const tipId = useId();
  const node = (
    <>
      {fire && <BossFire />}
      {icon}
      {fx && <Seal fx={fx} />}
    </>
  );
  return (
    <li className={`path-stop is-${state}${current ? ' is-current' : ''}${big ? ' is-big' : ''}${fx ? ` fx-${fx}` : ''}`}>
      {current && (
        <span className="start-cue" aria-hidden="true">
          Up next
        </span>
      )}
      {current ? (
        <button type="button" className="stop-node" tabIndex={-1} aria-hidden="true" onClick={onStart}>
          {node}
        </button>
      ) : (
        <button type="button" className="stop-node" ref={buttonRef} aria-label={label} aria-describedby={tipId} disabled={state === 'locked'} onClick={onStart}>
          {node}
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

/** Mascot beside the trail with a short cheer or boss taunt (decoration: nothing here is information). */
function Companion({ pose, line, side, boss = false, celebrate = false }: { pose: 'cheer' | 'fierce'; line: string; side: 'left' | 'right'; boss?: boolean; celebrate?: boolean }) {
  return (
    <span className={`stop-mon is-${side}${boss ? ' is-boss' : ''}${celebrate ? ' is-celebrate' : ''}`} aria-hidden="true">
      <span className="mon-bubble">{line}</span>
      {boss ? <BossMascot pose={pose} size={84} /> : <Mascot pose={pose} size={84} />}
    </span>
  );
}

const CHEERS: Record<MascotTone, { start: string; boss: string }> = {
  PINOY: { start: "Kaya mo 'yan!", boss: 'Handa ka na ba?' },
  CLASSROOM: { start: 'You can do it!', boss: 'Ready for the boss?' },
};

export interface ModuleDetailProps {
  module: LessonModule;
  /** A lesson just finished: Mon beside the trail does a double hop. */
  celebrate?: boolean;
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
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Every module, for the switcher tabs. */
  modules: readonly LessonModule[];
  onSwitch: (slug: string) => void;
  onBack: () => void;
  onPractice: (signId: string) => void;
  practiceButtonRef: (signId: string, el: HTMLButtonElement | null) => void;
  /** A sign reached full mastery on this device. */
  isMastered: (signId: string) => boolean;
  /** The lesson just finished opened the Boss Fight: play its unlock show once (the animation pass, Dec 1). */
  bossUnlock?: { onDone: () => void };
}

const setRef = (ref: RefObject<HTMLButtonElement | null>) => (el: HTMLButtonElement | null) => void (ref.current = el);

/** A module: its header, the module tabs, one winding path of stops on the page, then every sign's reference card. */
export function ModuleDetail(props: ModuleDetailProps) {
  const { module, nickname, tone, lessons, celebrate = false, onStartLesson, lessonButtonRef, quizAvailable, onStartQuiz, quizButtonRef, bossAvailable, cleared, onStartBoss, bossButtonRef } = props;
  const { headingRef, modules, onSwitch, onBack, onPractice, practiceButtonRef, isMastered, bossUnlock } = props;
  // The Boss Fight node during its unlock show; a skipped show leaves it simply open.
  const [bossFx, setBossFx] = useState<StopFx | undefined>(() => (bossUnlock ? 'sealed' : undefined));
  const endUnlock = () => {
    setBossFx((fx) => (fx === 'sealed' ? undefined : fx));
    bossUnlock?.onDone();
  };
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
      <div className={`module-path${bossFx === 'igniting' ? ' is-impact' : ''}`}>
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
                companion={i === 1 ? <Companion pose="cheer" line={cheers.start} side="left" celebrate={celebrate} /> : undefined}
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
            companion={<Companion pose="fierce" line={cheers.boss} side="right" boss />}
            fx={bossFx}
            fire={bossAvailable && !cleared && bossFx !== 'sealed'}
          />
        </ol>
      </div>
      {bossUnlock && <BossUnlockCutscene tone={tone} target={bossButtonRef} onImpact={() => setBossFx('igniting')} onDone={endUnlock} />}
      <div className="module-signs">
        <div className="section-head">
          <h3>All signs</h3>
          <p className="fine-print">
            {module.signs.filter((s) => isMastered(s.id)).length} of {module.signs.length} mastered
          </p>
        </div>
        <p className="tiles-note">
          {module.signs.some((s) => s.creditSource.verificationStatus === 'PROTOTYPE_SEED')
            ? 'Prototype references, pending FSL educator review. '
            : ''}
          Each sign's full notes and source are in the Sign Dictionary.
        </p>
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
