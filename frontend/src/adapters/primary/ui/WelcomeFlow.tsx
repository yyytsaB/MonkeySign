import { useEffect, useRef, useState } from 'react';
import { Accessibility, BookOpen, Compass, Globe, GraduationCap, Hand, Heart, BadgeQuestionMark, Users, type LucideIcon } from 'lucide-react';
import type { Experience, Motivation, WelcomeAnswers } from '../../../domain/welcome/welcome';
import { Mascot } from './Mascot';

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

interface WelcomeFlowProps {
  /** Answers given so far (when replayed from Settings), or null on a first visit. */
  initial: WelcomeAnswers | null;
  /** Saves the answers (each may be null: skipped) and shows the home page. */
  onDone: (answers: WelcomeAnswers) => void;
  /** Opened again from Settings: the first screen takes focus too. */
  replay?: boolean;
}

/**
 * The first visit: a landing screen, then two optional questions. Nothing is saved until the learner finishes or
 * skips; the answers are two fixed choices (never a name), kept on this device only.
 */
export function WelcomeFlow({ initial, onDone, replay = false }: WelcomeFlowProps) {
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
        <div className="welcome-art">
          <Mascot pose="wave" size={180} motion="bob" />
        </div>
        <div>
          <h2 id="welcome-heading" ref={heading} tabIndex={-1}>
            Looking for a SIGN to learn FSL?
          </h2>
          <p>Practice Filipino Sign Language at your own pace with Mon, guided camera checks, and bite-sized lessons saved right on this device.</p>
          <div className="welcome-actions">
            <button type="button" className="primary" onClick={() => setStep('MOTIVATION')}>
              Get started
            </button>
            <button type="button" onClick={() => onDone({ motivation: initial?.motivation ?? null, experience: initial?.experience ?? null })}>
              I already have progress here
            </button>
          </div>
        </div>
      </section>
    );

  if (step === 'MOTIVATION')
    return (
      <section aria-labelledby="welcome-heading" className="welcome">
        <Mascot pose="think" size={72} motion="tilt" />
        <h2 id="welcome-heading" ref={heading} tabIndex={-1}>
          Why are you learning FSL?
        </h2>
        <p>This stays on your device to personalize your welcome screen.</p>
        <div className="choice-tiles" role="group" aria-labelledby="welcome-heading">
          {MOTIVATION_CHOICES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className="tile" aria-pressed={motivation === id} onClick={() => setMotivation(motivation === id ? null : id)}>
              <Icon aria-hidden="true" size={22} />
              <span>{label}</span>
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
      <Mascot pose="sign" size={72} motion="settle" />
      <h2 id="welcome-heading" ref={heading} tabIndex={-1}>
        Do you have any experience in sign language?
      </h2>
      <p>Pick the option that best matches where you are starting from.</p>
      <div className="choice-tiles choice-tiles-3" role="group" aria-labelledby="welcome-heading">
        {EXPERIENCE_CHOICES.map(({ id, label, detail, icon: Icon }) => (
          <button key={id} type="button" className="tile" aria-pressed={experience === id} onClick={() => setExperience(experience === id ? null : id)}>
            <Icon aria-hidden="true" size={22} />
            <strong>{label}</strong>
            <span>{detail}</span>
          </button>
        ))}
      </div>
      <p className="hint">Mon learns your nickname later: once you finish the alphabet lessons, you can fingerspell it.</p>
      <div className="welcome-actions">
        <button type="button" className="primary success" onClick={() => onDone({ motivation, experience })}>
          Start learning FSL
        </button>
        <button type="button" className="link-button" onClick={() => onDone({ motivation, experience: null })}>
          Skip for now
        </button>
      </div>
    </section>
  );
}
