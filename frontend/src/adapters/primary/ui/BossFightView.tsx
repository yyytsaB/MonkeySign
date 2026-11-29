import { Mascot } from './Mascot';
import { ActivityTopBar } from './ActivityTopBar';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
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
import { isCameraScorable } from '../../../domain/lesson/lessonSteps';
import { BossMascot } from './Mascot';
import { bossDisplayFor } from './bossMascot';

export interface BossFightViewProps {
  boss: BossFightPort;
  /** Camera checks for scenario answers the camera can score (the lessons' practice session). */
  practice: PracticeSessionPort;
  cameraVideo: RefObject<HTMLVideoElement | null>;
  module: LessonModule;
  tone: MascotTone;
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

export default function BossFightView({ boss, practice, cameraVideo, module, tone, onBack }: BossFightViewProps) {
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
  useEffect(() => {
    if (fighting) prompt.current?.focus();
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
  const start = () => {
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
    if (fighting) setRun(boss.setBossTimerPaused(waiting));
  }, [fighting, waiting, answered, boss]);
  const cameraTarget: CameraTarget | null = signing && run?.sign ? { sign: run.sign, purpose: 'SIGN_IT' } : null;
  const bossDisplay = bossDisplayFor(run, tone, { signing, waiting, outcomeRoll });

  return (
    <section aria-labelledby="boss-heading" className="lesson-screen boss-page">
      <ActivityTopBar
        large
        headingId="boss-heading"
        headingRef={heading}
        title={`Boss Fight — ${module.titleEnglish}`}
        leaveLabel="Back to lessons"
        onLeave={onBack}
        progress={fighting && run.prompt ? <progress className="boss-hp" aria-label="Boss HP" value={run.hp} max={run.maxHp} /> : undefined}
      />
      <div className={`boss-stage is-${bossDisplay.reaction}`} data-boss-reaction={bossDisplay.reaction}>
        <span key={`${run?.outcome ?? 'intro'}-${answered}`} className="boss-sprite">
          <BossMascot pose={bossDisplay.pose} size={fighting ? 112 : 128} />
        </span>
        <div className="boss-stage-body">
          <p className="mon-bubble boss-bubble">{bossDisplay.line}</p>
          {fighting && run.prompt && (
            <div className="boss-hud">
              <p className="boss-stats">
                Boss HP: {run.hp} of {run.maxHp} · Lives: {run.lives} of {run.maxLives}
              </p>
              {run.boosters.length > 0 && <p>Boosters: {run.boosters.map(boosterName).join(', ')}</p>}
              {run.remainingMs !== null && (
                <p>
                  Time left: {Math.ceil(run.remainingMs / 1000)} s{run.timerPaused ? ' — paused until the camera sees your hand' : ''}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      {!fighting && (
        <>
          {/* The design (Nov 29): Mon ready to fight, the rules as three cards, the options, then Start. */}
          <div className="boss-intro">
            <Mascot pose="fierce" size={96} />
            <p>Defeat the boss by signing or picking the right answer before time runs out.</p>
          </div>
          <ul className="boss-rules">
            <li>
              <strong>100 HP</strong> Each right answer deals 10.
            </li>
            <li>
              <strong>3 lives</strong> A wrong answer, or no answer in time, costs one.
            </li>
            <li>
              <strong>10 s / 20 s</strong> Per prompt, or 20 seconds to sign to the camera.
            </li>
          </ul>
          <p className="prototype-badge boss-badge">Prototype prompts, pending FSL educator review.</p>
          <label className="option-card">
            <input type="checkbox" checked={relaxed} onChange={(e) => setRelaxed(e.target.checked)} /> Relaxed timing (no timer)
          </label>
          {boss.ownedBoosters().length > 0 && (
            <fieldset className="booster-cards">
              <legend>Boosters from the Sari-Sari Store (each is used up once)</legend>
              {boss.ownedBoosters().map((b) => {
                const noTimer = b.id === 'KAPE' && relaxed;
                return (
                  <label key={b.id} className="option-card">
                    <input
                      type="checkbox"
                      disabled={noTimer}
                      checked={chosen.includes(b.id) && !noTimer}
                      onChange={(e) => toggleBooster(b.id, e.target.checked)}
                    />{' '}
                    Use {b.name}: {b.effect} (you have {b.owned}){noTimer ? ' — no timer in Relaxed timing' : ''}
                  </label>
                );
              })}
            </fieldset>
          )}
          <p>
            <button type="button" className="primary boss-start" onClick={begin}>
              {run ? 'Retry Boss Fight' : 'Start Boss Fight'}
            </button>
          </p>
        </>
      )}
      {fighting && run.prompt && (
        <>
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
            <div role="group" aria-labelledby="exercise-prompt">
              <h3 id="exercise-prompt" ref={prompt} tabIndex={-1}>
                Fingerspell “{run.prompt.word}”
              </h3>
              <p>Spelled so far: {run.spelled || 'nothing yet'}</p>
              <div className="choices" role="group" aria-label="Letter tiles">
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
        </>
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
        />
      )}
      {run && !fighting && (
        <h3 ref={endHeading} tabIndex={-1}>
          {run.outcome === 'CLEARED' ? 'Boss defeated' : 'Out of lives'}
        </h3>
      )}
      {run && (
        <div className="step-actions">
          <p role="status">{fighting ? lastLine(run) : endLine(run)}</p>
        </div>
      )}
    </section>
  );
}
