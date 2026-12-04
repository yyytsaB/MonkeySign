import { ChevronLeft, CircleAlert, CircleCheck, Coins, Lock } from 'lucide-react';
import { useEffect, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { DAILY_BARYA_CAP } from '../../../domain/progress/store';
import type { StoreItemId } from '../../../domain/progress/progress';
import type { StorePort, StoreShelfItem, StoreState } from '../../../ports/inbound/storePort';

export interface StoreViewProps {
  store: StorePort;
  /** Barya earned today (buying never changes it), for the wallet's "Earned today". */
  earnedToday: number;
  /** Mon's greeting, and his thanks after a purchase (in the chosen tone). */
  greeting: string;
  thanks: string;
  /** After a purchase, so the header's Barya chip follows. */
  onBought?: () => void;
  onBack: () => void;
}

const SHELF_OPENS = { 1: 'Opens when you clear 1 module', 2: 'Opens when you clear 2 modules', 3: 'Opens when you clear every module' } as const;
/** Modules a shelf needs (the same rule as SHELF_OPENS: the last shelf needs every module). */
const modulesFor = (item: StoreShelfItem, moduleCount: number) => (item.shelf === 3 ? moduleCount : item.shelf);

/** Where each item sits in Mon's store (percent of the picture) and the side its card opens on. */
const SPOTS: Record<StoreItemId, { art: string; left: number; top: number; width: number }> = {
  BROWNOUT_PASS: { art: 'item-brownout-pass', left: 7.8, top: 59, width: 13.2 },
  KAPE: { art: 'item-kape', left: 27.2, top: 12.2, width: 5.5 },
  PAMATO: { art: 'item-pamato', left: 54.3, top: 66, width: 9.5 },
  PANDESAL: { art: 'item-pandesal', left: 74.8, top: 59.6, width: 9.8 },
};
/** Left to right along the counter: the keyboard order. */
const COUNTER: readonly StoreItemId[] = ['BROWNOUT_PASS', 'KAPE', 'PAMATO', 'PANDESAL'];

const artUrl = (id: StoreItemId) => `/media/store/${SPOTS[id].art}.webp`;
const lookOf = (item: StoreShelfItem) => (!item.open ? 'locked' : item.affordable ? 'buyable' : 'short');
const shortBy = (item: StoreShelfItem, barya: number) => `You need ${item.price - barya} more Barya`;
const stateOf = (item: StoreShelfItem, barya: number) =>
  !item.open ? SHELF_OPENS[item.shelf] : item.affordable ? 'Ready to buy' : shortBy(item, barya);

/**
 * The Sari-Sari Store (user's design, Nov 30, 2026; layout: Neon pass 5, option A, chosen Dec 2): the items sit on
 * Mon's counter, glow when they can be bought, and hop and show their card on hover, focus or tap; the wallet, what you
 * own and the rules sit in one card beside the counter. Phones show the picture only; the list under it is how you buy.
 * Barya are play coins; shelves open as modules are cleared; every item is used up once.
 */
export default function StoreView({ store, earnedToday, greeting, thanks, onBought, onBack }: StoreViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const balance = useRef<HTMLParagraphElement>(null);
  const spots = useRef(new Map<StoreItemId, HTMLDivElement>());
  const [state, setState] = useState<StoreState>(() => store.getStore());
  const [line, setLine] = useState('');
  const [said, setSaid] = useState(greeting);
  const [openId, setOpenId] = useState<StoreItemId | null>(null);
  useEffect(() => heading.current?.focus(), []);

  // Escape closes an open card first (also one opened by hovering), and only then the store.
  useEffect(() => {
    if (!openId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      const spot = spots.current.get(openId);
      if (spot?.contains(document.activeElement)) spot.querySelector<HTMLButtonElement>('.store-spot-button')?.focus();
      setOpenId(null);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [openId]);

  const close = (id: StoreItemId) => setOpenId((current) => (current === id ? null : current));
  // Phones hide the item buttons (the picture is only a picture there): hovering does nothing.
  const usable = (spot: HTMLElement) => (spot.querySelector<HTMLButtonElement>('.store-spot-button')?.offsetWidth ?? 0) > 0;

  const buy = (id: StoreItemId, name: string) => {
    const next = store.buy(id);
    setState(next);
    setLine(`Bought ${name}. Barya left: ${next.barya}`);
    setSaid(thanks);
    onBought?.();
    // The pressed button may now be disabled (not enough Barya left): keep focus on the page, on the balance.
    const still = next.items.find((i) => i.id === id);
    if (!still?.open || !still.affordable) balance.current?.focus();
  };

  const details = (item: StoreShelfItem) => (
    <>
      <div className="store-item-top">
        <h3>{item.name}</h3>
        <span className="store-item-price">{item.price} Barya</span>
      </div>
      <p className="store-item-desc">{item.effect}</p>
      <p className="store-item-owned">You have {item.owned}</p>
      {!item.open ? (
        <p className="store-item-notice is-locked">
          <Lock aria-hidden="true" size={14} /> {SHELF_OPENS[item.shelf]}
        </p>
      ) : (
        !item.affordable && (
          <p className="store-item-notice is-short">
            <CircleAlert aria-hidden="true" size={14} /> {shortBy(item, state.barya)}
          </p>
        )
      )}
      <button type="button" className="store-buy" disabled={!item.open || !item.affordable} onClick={() => buy(item.id, item.name)}>
        Buy {item.name} for {item.price} Barya
      </button>
    </>
  );

  const badges = (item: StoreShelfItem) => (
    <>
      {item.open && <span className={`store-tag is-${lookOf(item)}`}>{item.price}</span>}
      {item.owned > 0 && <span className="store-owned">×{item.owned}</span>}
      {!item.open && (
        <span className="store-lock">
          <Lock size={12} />
        </span>
      )}
    </>
  );

  const items = COUNTER.map((id) => state.items.find((i) => i.id === id)).filter((i): i is StoreShelfItem => Boolean(i));

  return (
    <section aria-labelledby="store-heading" className="store-page">
      <div className="store-head">
        <h2 id="store-heading" ref={heading} tabIndex={-1}>
          Sari-Sari Store
        </h2>
        <button type="button" onClick={onBack}>
          <ChevronLeft aria-hidden="true" size={16} /> Back to home
        </button>
      </div>

      <div className="store-layout">
        <div className="store-counter">
          <div className="store-scene">
            <img className="store-scene-art" src="/media/store/store-scene.webp" alt="" width={1600} height={1192} />
            <p className={said === thanks ? 'store-bubble is-thanks' : 'store-bubble'}>
              <span className="visually-hidden">Mascot: </span>
              {said}
            </p>
            {items.map((item) => {
              const spot = SPOTS[item.id];
              const isOpen = openId === item.id;
              const key = item.id.toLowerCase();
              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    if (el) spots.current.set(item.id, el);
                    else spots.current.delete(item.id);
                  }}
                  className={`store-spot store-spot-${key}`}
                  data-look={lookOf(item)}
                  data-open={isOpen || undefined}
                  style={{ left: `${spot.left}%`, top: `${spot.top}%`, width: `${spot.width}%` }}
                  onMouseEnter={(event: MouseEvent<HTMLDivElement>) => usable(event.currentTarget) && setOpenId(item.id)}
                  onMouseLeave={(event: MouseEvent<HTMLDivElement>) => !event.currentTarget.contains(document.activeElement) && close(item.id)}
                  onFocus={(event: FocusEvent<HTMLDivElement>) => !event.currentTarget.contains(event.relatedTarget) && setOpenId(item.id)}
                  onBlur={(event: FocusEvent<HTMLDivElement>) =>
                    !event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover') && close(item.id)
                  }
                >
                  <span className="store-spot-lift">
                    <img className="store-spot-art" src={artUrl(item.id)} alt="" />
                  </span>
                  <span aria-hidden="true">{badges(item)}</span>
                  <button
                    type="button"
                    className="store-spot-button"
                    aria-label={item.name}
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? `store-card-${key}` : undefined}
                    aria-describedby={`store-spot-${key}-state`}
                    onClick={() => setOpenId(item.id)}
                  />
                  <span id={`store-spot-${key}-state`} hidden>
                    {`${item.price} Barya. ${stateOf(item, state.barya)}. You have ${item.owned}.`}
                  </span>
                  {isOpen && (
                    <div id={`store-card-${key}`} role="group" aria-label={item.name} className="store-item-card">
                      {details(item)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Under the picture, on the page itself: what just happened (or how to buy), and a key to the signs. */}
          <div className={line ? 'store-foot is-done' : 'store-foot'}>
            <div className="store-foot-text">
              <p role="status" className="store-status">
                {line && <CircleCheck aria-hidden="true" size={16} />}
                {line}
              </p>
              {!line && <p className="store-hint">Hover, focus or click an item on the counter to see it and buy it.</p>}
            </div>
            <ul className="store-legend" aria-hidden="true">
              <li>
                <span className="store-legend-glow" /> Ready to buy
              </li>
              <li>
                <span className="store-owned">×1</span> Owned
              </li>
              <li>
                <Lock size={13} /> Locked
              </li>
            </ul>
          </div>
        </div>

        {/* One card beside the counter: the wallet, what you own, and the rules (no boxes inside it). */}
        <div className="store-ledger">
          <div className="ledger-section">
            <h3 className="ledger-kicker">Your wallet</h3>
            <p ref={balance} tabIndex={-1} className="ledger-balance">
              <Coins aria-hidden="true" size={22} /> <span className="ledger-amount">{state.barya}</span> <strong>Barya</strong>
            </p>
            <dl className="ledger-rows">
              <div>
                <dt>Earned today</dt> <dd>{`${earnedToday} of ${DAILY_BARYA_CAP}`}</dd>
              </div>
            </dl>
            {/* The home card's bar (user review, Dec 4: the two wallets alike); the words above say it. */}
            <span className="wallet-track" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (earnedToday / DAILY_BARYA_CAP) * 100)}%` }} />
            </span>
            <dl className="ledger-rows">
              <div>
                <dt>Modules cleared</dt> <dd>{`${state.modulesCleared} of ${state.moduleCount}`}</dd>
              </div>
            </dl>
          </div>
          <div className="ledger-section ledger-items">
            <h3 className="ledger-kicker">Your items</h3>
            <ul className="ledger-bag">
              {state.items.map((item) => (
                <li key={item.id} data-owned={item.owned > 0 || undefined}>
                  {/* Each item's picture beside its name (user review, Dec 4), as on the home card. */}
                  <span className="bag-name">
                    <img className="bag-art item-art" src={artUrl(item.id)} alt="" width={28} height={28} />
                    {item.name}
                  </span>{' '}
                  {item.owned > 0 ? (
                    <span className="bag-meta is-owned">
                      <span aria-hidden="true">×</span>
                      {item.owned} owned
                    </span>
                  ) : !item.open ? (
                    <span className="bag-meta">
                      <Lock aria-hidden="true" size={13} />
                      <span className="visually-hidden">Locked: opens at </span>
                      {`${modulesFor(item, state.moduleCount)} of ${state.moduleCount} modules`}
                    </span>
                  ) : (
                    <span className="bag-meta">
                      0<span className="visually-hidden"> owned</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div className="ledger-section">
            <h3 className="ledger-kicker">How it works</h3>
            <p className="store-rule">
              <strong>Barya</strong> are play coins you earn by learning; there is no real money here. Every item is used up once.
            </p>
          </div>
        </div>
      </div>

      <ul className="store-list">
        {state.items.map((item) => (
          <li key={item.id} className="store-list-item" data-look={lookOf(item)}>
            {/* The picture alone, on the card (its words say what you own and what is locked). */}
            <span className="store-list-thumb" aria-hidden="true">
              <img src={artUrl(item.id)} alt="" />
            </span>
            <div className="store-list-body">{details(item)}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
