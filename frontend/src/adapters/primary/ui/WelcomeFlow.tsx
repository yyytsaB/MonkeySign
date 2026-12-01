import { useEffect, useRef, useState } from 'react';
import { Accessibility, ArrowRight, BookOpen, Check, Compass, Globe, GraduationCap, Hand, Heart, BadgeQuestionMark, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import type { Experience, Motivation, WelcomeAnswers } from '../../../domain/welcome/welcome';
import { Mascot, WavingMon } from './Mascot';

const MOTIVATION_CHOICES: { id: Motivation; label: string; icon: LucideIcon }[] = [
  { id: 'FAMILY', label: 'Connect with family & friends', icon: Heart },
  { id: 'SCHOOL', label: 'School or career growth', icon: GraduationCap },
  { id: 'COMMUNITY', label: 'Support the Deaf community', icon: Users },
  { id: 'CULTURE', label: 'Personal curiosity & culture', icon: Compass },
  { id: 'ACCESSIBILITY', label: 'Accessibility & inclusion', icon: Accessibility },
  { id: 'OTHER', label: 'Other reason', icon: BadgeQuestionMark },
];

const EXPERIENCE_CHOICES: { id: Experience; label: string; detail: string; icon: LucideIcon }[] = [
  { id: 'BEGINNER', label: "I'm a beginner at signing", detail: 'Start fresh with FSL basics and guided hand positions.', icon: Hand },
  { id: 'OTHER_SIGN_LANGUAGE', label: 'I have experience signing other languages', detail: 'Familiar with ASL or others: ready for how FSL differs.', icon: Globe },
  { id: 'SOME_FSL', label: 'I have some experience in signing FSL', detail: 'Build speed, fingerspelling fluency and daily vocabulary.', icon: BookOpen },
];

/** Three letters of the alphabet lessons, shown under Mon on the first screen: what learning here looks like. */
const PREVIEW = ['A', 'B', 'C'];

/** "Step 1 of 2": the two questions are short, and say so. */
function StepIndicator({ step }: { step: 1 | 2 }) {
  return (
    <p className="step-indicator">
      <span className="step-bars" aria-hidden="true">
        <span className={step === 1 ? 'step-bar is-active' : 'step-bar is-done'} />
        <span className={step === 2 ? 'step-bar is-active' : 'step-bar'} />
      </span>
      Step {step} of 2
    </p>
  );
}

/** The tick on a chosen answer (its pressed state is also announced: aria-pressed). */
const ChoiceCheck = () => (
  <span className="choice-check" aria-hidden="true">
    <Check size={14} />
  </span>
);

interface WelcomeFlowProps {
  /** Answers given so far (when replayed from Settings), or null on a first visit. */
  initial: WelcomeAnswers | null;
  /** Mon's hello on the first screen, in the chosen tone. */
  greeting: string;
  /** Saves the answers (each may be null: skipped) and shows the home page. */
  onDone: (answers: WelcomeAnswers) => void;
  /** Opened again from Settings: the first screen takes focus too. */
  replay?: boolean;
}

/**
 * The first visit: a landing screen, then two optional questions. Nothing is saved until the learner finishes or
 * skips; the answers are two fixed choices (never a name), kept on this device only.
 */
export function WelcomeFlow({ initial, greeting, onDone, replay = false }: WelcomeFlowProps) {
  const [step, setStep] = useState<'LANDING' | 'MOTIVATION' | 'EXPERIENCE'>('LANDING');
  const [motivation, setMotivation] = useState<Motivation | null>(initial?.motivation ?? null);
  const [experience, setExperience] = useState<Experience | null>(initial?.experience ?? null);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(!replay);
  // Each new screen takes focus so a screen reader reads it (not the first screen of a first visit: the page just loaded).
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [step]);

  if (step === 'LANDING')
    return (
      <section aria-labelledby="welcome-heading" className="welcome welcome-landing">
        {/* Decoration: Mon's hello and three sample signs (the heading and text below say what the site is). */}
        <div className="welcome-hero" aria-hidden="true">
          <div className="welcome-hero-mon">
            <p className="welcome-bubble">{greeting}</p>
            <WavingMon size={224} />
          </div>
          <div className="welcome-preview">
            {PREVIEW.map((letter) => (
              <div key={letter} className="welcome-preview-sign">
                <img src={`/media/prototype/alphabet/letter-${letter.toLowerCase()}.jpg`} alt="" width={44} height={44} />
                <span>
                  <strong>{letter}</strong>
                  <span>Titik {letter}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="welcome-copy">
          <p className="welcome-kicker">Filipino Sign Language (FSL)</p>
          <h2 id="welcome-heading" ref={heading} tabIndex={-1}>
            Looking for a <span className="sign-highlight">SIGN</span> to learn FSL?
          </h2>
          <p className="welcome-body">Practice Filipino Sign Language at your own pace with Mon, guided camera checks, and bite-sized lessons saved right on this device.</p>
          <div className="welcome-actions">
            <button type="button" className="primary" onClick={() => setStep('MOTIVATION')}>
              Get started <ArrowRight aria-hidden="true" size={18} />
            </button>
            <button type="button" onClick={() => onDone({ motivation: initial?.motivation ?? null, experience: initial?.experience ?? null })}>
              I already have progress here
            </button>
          </div>
          <p className="welcome-note">
            <ShieldCheck aria-hidden="true" size={16} /> Saved right on this device · No account needed
          </p>
        </div>
      </section>
    );

  if (step === 'MOTIVATION')
    return (
      <section aria-labelledby="welcome-heading" className="welcome">
        <StepIndicator step={1} />
        <Mascot pose="think" size={84} motion="tilt" />
        <h2 id="welcome-heading" ref={heading} tabIndex={-1}>
          Why are you learning FSL?
        </h2>
        <p>This stays on your device to personalize your welcome screen.</p>
        <div className="choice-tiles" role="group" aria-labelledby="welcome-heading">
          {MOTIVATION_CHOICES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className="tile" aria-pressed={motivation === id} onClick={() => setMotivation(motivation === id ? null : id)}>
              <span className="choice-icon" aria-hidden="true">
                <Icon size={22} />
              </span>
              <span className="choice-title">{label}</span>
              <ChoiceCheck />
            </button>
          ))}
        </div>
        <div className="welcome-actions">
          <button type="button" className="primary" onClick={() => setStep('EXPERIENCE')}>
            Continue
          </button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setMotivation(null);
              setStep('EXPERIENCE');
            }}
          >
            Skip for now
          </button>
        </div>
      </section>
    );

  return (
    <section aria-labelledby="welcome-heading" className="welcome">
      <StepIndicator step={2} />
      <Mascot pose="sign" size={84} motion="settle" />
      <h2 id="welcome-heading" ref={heading} tabIndex={-1}>
        Do you have any experience in sign language?
      </h2>
      <p>Pick the option that best matches where you are starting from.</p>
      <div className="choice-tiles choice-tiles-3" role="group" aria-labelledby="welcome-heading">
        {EXPERIENCE_CHOICES.map(({ id, label, detail, icon: Icon }) => (
          <button key={id} type="button" className="tile" aria-pressed={experience === id} onClick={() => setExperience(experience === id ? null : id)}>
            <span className="choice-icon" aria-hidden="true">
              <Icon size={22} />
            </span>
            <span className="choice-title">{label}</span>
            <span className="choice-detail">{detail}</span>
            <ChoiceCheck />
          </button>
        ))}
      </div>
      <p className="hint">Mon learns your nickname later: once you finish the alphabet lessons, you can fingerspell it.</p>
      <div className="welcome-actions">
        <button type="button" className="primary success" onClick={() => onDone({ motivation, experience })}>
          Start learning FSL <ArrowRight aria-hidden="true" size={18} />
        </button>
        <button type="button" className="link-button" onClick={() => onDone({ motivation, experience: null })}>
          Skip for now
        </button>
      </div>
    </section>
  );
}
