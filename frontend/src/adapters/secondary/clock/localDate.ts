import type { LocalDate } from '../../../domain/progress/progress';

/** The device's local calendar date ('YYYY-MM-DD'): a streak day ends at local midnight (user decision, Nov 23). */
export const toLocalDate = (d: Date): LocalDate =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
