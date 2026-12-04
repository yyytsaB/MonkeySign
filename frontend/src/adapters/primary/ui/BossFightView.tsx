import { ArrowRight, Check, Clock, Coffee, HeartPlus, Heart, Info, Shield, X, Zap, type LucideIcon } from 'lucide-react';
import { BossMascot } from './Mascot';
import { BossArena } from './BossArena';
import { StatusText } from './StatusText';
import { ActivityTopBar } from './ActivityTopBar';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { StoreItemId } from '../../../domain/progress/progress';
import { STORE_ITEMS } from '../../../domain/progress/store';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { BossFightPort, BossRun } from '../../../ports/inbound/bossFightPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { ChoiceExercise, pictureOf } from './ChoiceExercise';
import { LessonCamera, type CameraTarget } from './LessonCamera';
import { CameraConsentDialog, useCameraChoice } from './CameraChoice';
import { CameraHelp } from './CameraHelp';
import { balancedColumns } from './LetterSlots';
import { isCameraScorable } from '../../../domain/lesson/lessonSteps';
import { bossDisplayFor } from './bossMascot';
import { bossMotionFor, isBossLowHp } from './characterMotion';
import { usePrefersReducedMotion } from './useReducedMotion';
import { VsIntro } from './VsIntro';
import { MilestoneSpotlight } from './MilestoneSpotlight';
import { BadgeArt } from './BadgeArt';
import { moduleBadgeArt } from '../../../domain/progress/achievements';

export interface BossFightViewProps {
  boss: BossFightPort;
  /** Camera checks for scenario answers the camera can score (the lessons' practice session). */
  practice: PracticeSessionPort;
  cameraVideo: RefObject<HTMLVideoElement | null>;
  module: LessonModule;
  tone: MascotTone;
  /** The module was not cleared yet when the fight opened: its first win gets the milestone spotlight. */
  firstClear?: boolean;
  onBack: () => void;
}

/** How often the prompt timer is redrawn; the fight's clock itself is read from the injected time source. */
const TICK_MS = 250;

const lastLine = (run: BossRun) => {
  if (!run.last) return '';
  if (run.last.timedOut) return "Time's up — you lose a life";
  if (run.last.correct) return `Hit! The boss loses ${run.damage} HP`;
  return `Missed${run.last.answer ? ` — the answer was ${run.last.answer.englishMeaning}` : ''}. You lose a life`;
};
const endLine = (run: BossRun) =>
  run.outcome === 'CLEARED'
    ? `Boss defeated — module cleared in ${run.hits + run.misses} prompts (prototype)`
    : `Out of lives — the boss had ${run.hp} HP left. Try again!`;

/** The end-of-module Boss Fight: answer prompts to bring the boss from 100 HP to 0 before losing three lives. */
const boosterName = (id: StoreItemId) => STORE_ITEMS.find((i) => i.id === id)?.name ?? id;
const BOOSTER_ICON: Partial<Record<StoreItemId, LucideIcon>> = { KAPE: Coffee, PANDESAL: HeartPlus, PAMATO: Zap };
/** Each booster's picture from the Sari-Sari Store (user review after the HCI demo, Dec 3: the cards had none). */
const BOOSTER_ART: Partial<Record<StoreItemId, string>> = { KAPE: 'item-kape', PANDESAL: 'item-pandesal', PAMATO: 'item-pamato' };
const boosterArt = (id: StoreItemId, size: number) => {
  const art = BOOSTER_ART[id];
  return art ? <img src={`/media/store/${art}.webp`} alt="" width={size} height={size} draggable={false} /> : null;
};
/** The card's short effect line (the checkbox's name keeps the store's full sentence). */
const BOOSTER_SHORT: Partial<Record<StoreItemId, string>> = { KAPE: '+5 s every prompt', PANDESAL: 'One extra life', PAMATO: 'Double damage' };

export default function BossFightView({ boss, practice, cameraVideo, module, tone, firstClear = false, onBack }: BossFightViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const endHeading = useRef<HTMLHeadingElement>(null);
  const [relaxed, setRelaxed] = useState(false);
  const [run, setRun] = useState<BossRun | null>(null);
  // The prompt (by number answered) the learner chose to sign to the camera instead of picking a card.
  const [signingAt, setSigningAt] = useState<number | null>(null);
  // The "sign it" prompt (by number answered) the learner turned into a card pick ("No camera?").
  const [cardPickAt, setCardPickAt] = useState<number | null>(null);
  const fighting = run?.outcome === 'FIGHTING';
  const answered = run ? run.hits + run.misses : 0;

  useEffect(() => heading.current?.focus(), []);
  // Each prompt starts at the top of the screen, so the arena (and the beat of the last answer) is in view: on a phone
  // the learner scrolled down to Start Boss Fight. Focus then shows the prompt, scrolling only if it is still hidden.
  useEffect(() => {
    if (!fighting) return;
    window.scrollTo({ top: 0 });
    prompt.current?.focus();
  }, [fighting, answered]);
  useEffect(() => {
    if (run && !fighting) endHeading.current?.focus();
  }, [run, fighting]);
  // The prompt timer: read the fight's clock a few times a second (none in Relaxed timing).
  const timed = fighting && run.relaxed === false;
  useEffect(() => {
    if (!timed) return;
    const timer = setInterval(() => setRun(boss.tickBoss()), TICK_MS);
    return () => clearInterval(timer);
  }, [timed, boss]);

  // Store boosters to use in the next fight (only owned ones are offered; each is used up when the fight starts).
  const [chosen, setChosen] = useState<readonly StoreItemId[]>([]);
  // Stable per-fight roll for choosing the turtle boss's win/lose banter line (12 = lcm(3, 4)).
  const [outcomeRoll, setOutcomeRoll] = useState(() => Math.floor(Math.random() * 12));
  const toggleBooster = (id: StoreItemId, on: boolean) => setChosen((c) => (on ? [...c, id] : c.filter((x) => x !== id)));
  // The VS clash (the animation pass, Dec 1): after Start Boss Fight only (Retry goes straight in), never with reduced
  // motion. The prompt timer waits for it.
  const reduce = usePrefersReducedMotion();
  const [intro, setIntro] = useState(false);
  const endIntro = useCallback(() => setIntro(false), []);
  // The module's first win: the milestone spotlight (the animation pass, Dec 1), once, before the result; focus then
  // goes to the result (once the dialog is gone: nothing behind a modal dialog takes focus).
  const [spotlit, setSpotlit] = useState(false);
  useEffect(() => {
    if (spotlit) endHeading.current?.focus();
  }, [spotlit]);
  const start = () => {
    setIntro(run === null && !reduce);
    setSigningAt(null);
    setCardPickAt(null);
    setOutcomeRoll(Math.floor(Math.random() * 12));
    setRun(boss.startBossFight(module.slug, { relaxed, boosters: chosen }) ?? null);
    setChosen([]);
  };
  // The camera choice comes before the fight: in a dialog from Start Boss Fight (user decision, Nov 29).
  const [cameraOff, setCameraOff] = useState(false);
  const [asking, setAsking] = useState(false);
  const choice = useCameraChoice(practice, module.signs.find(isCameraScorable), setCameraOff, () => prompt.current?.focus());
  const decided = choice.started || cameraOff;
  const begin = () => (decided ? start() : setAsking(true));
  const fightWithCamera = async () => {
    await choice.start();
    setAsking(false);
    start();
  };
  const fightWithout = () => {
    setCameraOff(true);
    setAsking(false);
    start();
  };
  const askedId = run?.sign?.id;
  // Signing the scenario's answer sign is the right answer. Stable while the prompt lasts.
  const matched = useCallback(() => {
    if (askedId) setRun(boss.answerBoss(askedId));
  }, [boss, askedId]);
  const signItByCamera = run?.prompt?.kind === 'SIGN_IT' && cardPickAt !== answered && !cameraOff;
  const signing = signItByCamera || (run?.prompt?.kind === 'SITUATION' && Boolean(run.cameraAnswer) && signingAt === answered);
  // The prompt timer waits while a camera answer cannot see a ready hand (set again for every prompt).
  const [cameraReady, setCameraReady] = useState(false);
  const readyChanged = useCallback((ready: boolean) => setCameraReady(ready), []);
  const waiting = signing && !cameraReady;
  useEffect(() => {
    if (fighting) setRun(boss.setBossTimerPaused(waiting || intro));
  }, [fighting, waiting, intro, answered, boss]);
  const cameraTarget: CameraTarget | null = signing && run?.sign ? { sign: run.sign, purpose: 'SIGN_IT', attempt: answered } : null;
  const bossDisplay = bossDisplayFor(run, tone, { signing, waiting, outcomeRoll });
  const bossMotion = bossMotionFor(bossDisplay, !run ? 'pre-fight' : 'battle');
  const lowHp = isBossLowHp(run);
  // The arena (the user's mockup, Dec 1): Mon and the turtle over the prompt, and at the end of a fight.
  const arena = run && <BossArena run={run} tone={tone} display={bossDisplay} answered={answered} signing={signing} />;
  // The heart a miss just emptied cracks (once per answer).
  const lostHeart = run?.last && !run.last.correct ? run.lives : -1;
  // The grumpy turtle boss and his line (the codev's design, Nov 30): in the hero before and after a fight, over the
  // prompt during it. Decoration: every fight state is also written as text.
  const bossStage = (
    <div
      className={`boss-turtle is-${bossDisplay.reaction}${lowHp ? ' is-low-hp' : ''}`}
      data-boss-reaction={bossDisplay.reaction}
      data-boss-motion={bossMotion}
    >
      <p className="mon-bubble boss-bubble">
        <span key={bossDisplay.line} className="bubble-pop">
          <span className="visually-hidden">Boss: </span>
          {bossDisplay.line}
        </span>
      </p>
      <span key={`${run?.outcome ?? 'intro'}-${answered}-${bossDisplay.pose}`} className="boss-sprite">
        <BossMascot pose={bossDisplay.pose} size={fighting ? 96 : 112} motion={bossMotion} />
      </span>
    </div>
  );

  return (
    <section aria-labelledby="boss-heading" className="lesson-screen boss-page">
      <ActivityTopBar
        label={!fighting}
        quietTitle={fighting}
        headingId="boss-heading"
        headingRef={heading}
        title={fighting ? `Boss Fight — ${module.titleEnglish}` : `Module milestone · ${module.titleEnglish}`}
        leaveLabel="Back to lessons"
        onLeave={onBack}
        progress={
          fighting && run.prompt ? (
            // The design (Nov 29): the boss's HP over its bar; the written line below says it for screen readers.
            <div className={`boss-hp-wrap${lowHp ? ' is-low-hp' : ''}`}>
              <p className="boss-hp-head" aria-hidden="true">
                <span>
                  <BossMascot pose="avatar" size={20} className="boss-avatar" />
                  <Shield size={14} /> Boss HP
                </span>
                <span>
                  {run.hp} / {run.maxHp} HP
                </span>
              </p>
              <progress className="boss-hp" aria-label="Boss HP" value={run.hp} max={run.maxHp} />
            </div>
          ) : undefined
        }
      >
        {fighting && run.prompt && (
          <>
            <span className="hud-chip" aria-hidden="true">
              {Array.from({ length: run.maxLives }, (_, i) => (
                <Heart
                  key={`${i}-${answered}`}
                  size={16}
                  className={i < run.lives ? 'heart is-full' : i === lostHeart ? 'heart is-lost' : 'heart'}
                />
              ))}{' '}
              {run.lives} / {run.maxLives} lives
            </span>
            {run.remainingMs !== null && (
              <span className={`hud-chip is-timer${run.timerPaused ? ' is-paused' : ''}`} aria-hidden="true">
                <Clock size={16} /> {run.timerPaused ? 'Paused' : `${Math.ceil(run.remainingMs / 1000)} s`}
              </span>
            )}
          </>
        )}
      </ActivityTopBar>
      {!fighting && (
        <>
          {/* The design (Nov 29): one centred column: the boss beside the title, three rule chips, the options, then Start. */}
          <div className="boss-setup">
          {/* After a fight the arena shows how it ended (Mon cheering or drooping); before one, the turtle waves. */}
          {arena}
          {run && (
            // How the fight ended, right under the arena, as a finished lesson's title (user review after the HCI demo,
            // Dec 4: it sat under the whole setup); the bar below still says it in words.
            <div className="lesson-done boss-done">
              <h3 ref={endHeading} tabIndex={-1} className="lesson-done-title">
                {run.outcome === 'CLEARED' ? 'Boss defeated' : 'Out of lives'}
              </h3>
            </div>
          )}
          <div className="boss-intro">
            {!run && bossStage}
            {/* After a fight the result above is the headline: the fight's name stays for screen readers. */}
            <div className={run ? 'visually-hidden' : undefined}>
              <h2 id="boss-heading" ref={heading} tabIndex={-1}>
                Boss Fight — {module.titleEnglish}
              </h2>
              <p>Defeat the boss by signing or picking the right answer before time runs out.</p>
            </div>
          </div>
          <ul className="boss-rules">
            <li>
              <span className="rule-icon is-danger" aria-hidden="true">
                <Shield size={18} />
              </span>
              <span>
                <strong>100 HP</strong> Each right answer deals 10 damage.
              </span>
            </li>
            <li>
              <span className="rule-icon is-danger" aria-hidden="true">
                <Heart size={18} />
              </span>
              <span>
                <strong>3 lives</strong> A wrong answer or timeout costs 1 life.
              </span>
            </li>
            <li>
              <span className="rule-icon" aria-hidden="true">
                <Clock size={18} />
              </span>
              <span>
                <strong>10 s / 20 s</strong> 10 s per prompt, or 20 s to the camera.
              </span>
            </li>
          </ul>
          <label className="option-card switch-card">
            <span className="switch-text">
              <span className="switch-title">Relaxed timing (no timer)</span>
              <span className="option-help">
                <span className="visually-hidden"> — </span>Turn off the countdown so you can sign at your own pace.
              </span>
            </span>
            <input type="checkbox" className="switch" checked={relaxed} onChange={(e) => setRelaxed(e.target.checked)} />
          </label>
          {boss.ownedBoosters().length > 0 && (
            <fieldset className="booster-cards">
              <legend>
                Boosters from the Sari-Sari Store <span className="legend-note">(each is used up once)</span>
              </legend>
              {boss.ownedBoosters().map((b) => {
                const noTimer = b.id === 'KAPE' && relaxed;
                const on = chosen.includes(b.id) && !noTimer;
                const Icon = BOOSTER_ICON[b.id] ?? Zap;
                // The design (Nov 29): a card with the item's icon, name, effect and count; the checkbox keeps the full
                // sentence as its name.
                return (
                  <label key={b.id} className="option-card">
                    <span className="booster-icon" aria-hidden="true">
                      {boosterArt(b.id, 48) ?? <Icon size={22} />}
                    </span>
                    <span className="booster-info" aria-hidden="true">
                      <span className="booster-name">{b.name}</span>
                      <span className="booster-effect">{noTimer ? 'No timer in Relaxed timing' : (BOOSTER_SHORT[b.id] ?? b.effect)}</span>
                      <span className="booster-owned">
                        You have {b.owned}
                        {on ? ' · Equipped' : ''}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      aria-label={`Use ${b.name}: ${b.effect} (you have ${b.owned})${noTimer ? ' — no timer in Relaxed timing' : ''}`}
                      disabled={noTimer}
                      checked={on}
                      onChange={(e) => toggleBooster(b.id, e.target.checked)}
                    />
                  </label>
                );
              })}
            </fieldset>
          )}
          <div className="setup-cta-row">
            <p className="prototype-badge">
              <Info aria-hidden="true" size={13} /> Prototype prompts, pending FSL educator review.
            </p>
            <button type="button" className="primary boss-start" onClick={begin}>
              {run ? 'Retry Boss Fight' : 'Start Boss Fight'}
              <ArrowRight aria-hidden="true" size={18} />
            </button>
          </div>
          </div>
        </>
      )}
      {fighting && run.prompt && (
        <div className="lesson-stage boss-fight-stage">
          {arena}
          <p className="boss-stats visually-hidden">
            Boss HP: {run.hp} of {run.maxHp} · Lives: {run.lives} of {run.maxLives}
          </p>
          {run.boosters.length > 0 && (
            <p className="boss-boosters">
              Boosters:{' '}
              {run.boosters.map((id, i) => (
                <span key={id} className="boss-booster">
                  <span aria-hidden="true">{boosterArt(id, 20)}</span>
                  {boosterName(id)}
                  {i < run.boosters.length - 1 ? ', ' : ''}
                </span>
              ))}
            </p>
          )}
          {run.remainingMs !== null && (
            <p className="visually-hidden">
              Time left: {Math.ceil(run.remainingMs / 1000)} s{run.timerPaused && !intro ? ' — paused until the camera sees your hand' : ''}
            </p>
          )}
          {signItByCamera && run.sign ? (
            <div role="group" aria-labelledby="exercise-prompt">
              <h3 id="exercise-prompt" ref={prompt} tabIndex={-1}>
                Sign “{run.sign.englishMeaning}”
              </h3>
              <p>Sign it to the camera from memory. The timer waits until the camera sees your hand.</p>
              <button type="button" onClick={() => setCardPickAt(answered)}>
                No camera? Pick instead
              </button>
            </div>
          ) : run.prompt.kind === 'SPELL_WORD' ? (
            // The lesson's spelling layout: the full width, so the tiles sit in rows (user review, Dec 1).
            <div role="group" aria-labelledby="exercise-prompt" className="spell-word">
              <h3 id="exercise-prompt" ref={prompt} tabIndex={-1}>
                Fingerspell “{run.prompt.word}”
              </h3>
              <p>Spelled so far: {run.spelled || 'nothing yet'}</p>
              <div className="choices balanced-tiles" role="group" aria-label="Letter tiles" style={{ '--cols': balancedColumns(run.options.length, 5) } as CSSProperties}>
                {run.options.map((tile) => {
                  const picture = pictureOf(tile);
                  return (
                    <button key={tile.id} type="button" onClick={() => setRun(boss.spellBossLetter(tile.id))}>
                      {picture ? <img src={picture.src} alt={picture.description} width={96} /> : tile.fslGloss}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            run.sign && (
              <>
                <ChoiceExercise
                  key={answered}
                  // A "sign it" card pick: the picture when the sign has one, else its video and "what does it mean?".
                  step={run.prompt.kind === 'SIGN_IT' && !pictureOf(run.sign) ? { ...run.prompt, kind: 'PICK_MEANING' } : run.prompt}
                  sign={run.sign}
                  // While a scenario is signed to the camera its timer may be paused, so the cards are put away.
                  options={signing ? [] : run.options}
                  answer={null}
                  situation={run.situation}
                  tone={tone}
                  promptRef={prompt}
                  onAnswer={(id) => setRun(boss.answerBoss(id))}
                />
                {run.prompt.kind === 'SITUATION' && run.cameraAnswer && !signing && !cameraOff && (
                  <button type="button" onClick={() => setSigningAt(answered)}>
                    Or sign it to the camera
                  </button>
                )}
                {run.prompt.kind === 'SITUATION' && signing && (
                  <button type="button" onClick={() => setSigningAt(null)}>
                    Pick a card instead
                  </button>
                )}
              </>
            )
          )}
        </div>
      )}
      {/* Mounted for the whole Boss screen: the camera chosen before the fight must not be closed by a remount. */}
      {(
        <LessonCamera
          practice={practice}
          cameraVideo={cameraVideo}
          target={cameraTarget}
          reference={null}
          onMatched={matched}
          onReadyChange={readyChanged}
          alreadyOpen={choice.started}
          onRunningChange={choice.onRunningChange}
        />
      )}
      {choice.note && (
        <div className="callout callout-warn">
          <p>{choice.note}</p>
          <CameraHelp open />
        </div>
      )}
      {asking && (
        <CameraConsentDialog
          title="Use the camera in this Boss Fight?"
          lead="With the camera you sign each prompt (20 s to sign). Without it, prompts are picture picks. The fight starts after you choose."
          confirmLabel="Use the camera"
          declineLabel="Continue without the camera"
          starting={choice.starting}
          onConfirm={fightWithCamera}
          onDecline={fightWithout}
          later={{ label: 'Cancel', onClick: () => setAsking(false) }}
          onShow={choice.prepare}
          hands={practice}
        />
      )}
      {intro && fighting && <VsIntro onDone={endIntro} />}
      {run?.outcome === 'CLEARED' && firstClear && !spotlit && (
        <MilestoneSpotlight
          kicker="Module cleared"
          title={module.titleEnglish}
          stats={`Boss defeated in ${run.hits + run.misses} prompts · ${run.lives} of ${run.maxLives} lives left`}
          onContinue={() => setSpotlit(true)}
        >
          <BadgeArt art={moduleBadgeArt(module.slug)} variant="medal" size={168} className="badge-spotlight-art" />
        </MilestoneSpotlight>
      )}
      {run && (
        // The lessons' bottom bar: green after a hit, red after a miss, with the lessons' ✓ or ✗ (never colour alone);
        // centred, since Mon fights in the arena instead.
        <div className={`step-actions${fighting && run.last ? (run.last.correct ? ' is-correct' : ' is-wrong') : fighting ? ' is-quiet' : ''}`}>
          {fighting && run.last && (
            <span className="feedback-icon" aria-hidden="true">
              {run.last.correct ? <Check size={22} strokeWidth={3} /> : <X size={22} strokeWidth={3} />}
            </span>
          )}
          <p role="status">
            <StatusText text={fighting ? lastLine(run) : endLine(run)} />
          </p>
        </div>
      )}
    </section>
  );
}
