import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';

/** Columns for `count` items at most `max` a row, so the rows come out even (6 at most 5 a row: 3 + 3, not 5 + 1). */
export const balancedColumns = (count: number, max: number) => Math.max(1, Math.ceil(count / Math.max(1, Math.ceil(count / max))));

/**
 * A word's letters as slots (the design, Nov 29): done letters filled and ticked, the next one marked, the rest empty.
 * Decoration: the written progress beside it ("Spelled so far: KI") is what screen readers read. `total` is the
 * slot count when the word is not known in advance (a nickname being chosen shows one slot per letter so far + 1).
 */
export function LetterSlots({ word, done, total = word.length }: { word: string; done: number; total?: number }) {
  return (
    <ol className="letter-slots" aria-hidden="true" style={{ '--cols-narrow': balancedColumns(total, 4) } as CSSProperties}>
      {Array.from({ length: total }, (_, i) => {
        const state = i < done ? 'is-done' : i === done ? 'is-next' : 'is-empty';
        return (
          <li key={i} className={state}>
            {i <= done && word[i] ? word[i] : i > done ? <span className="slot-blank" /> : ''}
            {i < done && (
              <span className="slot-tick">
                <Check size={10} strokeWidth={3.5} />
              </span>
            )}
            {i === done && <span className="slot-next">Next</span>}
          </li>
        );
      })}
    </ol>
  );
}
