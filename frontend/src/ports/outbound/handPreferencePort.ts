import type { HandednessMode } from '../../domain/content/catalog.types';

/** Driven port: the hand the learner signs with, remembered on this device only (one non-PII setting, like the theme). */
export interface HandPreferencePort {
  readHand(): HandednessMode;
  writeHand(hand: HandednessMode): void;
}
