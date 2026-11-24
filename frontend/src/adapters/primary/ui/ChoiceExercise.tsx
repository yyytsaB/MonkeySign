import type { RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { SituationalPrompt } from '../../../domain/lesson/lessonContent';
import type { LessonStep } from '../../../domain/lesson/lessonSteps';
import type { MascotTone } from '../../../domain/lesson/mascotLines';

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
  const mark = (option: FslSignItem) =>
    !answer ? '' : option.id === sign.id ? ' (correct answer)' : option.id === answer.choiceId ? ' (your answer)' : '';
  return (
    <div role="group" aria-labelledby="exercise-prompt">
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
            <video controls muted preload="metadata" width={320} src={shown.src} />
          ) : (
            // The picture is the question: a neutral alt, because the catalog description names the answer.
            <img src={shown.src} alt="FSL sign picture" width={160} />
          )}
        </div>
      )}
      <div className="choices">
        {options.map((option, i) => {
          const picture = pictureOf(option);
          return (
            <button key={option.id} type="button" disabled={answer !== null} onClick={() => onAnswer(option.id)}>
              {/* Which picture shows X? The picture's alt must not say which sign it is, or the question answers itself. */}
              {pickSign && picture ? <img src={picture.src} alt={`Picture ${i + 1}`} width={120} /> : option.englishMeaning}
              {mark(option)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
