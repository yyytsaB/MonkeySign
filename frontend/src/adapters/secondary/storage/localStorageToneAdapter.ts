import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { ToneStoragePort } from '../../../ports/outbound/toneStoragePort';

const KEY = 'handson.tone';

// Like the theme: storage can be disabled, full, or throw on access (private mode, school lockdowns).
// A failed read means the default Pinoy tone; a failed write keeps the in-session choice.
export function createLocalStorageToneAdapter(): ToneStoragePort {
  return {
    readTone(): MascotTone {
      try {
        return window.localStorage.getItem(KEY) === 'CLASSROOM' ? 'CLASSROOM' : 'PINOY';
      } catch {
        return 'PINOY';
      }
    },
    writeTone(tone) {
      try {
        window.localStorage.setItem(KEY, tone);
      } catch {
        // The choice simply isn't remembered.
      }
    },
  };
}
