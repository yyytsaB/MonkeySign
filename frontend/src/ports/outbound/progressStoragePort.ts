import type { ProgressState } from '../../domain/progress/progress';

/** Driven port: the one saved progress record on this device (no PII). */
export interface ProgressStoragePort {
  /** The stored record as found (parsed JSON), or null when there is none or it cannot be read. */
  read(): unknown;
  /** Saves the record; false when this browser cannot save (private mode, full or blocked storage). */
  write(state: ProgressState): boolean;
  clear(): void;
}
