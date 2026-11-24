import { useEffect, useMemo, useRef, useState } from 'react';
import type { EvaluationPort } from '../../../ports/inbound/evaluationPort';

export interface EvaluationViewProps {
  evaluation: EvaluationPort;
}

type Part = 'PRE' | 'POST' | 'SUS';
const PART_NAME: Record<Part, string> = { PRE: 'Pre-Test', POST: 'Post-Test', SUS: 'SUS questionnaire' };
const AGREEMENT = ['Strongly disagree', '2', '3', '4', 'Strongly agree'];

/**
 * The evaluation page (?evaluation=1, never linked from the app): Pre-Test, Post-Test and SUS for the IT-314 user
 * test. Answers live only in this component's memory until "Export CSV"; nothing is stored, uploaded or timed.
 */
export default function EvaluationView({ evaluation }: EvaluationViewProps) {
  const setup = useMemo(() => evaluation.loadEvaluation(), [evaluation]);
  const [participant, setParticipant] = useState('');
  const [pre, setPre] = useState<Record<string, string> | undefined>();
  const [post, setPost] = useState<Record<string, string> | undefined>();
  const [sus, setSus] = useState<number[] | undefined>();
  const [part, setPart] = useState<Part | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const partHeading = useRef<HTMLHeadingElement>(null);
  const partButtons = useRef<Partial<Record<Part, HTMLButtonElement | null>>>({});
  const returnTo = useRef<Part | null>(null);
  // "Start next participant" and "Exit evaluation" ask first while saved answers are not exported yet (same pattern as Clear
  // Device Progress). Cancel and Escape keep everything and send focus back to the control that asked.
  const [exported, setExported] = useState(false);
  const [asking, setAsking] = useState<'NEXT' | 'LEAVE' | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const exitLink = useRef<HTMLAnchorElement>(null);
  const cancelledFrom = useRef<'NEXT' | 'LEAVE' | null>(null);

  useEffect(() => {
    if (asking) cancelButton.current?.focus();
    else (cancelledFrom.current === 'LEAVE' ? exitLink : cancelledFrom.current === 'NEXT' ? nextButton : null)?.current?.focus();
    cancelledFrom.current = null;
  }, [asking]);
  // Escape answers the question like Cancel, and only while it is open.
  useEffect(() => {
    if (!asking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      cancelledFrom.current = asking;
      setAsking(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [asking]);

  // Focus follows the screen: the form's heading when one opens, otherwise the button that opened it (or the title).
  useEffect(() => {
    if (part) partHeading.current?.focus();
    else if (returnTo.current) partButtons.current[returnTo.current]?.focus();
    else heading.current?.focus();
    returnTo.current = null;
  }, [part]);

  const saved = { PRE: pre !== undefined, POST: post !== undefined, SUS: sus !== undefined };
  const anySaved = saved.PRE || saved.POST || saved.SUS;
  const questionCount = part === 'SUS' ? setup.sus.statements.length : setup.items.length;
  const answered = Object.keys(draft).length;
  const unexported = anySaved && !exported;
  // Who made the pictures and videos, once each. A credit title names its sign after the first " / ", so only the source
  // and licence before it are shown: the credit must not hand over the answer.
  const credit = `Pictures and videos: ${[...new Set(setup.items.map(({ sign }) => sign.creditSource.title.split(' / ')[0]))].join('; ')}.`;

  const open = (next: Part) => {
    setAsking(null);
    setDraft({});
    setMessage('');
    setPart(next);
  };
  const leave = () => {
    returnTo.current = part;
    setPart(null);
  };
  const save = () => {
    if (!part || answered < questionCount) return;
    if (part === 'PRE') setPre(draft);
    else if (part === 'POST') setPost(draft);
    else setSus(setup.sus.statements.map((_, i) => Number(draft[String(i)])));
    setExported(false); // what was just saved has not been exported
    setMessage(`${PART_NAME[part]} saved on this page.`);
    leave();
  };
  const exportCsv = () => {
    const { filename, text } = evaluation.exportCsv({ participant, pre, post, sus });
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Revoked a second later, not at once: some browsers cancel the download if the file's address goes away too soon.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExported(true);
    setMessage(`Export started: ${filename}. Save the file; the answers are still on this page.`);
  };
  const nextParticipant = () => {
    if (unexported) {
      setAsking('NEXT');
      return;
    }
    clearAnswers();
  };
  const cancel = () => {
    cancelledFrom.current = asking;
    setAsking(null);
  };
  const clearAnswers = () => {
    setAsking(null);
    setExported(false);
    setParticipant('');
    setPre(undefined);
    setPost(undefined);
    setSus(undefined);
    setMessage('Ready for the next participant. The previous answers are gone from this page.');
    heading.current?.focus();
  };

  return (
    <>
      <header className="app-header">
        <p>Filipino Sign Language (FSL)</p>
        <a
          href="/"
          ref={exitLink}
          onClick={(event) => {
            if (!unexported) return; // nothing to lose: the link works as a link
            event.preventDefault();
            setAsking('LEAVE');
          }}
        >
          Exit evaluation
        </a>
      </header>
      <main className="activity">
        {asking === 'LEAVE' && (
          <div role="group" aria-labelledby="leave-warning">
            <p id="leave-warning">Answers for {participant} are not exported yet. Leave anyway?</p>
            <button type="button" onClick={() => window.location.assign('/')}>
              Leave
            </button>{' '}
            <button type="button" ref={cancelButton} onClick={cancel}>
              Cancel
            </button>
          </div>
        )}
        {part === null ? (
          <section aria-labelledby="evaluation-heading">
            <h1 id="evaluation-heading" ref={heading} tabIndex={-1}>
              Evaluation
            </h1>
            <p>
              Answers are kept only on this page until you press Export CSV. Closing the tab loses them. Nothing is
              uploaded or saved on this device, and no name, age or other personal detail is asked.
            </p>
            {setup.status === 'DRAFT' && <p>Draft sign list for the Pre-Test and Post-Test: the team may change it.</p>}
            <p>{credit}</p>
            <p>
              <label>
                Participant code{' '}
                <select value={participant} disabled={anySaved} onChange={(e) => setParticipant(e.target.value)}>
                  <option value="">Choose a code</option>
                  {setup.participants.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
            </p>
            {anySaved && <p>The code is locked while answers are saved. Use Start next participant to change it.</p>}
            <ul>
              {(['PRE', 'SUS', 'POST'] as const).map((p) => (
                <li key={p}>
                  <button type="button" ref={(el) => void (partButtons.current[p] = el)} disabled={!participant} onClick={() => open(p)}>
                    {PART_NAME[p]}
                  </button>
                  <span>{saved[p] ? 'Saved on this page' : 'Not done yet'}</span>
                </li>
              ))}
            </ul>
            <p>
              <button type="button" disabled={!participant || !anySaved || asking !== null} onClick={exportCsv}>
                Export CSV
              </button>{' '}
              {asking !== 'NEXT' && (
                <button type="button" ref={nextButton} onClick={nextParticipant}>
                  Start next participant
                </button>
              )}
            </p>
            {asking === 'NEXT' && (
              <div role="group" aria-labelledby="clear-answers-warning">
                <p id="clear-answers-warning">Answers for {participant} are not exported yet. Clear them anyway?</p>
                <button type="button" onClick={clearAnswers}>
                  Clear answers
                </button>{' '}
                <button type="button" ref={cancelButton} onClick={cancel}>
                  Cancel
                </button>
              </div>
            )}
            <p role="status">{message}</p>
          </section>
        ) : (
          <form
            aria-labelledby="part-heading"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <h1 id="part-heading" ref={partHeading} tabIndex={-1}>
              {PART_NAME[part]} — {participant}
            </h1>
            {part !== 'SUS' ? (
              <>
                <p>Prototype signs, not a verified FSL result. Pick what each sign means.</p>
                <p>{credit}</p>
                {setup.items.map((item, i) => {
                  const media = item.sign.referenceMedia[0];
                  return (
                    <fieldset key={item.sign.id}>
                      <legend>
                        Question {i + 1} of {setup.items.length}: What does this sign mean?
                      </legend>
                      {/* The picture is the question: its alt text is neutral on purpose (the catalog description names the
                          sign, which would hand a screen reader user the answer). No captions track either; do not "fix" it. */}
                      {media.type === 'VIDEO' ? (
                        <video controls muted preload="metadata" width={320} src={media.src} aria-label={`FSL sign video for question ${i + 1}`} />
                      ) : (
                        <img src={media.src} alt={`FSL sign picture for question ${i + 1}`} width={160} />
                      )}
                      {item.options.map((option) => (
                        <label key={option.id}>
                          <input
                            type="radio"
                            name={`q-${item.sign.id}`}
                            value={option.id}
                            checked={draft[item.sign.id] === option.id}
                            onChange={() => setDraft({ ...draft, [item.sign.id]: option.id })}
                          />{' '}
                          {option.englishMeaning}
                        </label>
                      ))}
                    </fieldset>
                  );
                })}
              </>
            ) : (
              <>
                <p>
                  How much do you agree with each statement about this website? 1 is strongly disagree, 5 is strongly
                  agree.
                </p>
                {setup.sus.statements.map((statement, i) => (
                  <fieldset key={statement}>
                    <legend>
                      Statement {i + 1} of {setup.sus.statements.length}: {statement}
                    </legend>
                    {AGREEMENT.map((label, n) => (
                      <label key={label}>
                        <input
                          type="radio"
                          name={`sus-${i + 1}`}
                          value={String(n + 1)}
                          checked={draft[String(i)] === String(n + 1)}
                          onChange={() => setDraft({ ...draft, [String(i)]: String(n + 1) })}
                        />{' '}
                        {n === 0 || n === 4 ? `${n + 1} — ${label}` : label}
                      </label>
                    ))}
                  </fieldset>
                ))}
                <p>{setup.sus.attribution}</p>
              </>
            )}
            <p>
              {answered} of {questionCount} answered
            </p>
            <p>
              <button type="submit" disabled={answered < questionCount}>
                Save answers
              </button>{' '}
              <button type="button" onClick={leave}>
                Back without saving
              </button>
            </p>
          </form>
        )}
      </main>
    </>
  );
}
