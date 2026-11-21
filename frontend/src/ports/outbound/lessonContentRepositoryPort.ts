/** Driven port: supplies raw, not-yet-validated lesson content (situational prompts, bonus spelling words). */
export interface LessonContentRepositoryPort {
  readRawLessonContent(): unknown;
}
