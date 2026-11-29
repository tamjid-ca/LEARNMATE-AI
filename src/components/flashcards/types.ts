import type { FlashcardRating, SupportedLanguage } from '@/types/domain';

export interface SubjectOption {
  id: string;
  code: string;
  name: string;
  nameBn?: string;
}

export interface TopicOption {
  id: string;
  subjectId: string;
  chapterId?: string;
  code: string;
  title: string;
  titleBn?: string;
}

export interface SavedNoteOption {
  id: string;
  title: string;
}

export interface DeckSummaryItem {
  id: string;
  title: string;
  description?: string;
  collectionName?: string;
  isArchived?: boolean;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  language: SupportedLanguage;
  cardCount: number;
  dueCount: number;
  upcomingCount: number;
  masteredCount: number;
  difficultCount: number;
  totalCount?: number;
  lastReviewedAt?: string;
  updatedAt?: string;
}

export interface FlashcardItem {
  id: string;
  deckId: string;
  front: string;
  back: string;
  hint?: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
  lastReviewedAt?: string;
  lastRating?: FlashcardRating;
  masteryState: 'new' | 'learning' | 'review' | 'mastered' | 'difficult';
}

export interface QueueBreakdown {
  dueCount: number;
  upcomingCount: number;
  masteredCount: number;
  difficultCount: number;
  totalCount: number;
}

export interface ReviewLogItem {
  id: string;
  deckId?: string;
  flashcardId: string;
  rating: FlashcardRating;
  previousIntervalDays: number;
  newIntervalDays: number;
  newEaseFactor: number;
  reviewedAt: string;
  durationMs?: number;
}

export type ReviewQueueFilter = 'due' | 'upcoming' | 'mastered' | 'difficult' | 'all';

function formatIntervalDays(days: number): string {
  if (days <= 0) return '10m';
  if (days === 1) return '1d';
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  return `${months}mo`;
}

/**
 * Pure client-side preview matching computeNextSM2Schedule intervals in flashcard-service.ts.
 */
export function previewNextIntervals(card: {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}): Record<FlashcardRating, string> {
  const ef = Math.max(1.3, card.easeFactor || 2.5);
  const currentInterval = Math.max(0, card.intervalDays || 0);
  const reps = Math.max(0, card.repetitions || 0);

  const hardInterval =
    currentInterval === 0 ? 1 : Math.max(1, Math.round(currentInterval * 1.2));

  const goodReps = reps + 1;
  const goodInterval =
    goodReps === 1
      ? 1
      : goodReps === 2
        ? 6
        : Math.max(1, Math.round(currentInterval * ef));

  const easyReps = reps + 1;
  const easyInterval =
    easyReps === 1
      ? 4
      : easyReps === 2
        ? 10
        : Math.max(1, Math.round(currentInterval * ef * 1.3));

  return {
    again: '10m',
    hard: formatIntervalDays(hardInterval),
    good: formatIntervalDays(goodInterval),
    easy: formatIntervalDays(easyInterval),
  };
}
