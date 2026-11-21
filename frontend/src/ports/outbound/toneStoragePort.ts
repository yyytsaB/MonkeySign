import type { MascotTone } from '../../domain/lesson/mascotLines';

/** Driven port: remembers whether Classroom Mode is on, on this device only (one non-PII setting). */
export interface ToneStoragePort {
  readTone(): MascotTone;
  writeTone(tone: MascotTone): void;
}
