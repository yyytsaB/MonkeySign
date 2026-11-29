import { useEffect, useRef, useState } from 'react';
import type { StoreItemId } from '../../../domain/progress/progress';
import type { StorePort, StoreState } from '../../../ports/inbound/storePort';

export interface StoreViewProps {
  store: StorePort;
  onBack: () => void;
}

const SHELF_OPENS = { 1: 'Opens when you clear 1 module', 2: 'Opens when you clear 2 modules', 3: 'Opens when you clear every module' } as const;

/** The Sari-Sari Store: Barya (play coins) buy single-use helpers; shelves open as modules are cleared. */
export default function StoreView({ store, onBack }: StoreViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const balance = useRef<HTMLParagraphElement>(null);
  const [state, setState] = useState<StoreState>(() => store.getStore());
  const [line, setLine] = useState('');
  useEffect(() => heading.current?.focus(), []);

  const buy = (id: StoreItemId, name: string) => {
    const next = store.buy(id);
    setState(next);
    setLine(`Bought ${name}. Barya left: ${next.barya}`);
    // The pressed button may now be disabled (not enough Barya left): keep focus on the page, on the balance.
    const still = next.items.find((i) => i.id === id);
    if (!still?.open || !still.affordable) balance.current?.focus();
  };

  return (
    <section aria-labelledby="store-heading" className="store-page">
      <div className="section-head">
        <h2 id="store-heading" ref={heading} tabIndex={-1}>
          Sari-Sari Store
        </h2>
        <button type="button" onClick={onBack}>
          Back to home
        </button>
      </div>
      <div className="store-summary">
        <p ref={balance} tabIndex={-1} className="store-balance">
          Barya: {state.barya}
        </p>
        <p>
          Barya are play coins you earn by learning; there is no real money here. Every item is used up once. Modules
          cleared: {state.modulesCleared} of {state.moduleCount}.
        </p>
      </div>
      {([1, 2, 3] as const).map((shelf) => (
        <div key={shelf} role="group" aria-labelledby={`shelf-${shelf}`}>
          <h3 id={`shelf-${shelf}`}>Shelf {shelf}</h3>
          {shelf > state.shelvesOpen && <p>{SHELF_OPENS[shelf]}</p>}
          <ul>
            {state.items
              .filter((item) => item.shelf === shelf)
              .map((item) => (
                <li key={item.id}>
                  <span>
                    <strong>{item.name}</strong> — {item.effect} {item.price} Barya. You have {item.owned}.
                  </span>{' '}
                  <button type="button" disabled={!item.open || !item.affordable} onClick={() => buy(item.id, item.name)}>
                    Buy {item.name} for {item.price} Barya
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
      <p role="status">{line}</p>
    </section>
  );
}
