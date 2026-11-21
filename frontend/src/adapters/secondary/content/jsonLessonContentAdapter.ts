import type { LessonContentRepositoryPort } from '../../../ports/outbound/lessonContentRepositoryPort';
import promptsJson from '../../../content/prompts.json';

export function createJsonLessonContentRepository(): LessonContentRepositoryPort {
  return { readRawLessonContent: () => promptsJson };
}
