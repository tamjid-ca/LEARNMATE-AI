import { beforeEach, describe, expect, it } from 'vitest';
import type {
  OpenRouterCompletionRequest,
  OpenRouterCompletionResponse,
} from '../src/lib/ai/openrouter-client.ts';
import {
  InMemoryAIRepository,
  setActiveAIRepository,
} from '../src/modules/ai/ai-repository.ts';
import {
  InMemoryCurriculumRepository,
  setActiveCurriculumRepository,
} from '../src/modules/curriculum/curriculum-repository.ts';
import {
  createCustomChapterForStudent,
  createCustomEducationSystemForStudent,
  createCustomSubjectForStudent,
  createCustomTopicForStudent,
} from '../src/modules/curriculum/custom-education-service.ts';
import {
  InMemoryFlashcardRepository,
  setActiveFlashcardRepository,
} from '../src/modules/flashcards/flashcard-repository.ts';
import {
  computeNextSM2Schedule,
  createManualDeckForStudent,
  duplicateDeckForStudent,
  generateAIFlashcardsForStudent,
  listDecksForStudent,
  submitCardReviewForStudent,
  updateDeckForStudent,
} from '../src/modules/flashcards/flashcard-service.ts';
import {
  InMemoryTutorMaterialsRepository,
  setActiveTutorMaterialsRepository,
} from '../src/modules/tutor/tutor-materials-repository.ts';

describe('Phase 06 — Flashcards Studio, Collections, Duplication & Duration Gate', () => {
  let flashcardRepo: InMemoryFlashcardRepository;
  let curriculumRepo: InMemoryCurriculumRepository;
  let tutorRepo: InMemoryTutorMaterialsRepository;
  let aiRepo: InMemoryAIRepository;

  const studentA = {
    userId: '66f000000000000000000601',
    email: 'flash.a@phase06.test',
    role: 'student' as const,
  };

  const studentB = {
    userId: '66f000000000000000000602',
    email: 'flash.b@phase06.test',
    role: 'student' as const,
  };

  beforeEach(() => {
    flashcardRepo = new InMemoryFlashcardRepository();
    curriculumRepo = new InMemoryCurriculumRepository();
    tutorRepo = new InMemoryTutorMaterialsRepository();
    aiRepo = new InMemoryAIRepository();

    setActiveFlashcardRepository(flashcardRepo);
    setActiveCurriculumRepository(curriculumRepo);
    setActiveTutorMaterialsRepository(tutorRepo);
    setActiveAIRepository(aiRepo);
  });

  it('preserves deterministic SM-2 scheduling and records measured card view durationMs', async () => {
    const manual = await createManualDeckForStudent(
      studentA,
      {
        mode: 'manual',
        title: 'Kinematics Core Definitions',
        collectionName: 'HSC Midterm Prep',
        language: 'en',
        cards: [
          {
            front: 'Define instantaneous velocity',
            back: 'Time derivative of displacement: v = ds/dt',
            hint: 'Think calculus slope',
          },
        ],
      },
      flashcardRepo,
      curriculumRepo,
    );

    expect(manual.deck.collectionName).toBe('HSC Midterm Prep');
    const card = manual.cards[0]!;
    const reviewTime = new Date('2026-06-01T10:00:00.000Z');
    const review = await submitCardReviewForStudent(
      studentA,
      {
        flashcardId: card.id,
        rating: 'good',
        durationMs: 7350,
      },
      flashcardRepo,
      reviewTime,
    );

    const expected = computeNextSM2Schedule({
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      rating: 'good',
      now: reviewTime,
    });
    expect(review.card.intervalDays).toBe(expected.intervalDays);
    expect(review.reviewLog.durationMs).toBe(7350);

    const summary = await listDecksForStudent(studentA, flashcardRepo, reviewTime);
    expect(summary.decks[0]?.lastReviewedAt?.toISOString()).toBe(reviewTime.toISOString());
  });

  it('updates deck collection metadata, duplicates decks with SM-2 reset, and enforces ownership', async () => {
    const created = await createManualDeckForStudent(
      studentA,
      {
        mode: 'manual',
        title: 'Cell Biology Basics',
        collectionName: 'Biology Term 1',
        language: 'en',
        cards: [{ front: 'Powerhouse of the cell?', back: 'Mitochondria' }],
      },
      flashcardRepo,
      curriculumRepo,
    );

    // Advance card progress first
    await submitCardReviewForStudent(
      studentA,
      { flashcardId: created.cards[0]!.id, rating: 'easy', durationMs: 2100 },
      flashcardRepo,
    );

    const updated = await updateDeckForStudent(
      studentA,
      created.deck.id,
      { collectionName: 'Final Revision Pack', title: 'Cell Biology Intensive' },
      flashcardRepo,
      curriculumRepo,
    );
    expect(updated.deck.collectionName).toBe('Final Revision Pack');
    expect(updated.deck.title).toBe('Cell Biology Intensive');

    // Non-owner cannot duplicate or edit
    await expect(
      duplicateDeckForStudent(studentB, created.deck.id, {}, flashcardRepo),
    ).rejects.toMatchObject({ statusCode: 403 });

    const dup = await duplicateDeckForStudent(
      studentA,
      created.deck.id,
      { resetProgress: true },
      flashcardRepo,
    );
    expect(dup.deck.id).not.toBe(created.deck.id);
    expect(dup.deck.title).toBe('Cell Biology Intensive (Copy)');
    expect(dup.deck.collectionName).toBe('Final Revision Pack');
    expect(dup.cards).toHaveLength(1);
    expect(dup.cards[0]?.masteryState).toBe('new');
    expect(dup.cards[0]?.repetitions).toBe(0);
    expect(dup.cards[0]?.intervalDays).toBe(0);
  });

  it('generates AI flashcards via AIHarnessManager for a custom user subject and topic', async () => {
    const customSystem = await createCustomEducationSystemForStudent(
      studentA,
      {
        name: 'Personal Linear Algebra Track',
        educationType: 'university',
        preferredLanguage: 'en',
      },
      curriculumRepo,
    );

    const customSubject = await createCustomSubjectForStudent(
      studentA,
      {
        educationSystemId: customSystem.system.id,
        code: 'AI101',
        name: 'Applied Linear Algebra',
      },
      curriculumRepo,
    );

    const customChapter = await createCustomChapterForStudent(
      studentA,
      {
        subjectId: customSubject.subject.id,
        chapterNumber: 1,
        title: 'Matrix Decompositions',
      },
      curriculumRepo,
    );

    const customTopic = await createCustomTopicForStudent(
      studentA,
      {
        subjectId: customSubject.subject.id,
        chapterId: customChapter.chapter.id,
        code: 'EIG1',
        title: 'Eigenvalues & Eigenvectors',
      },
      curriculumRepo,
    );

    const capturedPrompts: string[] = [];
    const mockTransport = async (
      req: OpenRouterCompletionRequest,
    ): Promise<OpenRouterCompletionResponse> => {
      capturedPrompts.push(req.messages.map((m) => m.content).join('\n'));
      return {
        content: JSON.stringify({
          title: 'Eigenvalue Mastery Deck',
          cards: [
            {
              front: 'What condition defines an eigenvalue λ of matrix A?',
              back: 'det(A - λI) = 0 with a non-zero eigenvector v satisfying Av = λv.',
              hint: 'Characteristic polynomial',
            },
            {
              front: 'Sum of eigenvalues equals what matrix invariant?',
              back: 'The trace of matrix A (sum of main diagonal entries).',
            },
          ],
        }),
        modelId: 'openrouter/free',
        promptTokens: 120,
        completionTokens: 90,
        totalTokens: 210,
      };
    };

    const generated = await generateAIFlashcardsForStudent(
      studentA,
      {
        mode: 'ai',
        subjectId: customSubject.subject.id,
        topicId: customTopic.topic.id,
        collectionName: 'University Math',
        cardCount: 2,
        language: 'en',
      },
      flashcardRepo,
      curriculumRepo,
      tutorRepo,
      aiRepo,
      mockTransport,
    );

    expect(generated.deck.title).toBe('Eigenvalue Mastery Deck');
    expect(generated.deck.collectionName).toBe('University Math');
    expect(generated.cards).toHaveLength(2);
    expect(capturedPrompts[0]).toContain('Applied Linear Algebra');
    expect(capturedPrompts[0]).toContain('Eigenvalues & Eigenvectors');
  });
});
