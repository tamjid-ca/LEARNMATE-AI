import { beforeEach, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  OpenRouterCompletionRequest,
  OpenRouterCompletionResponse,
} from '../src/lib/ai/openrouter-client.ts';
import {
  LocalMemoryStorageAdapter,
  setActiveStorageAdapter,
} from '../src/lib/storage/adapter.ts';
import {
  InMemoryAIRepository,
  setActiveAIRepository,
} from '../src/modules/ai/ai-repository.ts';
import {
  InMemoryAIJobRepository,
  setActiveAIJobRepository,
} from '../src/modules/ai/harness/job-repository.ts';
import {
  InMemoryCurriculumRepository,
  setActiveCurriculumRepository,
} from '../src/modules/curriculum/curriculum-repository.ts';
import { SEED_IDS } from '../src/modules/curriculum/seed-data.ts';
import {
  InMemoryDocumentRepository,
  setActiveDocumentRepository,
} from '../src/modules/documents/document-repository.ts';
import {
  answerQuestionFromDocumentForStudent,
  deleteDocumentForStudent,
  retryDocumentIngestionForStudent,
  uploadBinaryDocumentForStudent,
} from '../src/modules/documents/document-service.ts';
import { extractReadableTextFromBuffer } from '../src/modules/documents/rag-engine.ts';
import { InMemoryQuizRepository } from '../src/modules/quizzes/quiz-repository.ts';
import {
  normalizeCorrectOptionIds,
  submitQuizAttemptForStudent,
} from '../src/modules/quizzes/quiz-service.ts';
import {
  InMemoryTutorMaterialsRepository,
  setActiveTutorMaterialsRepository,
} from '../src/modules/tutor/tutor-materials-repository.ts';

async function buildSampleDocxBuffer(heading: string, paragraph: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>
         <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${heading}</w:t></w:r></w:p>
         <w:p><w:r><w:t>${paragraph}</w:t></w:r></w:p>
       </w:body>
     </w:document>`,
  );
  return zip.generateAsync({ type: 'uint8array' });
}

describe('Phase 08 — Quiz Scoring Fix & Vercel-Compatible Binary RAG Pipeline', () => {
  let docRepo: InMemoryDocumentRepository;
  let storageAdapter: LocalMemoryStorageAdapter;
  let jobRepo: InMemoryAIJobRepository;
  let aiRepo: InMemoryAIRepository;
  let curriculumRepo: InMemoryCurriculumRepository;
  let quizRepo: InMemoryQuizRepository;
  let tutorRepo: InMemoryTutorMaterialsRepository;

  const studentA = {
    userId: '66f000000000000000000801',
    email: 'rag.a@phase08.test',
    role: 'student' as const,
  };

  const studentB = {
    userId: '66f000000000000000000802',
    email: 'rag.b@phase08.test',
    role: 'student' as const,
  };

  beforeEach(() => {
    docRepo = new InMemoryDocumentRepository();
    storageAdapter = new LocalMemoryStorageAdapter();
    jobRepo = new InMemoryAIJobRepository();
    aiRepo = new InMemoryAIRepository();
    curriculumRepo = new InMemoryCurriculumRepository();
    quizRepo = new InMemoryQuizRepository();
    tutorRepo = new InMemoryTutorMaterialsRepository();

    setActiveDocumentRepository(docRepo);
    setActiveStorageAdapter(storageAdapter);
    setActiveAIJobRepository(jobRepo);
    setActiveAIRepository(aiRepo);
    setActiveCurriculumRepository(curriculumRepo);
    setActiveTutorMaterialsRepository(tutorRepo);
  });

  it('fixes quiz scoring: selects hidden answer fields in Mongoose repo, normalizes option IDs/text, and falls back deterministically on short answers', async () => {
    // 1. Verify Mongoose repository explicitly selects select:false answer fields
    const repoSource = readFileSync(
      join(process.cwd(), 'src/modules/quizzes/quiz-repository.ts'),
      'utf8',
    );
    expect(repoSource).toContain("+correctOptionIds +expectedShortAnswerRubric +explanation");

    // 2. Canonical option ID/text normalization
    const sampleOpts = [
      { id: 'A', text: 'Newton (N)' },
      { id: 'B', text: 'Joule (J)' },
    ];
    expect(normalizeCorrectOptionIds(sampleOpts, ['a'])).toEqual(['A']);
    expect(normalizeCorrectOptionIds(sampleOpts, ['Joule (J)'])).toEqual(['B']);

    // 3. Case-insensitive objective scoring & deterministic short-answer fallback when AI grader errors
    const quiz = await quizRepo.createQuiz({
      userId: studentA.userId,
      title: 'Work & Units Diagnostic',
      mode: 'practice',
      subjectId: SEED_IDS.subjects.hscPhysics,
      topicIds: [SEED_IDS.topics.newtonsLaws],
      difficulty: 'medium',
      questionTypes: ['single_mcq', 'short_answer'],
      questionCount: 2,
      negativeMarkingFactor: 0,
      feedbackTiming: 'after_submission',
      language: 'en',
      modelId: 'openrouter/free',
    });

    const [q1, q2] = await quizRepo.createQuestionsBulk([
      {
        quizId: quiz.id,
        userId: studentA.userId,
        topicId: SEED_IDS.topics.newtonsLaws,
        order: 1,
        questionType: 'single_mcq',
        difficulty: 'easy',
        promptText: 'SI unit of force?',
        options: sampleOpts,
        correctOptionIds: ['A'],
        explanation: 'Force uses Newton.',
        points: 2,
      },
      {
        quizId: quiz.id,
        userId: studentA.userId,
        topicId: SEED_IDS.topics.newtonsLaws,
        order: 2,
        questionType: 'short_answer',
        difficulty: 'medium',
        promptText: 'State Newton second law.',
        options: [],
        correctOptionIds: [],
        expectedShortAnswerRubric: 'Force equals mass times acceleration vector.',
        explanation: 'F = ma relates net force, mass, and acceleration.',
        points: 2,
      },
    ]);

    const attempt = await quizRepo.createAttempt({
      quizId: quiz.id,
      userId: studentA.userId,
      status: 'in_progress',
      startedAt: new Date(),
      responses: [],
      totalPointsPossible: 4,
      scoreEarned: 0,
      accuracyPercent: 0,
      weakTopicIds: [],
      recommendedTopicIds: [],
    });

    const failingShortAnswerTransport = async () => {
      throw new Error('Transient upstream outage');
    };

    const graded = await submitQuizAttemptForStudent(
      studentA,
      attempt.id,
      {
        responses: [
          { questionId: q1!.id, selectedOptionIds: ['a'] },
          {
            questionId: q2!.id,
            shortAnswerText: 'Net force equals mass multiplied by acceleration.',
          },
        ],
      },
      quizRepo,
      curriculumRepo,
      tutorRepo,
      aiRepo,
      failingShortAnswerTransport,
    );

    expect(graded.attempt.responses[0]?.isCorrect).toBe(true);
    expect(graded.attempt.responses[0]?.pointsAwarded).toBe(2);
    expect(graded.attempt.responses[1]?.isCorrect).toBe(true);
    expect(graded.attempt.responses[1]?.aiEvaluationFeedback).toContain('Rubric Fallback');
    expect(graded.attempt.accuracyPercent).toBeGreaterThanOrEqual(80);
  });

  it('extracts binary DOCX ZIP XML cleanly and fails explicitly on corrupted PDF/DOCX buffers', async () => {
    const docxBytes = await buildSampleDocxBuffer(
      '1. Wave Optics',
      'Constructive interference occurs when path difference equals an integer multiple of wavelength.',
    );

    const extracted = await extractReadableTextFromBuffer('docx', docxBytes);
    expect(extracted.text).toContain('# 1. Wave Optics');
    expect(extracted.text).toContain('Constructive interference occurs');

    await expect(
      extractReadableTextFromBuffer('pdf', new Uint8Array([1, 2, 3, 4])),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      extractReadableTextFromBuffer('docx', new Uint8Array([9, 8, 7, 6])),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('processes binary upload via durable aiJobs, detects SHA-256 duplicates, retrieves multi-doc RAG citations, isolates users, and deletes storage objects', async () => {
    const docxA = await buildSampleDocxBuffer(
      'Electrostatics Summary',
      'Coulomb law magnitude F = k * q1 * q2 / r^2 governs point charge attraction.',
    );
    const docxB = await buildSampleDocxBuffer(
      'Capacitance Formulae',
      'Parallel plate capacitance C = epsilon_0 * A / d stores electrostatic energy U = 0.5 * C * V^2.',
    );

    const upload1 = await uploadBinaryDocumentForStudent(
      studentA,
      {
        title: 'Electrostatics Handout',
        originalFilename: 'electrostatics.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        byteSize: docxA.byteLength,
      },
      docxA,
      { docRepo, curriculumRepo, storageAdapter, jobRepo },
    );

    expect(upload1.document.processingStatus).toBe('ready');
    expect(upload1.document.contentSha256).toHaveLength(64);
    expect(upload1.isDuplicate).toBe(false);
    expect(upload1.retrievalMode).toBe('keyword');
    expect(upload1.chunks.length).toBeGreaterThanOrEqual(1);

    const jobRecord = await jobRepo.findById(upload1.jobId!);
    expect(jobRecord?.status).toBe('completed');
    expect(jobRecord?.jobType).toBe('document_ingestion');

    // Duplicate upload detection via identical SHA-256
    const uploadDup = await uploadBinaryDocumentForStudent(
      studentA,
      {
        title: 'Electrostatics Copy',
        originalFilename: 'electrostatics-copy.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        byteSize: docxA.byteLength,
      },
      docxA,
      { docRepo, curriculumRepo, storageAdapter, jobRepo },
    );
    expect(uploadDup.isDuplicate).toBe(true);
    expect(uploadDup.duplicateOfDocumentId).toBe(upload1.document.id);

    // Second distinct document for multi-doc Q&A
    const upload2 = await uploadBinaryDocumentForStudent(
      studentA,
      {
        title: 'Capacitors Handout',
        originalFilename: 'capacitors.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        byteSize: docxB.byteLength,
      },
      docxB,
      { docRepo, curriculumRepo, storageAdapter, jobRepo },
    );

    const mockQaTransport = async (
      req: OpenRouterCompletionRequest,
    ): Promise<OpenRouterCompletionResponse> => {
      const prompt = req.messages.map((m) => m.content).join('\n');
      expect(prompt).toContain('Coulomb law magnitude');
      expect(prompt).toContain('Parallel plate capacitance');
      return {
        content: 'Coulomb law defines point force while parallel-plate capacitance scales with plate area.',
        modelId: 'openrouter/free',
        promptTokens: 150,
        completionTokens: 45,
        totalTokens: 195,
      };
    };

    const qaRes = await answerQuestionFromDocumentForStudent(
      studentA,
      upload1.document.id,
      {
        action: 'qa',
        question: 'Compare Coulomb law force and parallel plate capacitance formula.',
        documentIds: [upload1.document.id, upload2.document.id],
        topK: 4,
      },
      docRepo,
      aiRepo,
      mockQaTransport,
    );

    expect(qaRes.citations.length).toBeGreaterThanOrEqual(2);
    expect(qaRes.retrievalMode).toBe('keyword');

    // Cross-user isolation
    await expect(
      answerQuestionFromDocumentForStudent(
        studentB,
        upload1.document.id,
        { action: 'qa', question: 'What is Coulomb law?' },
        docRepo,
        aiRepo,
        mockQaTransport,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Failed document retry recovery
    const failedDoc = await docRepo.createMaterial({
      userId: studentA.userId,
      title: 'Retryable Notes',
      originalFilename: 'retry.docx',
      format: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      byteSize: docxB.byteLength,
      storageProvider: 'local_disk',
      storageKey: 'users/a/docs/retry-key.docx',
      processingStatus: 'failed',
      extractionStatus: 'failed',
      chunkingStatus: 'failed',
      chunkCount: 0,
      retryCount: 1,
      errorMessage: 'Simulated previous transient failure',
    });
    storageAdapter.seedObject('users/a/docs/retry-key.docx', docxB);

    const retried = await retryDocumentIngestionForStudent(studentA, failedDoc.id, {
      docRepo,
      storageAdapter,
    });
    expect(retried.document.processingStatus).toBe('ready');
    expect(retried.chunks.length).toBeGreaterThanOrEqual(1);

    // Delete cleans up both DB chunks & storage object
    const deleted = await deleteDocumentForStudent(
      studentA,
      upload1.document.id,
      docRepo,
      storageAdapter,
    );
    expect(deleted.deleted).toBe(true);
    await expect(storageAdapter.getObjectBytes(upload1.document.storageKey)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
