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
  createCustomExaminationForStudent,
  createCustomSubjectForStudent,
  createCustomTopicForStudent,
} from '../src/modules/curriculum/custom-education-service.ts';
import { SEED_IDS } from '../src/modules/curriculum/seed-data.ts';
import {
  InMemoryFlashcardRepository,
  setActiveFlashcardRepository,
} from '../src/modules/flashcards/flashcard-repository.ts';
import { InMemoryStudyPlanRepository } from '../src/modules/planner/planner-repository.ts';
import {
  createManualStudyTaskForStudent,
  createStudyPlanForStudent,
  deleteStudyTaskForStudent,
  updateOrRecalculateStudyPlanForStudent,
  updateStudyTaskForStudent,
} from '../src/modules/planner/planner-service.ts';
import {
  InMemoryQuizRepository,
  setActiveQuizRepository,
} from '../src/modules/quizzes/quiz-repository.ts';

describe('Phase 07 — Study Planner Wizard, Commitments Feasibility & Custom Exams Gate', () => {
  let plannerRepo: InMemoryStudyPlanRepository;
  let curriculumRepo: InMemoryCurriculumRepository;
  let quizRepo: InMemoryQuizRepository;
  let flashcardRepo: InMemoryFlashcardRepository;
  let aiRepo: InMemoryAIRepository;

  const studentA = {
    userId: '66f000000000000000000701',
    email: 'planner.a@phase07.test',
    role: 'student' as const,
  };

  const studentB = {
    userId: '66f000000000000000000702',
    email: 'planner.b@phase07.test',
    role: 'student' as const,
  };

  const mockTransport = async (
    req: OpenRouterCompletionRequest,
  ): Promise<OpenRouterCompletionResponse> => ({
    modelId: req.model,
    content: JSON.stringify({
      aiSummary: 'Custom examination roadmap aligned with blocked commitment days.',
      priorityTopicCodes: ['ALG-01'],
      studyTips: ['Work through derivations before timed practice blocks.'],
    }),
    promptTokens: 100,
    completionTokens: 70,
    totalTokens: 170,
  });

  beforeEach(() => {
    plannerRepo = new InMemoryStudyPlanRepository();
    curriculumRepo = new InMemoryCurriculumRepository();
    quizRepo = new InMemoryQuizRepository();
    flashcardRepo = new InMemoryFlashcardRepository();
    aiRepo = new InMemoryAIRepository();

    setActiveCurriculumRepository(curriculumRepo);
    setActiveQuizRepository(quizRepo);
    setActiveFlashcardRepository(flashcardRepo);
    setActiveAIRepository(aiRepo);
  });

  it('generates a custom exam + custom subject/chapter roadmap and subtracts commitments from net capacity', async () => {
    const customSys = await createCustomEducationSystemForStudent(
      studentA,
      { name: 'My University Term', educationType: 'university', preferredLanguage: 'en' },
      curriculumRepo,
    );

    const customSubj = await createCustomSubjectForStudent(
      studentA,
      { educationSystemId: customSys.system.id, code: 'ALG101', name: 'Abstract Algebra' },
      curriculumRepo,
    );

    const ch1 = await createCustomChapterForStudent(
      studentA,
      { subjectId: customSubj.subject.id, chapterNumber: 1, title: 'Groups' },
      curriculumRepo,
    );
    const ch2 = await createCustomChapterForStudent(
      studentA,
      { subjectId: customSubj.subject.id, chapterNumber: 2, title: 'Rings' },
      curriculumRepo,
    );

    await createCustomTopicForStudent(
      studentA,
      { subjectId: customSubj.subject.id, chapterId: ch1.chapter.id, code: 'GRP-1', title: 'Subgroups & Cosets' },
      curriculumRepo,
    );
    await createCustomTopicForStudent(
      studentA,
      { subjectId: customSubj.subject.id, chapterId: ch2.chapter.id, code: 'RNG-1', title: 'Ideals & Factor Rings' },
      curriculumRepo,
    );

    const customExam = await createCustomExaminationForStudent(
      studentA,
      {
        educationSystemId: customSys.system.id,
        name: 'Semester Final 2026',
        examDate: '2026-07-10',
        subjectIds: [customSubj.subject.id],
      },
      curriculumRepo,
    );

    const result = await createStudyPlanForStudent(
      studentA,
      {
        title: 'Abstract Algebra Midterm Focus',
        goalType: 'custom_exam',
        targetExaminationId: customExam.examination.id,
        startDate: '2026-07-01',
        targetDate: '2026-07-10',
        subjectIds: [customSubj.subject.id],
        chapterIds: [ch1.chapter.id],
        dailyStudyMinutes: 120,
        dailySessionCount: 3,
        revisionPreference: 'intensive',
        availableDaysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        commitments: [{ dateKey: '2026-07-02', blockedMinutes: 120, label: 'Lab Practical' }],
        language: 'en',
      },
      {
        plannerRepo,
        curriculumRepo,
        quizRepo,
        flashcardRepo,
        aiOptions: { repository: aiRepo, fetchImpl: mockTransport },
      },
    );

    expect(result.plan.goalType).toBe('custom_exam');
    expect(result.plan.revisionPreference).toBe('intensive');
    expect(result.plan.dailySessionCount).toBe(3);
    expect(result.plan.chapterIds).toEqual([ch1.chapter.id]);
    expect(result.plan.commitments).toHaveLength(1);
    // 10 days * 120 = 1200 minus 120 blocked = 1080 net available mins
    expect(result.feasibility.totalAvailableMinutes).toBe(1080);
    // Only ch1 topic included, ch2 topic excluded
    expect(result.tasks.some((t) => t.title.includes('Subgroups & Cosets'))).toBe(true);
    expect(result.tasks.some((t) => t.title.includes('Ideals & Factor Rings'))).toBe(false);
    // Blocked day 2026-07-02 has zero capacity allocated before overflowing
    expect(result.tasks.filter((t) => t.scheduledDateKey === '2026-07-02')).toHaveLength(0);
  });

  it('rejects overloaded study plans when enforceCapacityFeasibility is enabled', async () => {
    await expect(
      createStudyPlanForStudent(
        studentA,
        {
          title: 'Impossible 1-Day Cram',
          goalType: 'standard_exam',
          startDate: '2026-07-01',
          targetDate: '2026-07-01',
          subjectIds: [SEED_IDS.subjects.hscPhysics],
          dailyStudyMinutes: 30,
          availableDaysOfWeek: [3],
          enforceCapacityFeasibility: true,
        },
        {
          plannerRepo,
          curriculumRepo,
          quizRepo,
          flashcardRepo,
          aiOptions: { repository: aiRepo, fetchImpl: mockTransport },
        },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('preserves completed tasks on smart reschedule, supports manual task CRUD, and enforces 403 ownership', async () => {
    const plan = await createStudyPlanForStudent(
      studentA,
      {
        title: 'Physics Revision Track',
        startDate: '2026-07-01',
        targetDate: '2026-07-14',
        subjectIds: [SEED_IDS.subjects.hscPhysics],
        dailyStudyMinutes: 120,
      },
      {
        plannerRepo,
        curriculumRepo,
        quizRepo,
        flashcardRepo,
        aiOptions: { repository: aiRepo, fetchImpl: mockTransport },
      },
    );

    const firstTask = plan.tasks[0]!;
    await updateStudyTaskForStudent(
      studentA,
      firstTask.id,
      { status: 'completed' },
      { plannerRepo, curriculumRepo, quizRepo, flashcardRepo },
    );

    const rescheduled = await updateOrRecalculateStudyPlanForStudent(
      studentA,
      plan.plan.id,
      {
        action: 'reschedule_missed',
        referenceDate: '2026-07-05',
      },
      { plannerRepo, curriculumRepo, quizRepo, flashcardRepo },
    );
    const preserved = rescheduled.tasks.find((t) => t.id === firstTask.id);
    expect(preserved?.status).toBe('completed');

    // Manual task CRUD + 403 isolation
    const manual = await createManualStudyTaskForStudent(
      studentA,
      plan.plan.id,
      {
        title: 'Custom Problem Drill',
        scheduledDate: '2026-07-06',
        durationMinutes: 45,
      },
      { plannerRepo },
    );
    expect(manual.task.isManuallyEdited).toBe(true);

    await expect(
      updateStudyTaskForStudent(studentB, manual.task.id, { status: 'completed' }, { plannerRepo }),
    ).rejects.toMatchObject({ statusCode: 403 });

    const del = await deleteStudyTaskForStudent(studentA, manual.task.id, { plannerRepo });
    expect(del.deleted).toBe(true);
  });
});
