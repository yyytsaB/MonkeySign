import type { ProgressStoragePort } from '../../../ports/outbound/progressStoragePort';

const KEY = 'handson.progress';

// Like the theme and tone: storage can be disabled, full, or throw on access (private mode, school lockdowns).
// A failed read starts fresh; a failed write keeps progress for this session only.
export function createLocalStorageProgressAdapter(): ProgressStoragePort {
  return {
    read() {
      try {
        const raw = window.localStorage.getItem(KEY);
        return raw === null ? null : (JSON.parse(raw) as unknown);
      } catch {
        return null;
      }
    },
    write(state) {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(state));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      try {
        window.localStorage.removeItem(KEY);
      } catch {
        // Nothing was saved to remove.
      }
    },
  };
}
