import { Info } from 'lucide-react';
import { useEffect, useRef, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { SituationalPrompt } from '../../../domain/lesson/lessonContent';
import type { LessonStep } from '../../../domain/lesson/lessonSteps';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import { SignVideo } from './SignReference';

export const pictureOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION');

export interface ChoiceExerciseProps {
  step: LessonStep | null;
  /** The sign asked about. */
  sign: FslSignItem;
  options: readonly FslSignItem[];
  /** The first answer, once given. */
  answer: { choiceId: string } | null;
  situation: SituationalPrompt | null;
  /** Scenario wording: the Pinoy line, or the Classroom line. */
  tone: MascotTone;
  promptRef: RefObject<HTMLHeadingElement | null>;
  onAnswer: (choiceId: string) => void;
}

/**
 * A multiple-choice exercise (lessons and quizzes). Captions and figure captions are left out here: they would
 * name the answer.
 */
export function ChoiceExercise({ step, sign, options, answer, situation, tone, promptRef, onAnswer }: ChoiceExerciseProps) {
  const pickSign = step?.kind === 'PICK_SIGN' || step?.kind === 'SIGN_IT'; // SIGN_IT here: its card pick
  const shown = situation ? undefined : sign.referenceMedia[0];
  // The honest label: under the picture, or under the picture choices (it names no sign, so it gives nothing away).
  const badge = (
    <p className="prototype-badge">
      <Info aria-hidden="true" size={13} /> Prototype reference — pending FSL educator review
    </p>
  );
  const mark = (option: FslSignItem) =>
    !answer ? null : option.id === sign.id ? 'correct answer' : option.id === answer.choiceId ? 'your answer' : null;
  const group = useRef<HTMLDivElement>(null);
  // Number keys 1-4 pick a choice, but only while focus is inside this lesson or quiz (WCAG 2.1.4: a one-key
  // shortcut that works only while its part of the page has focus), and never from inside the camera dialog.
  useEffect(() => {
    if (answer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || !/^[1-9]$/.test(event.key)) return;
      const index = Number(event.key) - 1;
      const focused = document.activeElement;
      const activity = group.current?.closest('section');
      if (index >= options.length || !activity?.contains(focused) || focused?.closest('dialog, input, textarea, select')) return;
      event.preventDefault();
      onAnswer(options[index].id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [answer, options, onAnswer]);
  return (
    <div role="group" aria-labelledby="exercise-prompt" ref={group} className="choice-exercise">
      <h3 id="exercise-prompt" ref={promptRef} tabIndex={-1}>
        {pickSign ? (
          `Which picture shows “${sign.englishMeaning}”?`
        ) : situation ? (
          'What would you sign?'
        ) : (
          'What does this sign mean?'
        )}
      </h3>
      {situation && (
        <>
          {/* The Pinoy line is Tagalog/Taglish; the Classroom line is English. */}
          <p className="scenario" lang={tone === 'CLASSROOM' ? 'en' : 'fil'}>
            {tone === 'CLASSROOM' ? situation.classroom : situation.pinoy}
          </p>
          {situation.draft && <p>Draft scenario — the team will edit it</p>}
        </>
      )}
      {!pickSign && shown && (
        <div className="exercise-media">
          {shown.type === 'VIDEO' ? (
            // The reference videos have no audio; their captions name the sign, so they stay on the intro card.
            <SignVideo src={shown.src} width={320} />
          ) : (
            // The picture is the question: a neutral alt, because the catalog description names the answer.
            <img src={shown.src} alt="FSL sign picture" width={160} />
          )}
        </div>
      )}
      {!pickSign && shown && sign.creditSource.verificationStatus === 'PROTOTYPE_SEED' && badge}
      <div className="choices">
        {options.map((option, i) => {
          const picture = pictureOf(option);
          return (
            <button
              key={option.id}
              type="button"
              // The key hint is drawn by CSS with empty alternative text, so it never becomes part of the name.
              data-key={i + 1}
              data-mark={mark(option) === 'correct answer' ? 'right' : mark(option) ? 'wrong' : undefined}
              disabled={answer !== null}
              onClick={() => onAnswer(option.id)}
            >
              {/* Which picture shows X? The picture's alt must not say which sign it is, or the question answers itself. */}
              {pickSign && picture ? <img src={picture.src} alt={`Picture ${i + 1}`} width={120} /> : option.englishMeaning}
              {mark(option) && (
                <span className="choice-mark">
                  <span className="visually-hidden"> (</span>
                  {mark(option)}
                  <span className="visually-hidden">)</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      {pickSign && options.some((o) => pictureOf(o) && o.creditSource.verificationStatus === 'PROTOTYPE_SEED') && badge}
    </div>
  );
}
