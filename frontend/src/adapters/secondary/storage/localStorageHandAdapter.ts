import type { HandednessMode } from '../../../domain/content/catalog.types';
import type { HandPreferencePort } from '../../../ports/outbound/handPreferencePort';

const KEY = 'handson.hand';

// Like the theme: storage can be disabled, full, or throw on access (private mode, school lockdowns). The choice is
// then kept for this visit only; the right hand is the default.
export function createLocalStorageHandAdapter(): HandPreferencePort {
  let visit: HandednessMode = 'RIGHT';
  return {
    readHand() {
      try {
        const stored = window.localStorage.getItem(KEY);
        return stored === 'LEFT' || stored === 'RIGHT' ? stored : visit;
      } catch {
        return visit;
      }
    },
    writeHand(hand) {
      visit = hand;
      try {
        window.localStorage.setItem(KEY, hand);
      } catch {
        // The choice is kept for this visit only.
      }
    },
  };
}
