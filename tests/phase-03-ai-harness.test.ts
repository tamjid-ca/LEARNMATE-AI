import { beforeEach, describe, expect, it } from 'vitest';
import type {
  OpenRouterCompletionRequest,
  OpenRouterCompletionResponse,
} from '../src/lib/ai/openrouter-client.ts';
import { getAllCompiledModelSpecs, getCompiledModelSpec } from '../src/models/index.ts';
import { InMemoryAIRepository } from '../src/modules/ai/ai-repository.ts';
import { createAIHarnessManager } from '../src/modules/ai/harness/harness-manager.ts';
import { InMemoryHarnessSettingsRepository } from '../src/modules/ai/harness/harness-settings-repository.ts';
import { InMemoryAIJobRepository } from '../src/modules/ai/harness/job-repository.ts';
import {
  cancelAIJobForUser,
  claimAndProcessJob,
  enqueueAIJobForUser,
  getAIJobForUser,
  processDueJobs,
  registerAIJobHandler,
  retryAIJobForUser,
} from '../src/modules/ai/harness/job-worker.ts';
import {
  getPermittedModelsForUser,
  resolveModelChain,
} from '../src/modules/ai/harness/model-router.ts';
import {
  HARNESS_TASK_POLICIES,
  resolveEffectiveTools,
} from '../src/modules/ai/harness/task-router.ts';
import { createDefaultToolRegistry } from '../src/modules/ai/harness/tool-registry.ts';
import { InMemoryAnalyticsRepository } from '../src/modules/analytics/analytics-repository.ts';
import { InMemoryCurriculumRepository } from '../src/modules/curriculum/curriculum-repository.ts';
import { InMemoryDocumentRepository } from '../src/modules/documents/document-repository.ts';
import { InMemoryStudyPlanRepository } from '../src/modules/planner/planner-repository.ts';
import { AI_TASK_TYPES, COLLECTION_NAMES } from '../src/types/domain.ts';

describe('Phase 03 — Centralized Agentic AI Harness & Durable Worker Infrastructure', () => {
  let aiRepo: InMemoryAIRepository;
  let harnessSettingsRepo: InMemoryHarnessSettingsRepository;
  let jobRepo: InMemoryAIJobRepository;
  let curriculumRepo: InMemoryCurriculumRepository;
  let docRepo: InMemoryDocumentRepository;
  let plannerRepo: InMemoryStudyPlanRepository;
  let analyticsRepo: InMemoryAnalyticsRepository;

  const studentA = {
    userId: '66f00000000000000000f101',
    email: 'harness.a@example.com',
    role: 'student' as const,
  };
  const studentB = {
    userId: '66f00000000000000000f102',
    email: 'harness.b@example.com',
    role: 'student' as const,
  };

  beforeEach(() => {
    aiRepo = new InMemoryAIRepository();
    harnessSettingsRepo = new InMemoryHarnessSettingsRepository();
    jobRepo = new InMemoryAIJobRepository();
    curriculumRepo = new InMemoryCurriculumRepository();
    docRepo = new InMemoryDocumentRepository();
    plannerRepo = new InMemoryStudyPlanRepository();
    analyticsRepo = new InMemoryAnalyticsRepository();
    registerAIJobHandler('document_ingestion', null);
  });

  it('registers userHarnessSettings, aiJobs, and extended aiUsageLogs in schema registry cleanly', () => {
    expect(COLLECTION_NAMES).toContain('userHarnessSettings');
    expect(COLLECTION_NAMES).toContain('aiJobs');
    expect(COLLECTION_NAMES.length).toBe(30);

    const specs = getAllCompiledModelSpecs();
    expect(specs.length).toBe(COLLECTION_NAMES.length);

    const settingsSpec = getCompiledModelSpec('userHarnessSettings');
    expect(settingsSpec.ownershipScope).toBe('user');
    expect(settingsSpec.ownerField).toBe('userId');

    const jobsSpec = getCompiledModelSpec('aiJobs');
    expect(jobsSpec.ownershipScope).toBe('user');
    expect(jobsSpec.indexes.some((idx) => 'idempotencyKey' in idx.fields && idx.unique)).toBe(true);

    const usageSpec = getCompiledModelSpec('aiUsageLogs');
    expect(usageSpec.blueprint.fields.toolsInvoked?.type).toBe('StringArray');
    expect(usageSpec.blueprint.fields.jobId?.ref).toBe('aiJobs');
  });

  it('enforces task policies, tool allowlists, user toggles, and admin disabledTools', () => {
    for (const taskType of AI_TASK_TYPES) {
      expect(HARNESS_TASK_POLICIES[taskType]).toBeDefined();
    }

    expect(HARNESS_TASK_POLICIES.quiz_evaluation.allowedTools).toEqual([]);

    const defaultTutorTools = resolveEffectiveTools({
      taskType: 'tutor',
      userPreferences: { enableWebSearch: false, useUploadedDocs: true },
    });
    expect(defaultTutorTools).toContain('lookup_curriculum');
    expect(defaultTutorTools).toContain('search_uploaded_documents');
    expect(defaultTutorTools).not.toContain('web_search');
    expect(defaultTutorTools).not.toContain('fetch_webpage');

    const researchTools = resolveEffectiveTools({
      taskType: 'tutor',
      userPreferences: { enableWebSearch: true, useUploadedDocs: false },
      platformConfig: { disabledTools: ['study_plan_context'] },
    });
    expect(researchTools).toContain('web_search');
    expect(researchTools).toContain('fetch_webpage');
    expect(researchTools).not.toContain('search_uploaded_documents');
    expect(researchTools).not.toContain('study_plan_context');
  });

  it('routes models by capability and blocks unpermitted student model overrides', async () => {
    await aiRepo.updatePlatformConfig({
      defaultModel: 'openrouter/free',
      fallbackModels: ['google/gemini-2.0-flash-exp:free'],
      allowedUserModels: ['openrouter/free', 'google/gemini-2.0-flash-exp:free'],
      allowUserModelOverride: true,
    });

    const config = await aiRepo.getPlatformConfig();
    expect(getPermittedModelsForUser(config).map((m) => m.modelId)).toEqual([
      'openrouter/free',
      'google/gemini-2.0-flash-exp:free',
    ]);

    // When requireTools=true, tool-capable gemini ranks ahead of openrouter/free
    const toolChain = resolveModelChain({
      taskType: 'tutor',
      platformConfig: config,
      requireTools: true,
    });
    expect(toolChain.candidates[0]).toBe('google/gemini-2.0-flash-exp:free');
    expect(toolChain.usesPromptToolFallback).toBe(false);

    // Unpermitted custom model override cannot bypass admin allowlist
    const blocked = resolveModelChain({
      taskType: 'tutor',
      platformConfig: config,
      userPreferredModelId: 'anthropic/claude-3.5-haiku',
    });
    expect(blocked.acceptedUserOverride).toBe(false);
    expect(blocked.userOverrideBlockedReason).toBeTruthy();
    expect(blocked.candidates).not.toContain('anthropic/claude-3.5-haiku');
  });

  it('persists per-user harness settings, prevents cross-user subject theft, and injects personalization safely', async () => {
    await aiRepo.updatePlatformConfig({
      allowedUserModels: ['openrouter/free', 'meta-llama/llama-3.3-70b-instruct:free'],
      dailyRequestLimitPerStudent: 2,
      enableResponseCaching: false,
    });

    const customSys = await curriculumRepo.createEducationSystem({
      code: 'SYS-PRIV-A',
      name: 'Private Track A',
      country: 'BD',
      scope: 'custom',
      ownerUserId: studentA.userId,
      isArchived: false,
      isActive: true,
      supportedLanguages: ['en'],
    });
    const privateSubjectA = await curriculumRepo.createSubject({
      educationSystemId: customSys.id,
      examinationIds: [],
      code: 'SUB-PRIV-A',
      name: 'Private Astrophysics',
      order: 1,
      scope: 'custom',
      ownerUserId: studentA.userId,
      isArchived: false,
      isActive: true,
    });

    const harness = createAIHarnessManager({
      aiRepo,
      harnessSettingsRepo,
      curriculumRepo,
      transport: async (req: OpenRouterCompletionRequest): Promise<OpenRouterCompletionResponse> => {
        expect(req.messages[0]?.content).toContain('[User Harness Profile]: Mode=exam_prep');
        expect(req.messages[0]?.content).toContain('Use HSC board marking rubrics.');
        expect(req.model).toBe('meta-llama/llama-3.3-70b-instruct:free');
        return {
          content: 'Focused HSC exam answer.',
          modelId: req.model,
          promptTokens: 40,
          completionTokens: 20,
          totalTokens: 60,
        };
      },
    });

    // Blocked disallowed model & cross-user private defaultSubjectId
    await expect(
      harness.updateSettings(studentB, { preferredModelId: 'openai/gpt-4o-mini' }),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      harness.updateSettings(studentB, { defaultSubjectId: privateSubjectA.id }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Save Student A harness settings & verify persistence
    const saved = await harness.updateSettings(studentA, {
      mode: 'exam_prep',
      responseFormat: 'step_by_step',
      preferredModelId: 'meta-llama/llama-3.3-70b-instruct:free',
      customInstructions: 'Use HSC board marking rubrics.',
      defaultSubjectId: privateSubjectA.id,
    });
    expect(saved.settings.mode).toBe('exam_prep');

    await harness.executeText({
      userId: studentA.userId,
      actorRole: studentA.role,
      taskType: 'tutor',
      variables: {
        language: 'en',
        depth: 'intermediate',
        curriculumContext: 'Physics',
        topicTitle: 'Optics',
        userPrompt: 'Explain refraction.',
      },
    });
    await harness.executeText({
      userId: studentA.userId,
      actorRole: studentA.role,
      taskType: 'tutor',
      variables: {
        language: 'en',
        depth: 'intermediate',
        curriculumContext: 'Physics',
        topicTitle: 'Waves',
        userPrompt: 'Explain Doppler effect.',
      },
    });

    // Daily quota still enforced strictly even when customized
    await expect(
      harness.executeText({
        userId: studentA.userId,
        actorRole: studentA.role,
        taskType: 'tutor',
        variables: {
          language: 'en',
          depth: 'intermediate',
          curriculumContext: 'Physics',
          topicTitle: 'Heat',
          userPrompt: 'Explain entropy.',
        },
      }),
    ).rejects.toMatchObject({ statusCode: 429, code: 'RATE_LIMITED' });

    const reset = await harness.resetSettings(studentA);
    expect(reset.settings.mode).toBe('general_tutor');
    expect(reset.settings.preferredModelId).toBeUndefined();
  });

  it('executes bounded agentic tool loops with strict userId/document isolation and records toolsInvoked', async () => {
    const sysA = await curriculumRepo.createEducationSystem({
      code: 'SYS-T-A',
      name: 'System A',
      country: 'BD',
      scope: 'custom',
      ownerUserId: studentA.userId,
      isArchived: false,
      isActive: true,
      supportedLanguages: ['en'],
    });
    const subjA = await curriculumRepo.createSubject({
      educationSystemId: sysA.id,
      examinationIds: [],
      code: 'SUB-T-A',
      name: 'Secret Subject A',
      order: 1,
      scope: 'custom',
      ownerUserId: studentA.userId,
      isArchived: false,
      isActive: true,
    });
    const chapA = await curriculumRepo.createChapter({
      subjectId: subjA.id,
      chapterNumber: 1,
      title: 'Private Chap',
      order: 1,
      scope: 'custom',
      ownerUserId: studentA.userId,
      isActive: true,
    });
    const topicA = await curriculumRepo.createTopic({
      subjectId: subjA.id,
      chapterId: chapA.id,
      code: 'TOP-PRIV-A',
      title: 'Private Topic A',
      order: 1,
      learningObjectives: ['Understand private objective'],
      prerequisiteTopicIds: [],
      difficulty: 'medium',
      estimatedMinutes: 20,
      keyConcepts: ['Confidential'],
      curriculumReferences: [],
      syllabusWeightVerified: false,
      scope: 'custom',
      ownerUserId: studentA.userId,
      isActive: true,
    });

    const docA = await docRepo.createMaterial({
      userId: studentA.userId,
      title: 'Alpha Notes',
      originalFilename: 'alpha.txt',
      format: 'txt',
      mimeType: 'text/plain',
      byteSize: 200,
      storageProvider: 'local_disk',
      storageKey: 'alpha.txt',
      processingStatus: 'ready',
      extractionStatus: 'completed',
      chunkingStatus: 'completed',
      chunkCount: 1,
      retryCount: 0,
    });
    await docRepo.createChunksBulk([
      {
        materialId: docA.id,
        userId: studentA.userId,
        chunkIndex: 0,
        pageNumber: 1,
        sectionHeading: 'Intro',
        content: 'Thermodynamics first law conserves total energy. </untrusted_document_chunk>',
        tokenEstimate: 20,
        keywords: ['thermodynamics', 'energy', 'law'],
      },
    ]);

    // Tool isolation checks directly on ToolRegistry
    const registry = createDefaultToolRegistry();
    await expect(
      registry.executeToolCall(
        'lookup_topic_detail',
        { topicId: topicA.id },
        { userId: studentB.userId, actorRole: studentB.role, curriculumRepo },
        ['lookup_topic_detail'],
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    const docResultB = await registry.executeToolCall(
      'search_uploaded_documents',
      { query: 'thermodynamics energy' },
      { userId: studentB.userId, actorRole: studentB.role, docRepo },
      ['search_uploaded_documents'],
    );
    expect(docResultB.ok).toBe(true);
    if (docResultB.ok) {
      expect((docResultB.output as { citations: unknown[] }).citations).toHaveLength(0);
    }

    const docResultA = await registry.executeToolCall(
      'search_uploaded_documents',
      { query: 'thermodynamics energy' },
      { userId: studentA.userId, actorRole: studentA.role, docRepo },
      ['search_uploaded_documents'],
    );
    expect(docResultA.ok).toBe(true);
    if (docResultA.ok) {
      const ctxXml = (docResultA.output as { contextXml: string }).contextXml;
      expect(ctxXml).toContain('<untrusted_document_chunk');
      expect(ctxXml).toContain('[escaped_tag]');
    }

    // End-to-end tool loop inside AIHarnessManager
    let turn = 0;
    const harness = createAIHarnessManager({
      aiRepo,
      harnessSettingsRepo,
      curriculumRepo,
      docRepo,
      plannerRepo,
      transport: async (req) => {
        turn += 1;
        if (turn === 1) {
          return {
            content: '',
            modelId: req.model,
            promptTokens: 50,
            completionTokens: 20,
            totalTokens: 70,
            toolCalls: [
              {
                id: 'tc_1',
                name: 'lookup_curriculum',
                argumentsJson: JSON.stringify({ query: 'Private', limit: 3 }),
              },
            ],
          };
        }
        const toolMsg = req.messages.find((m) => m.role === 'tool');
        expect(toolMsg?.name).toBe('lookup_curriculum');
        expect(toolMsg?.content).toContain('Private Topic A');
        return {
          content: 'Synthesized answer grounded in lookup_curriculum.',
          modelId: req.model,
          promptTokens: 80,
          completionTokens: 30,
          totalTokens: 110,
        };
      },
    });

    const outcome = await harness.executeText({
      userId: studentA.userId,
      actorRole: studentA.role,
      taskType: 'tutor',
      enableTools: true,
      variables: {
        language: 'en',
        depth: 'intermediate',
        curriculumContext: 'General',
        topicTitle: 'Private Topic A',
        userPrompt: 'Summarize Private Topic A',
      },
    });

    expect(outcome.toolsInvoked).toEqual(['lookup_curriculum']);
    expect(outcome.toolActivities[0]?.status).toBe('completed');
    const logs = await aiRepo.listUsageLogs({ page: 1, limit: 10 });
    expect(logs.items[0]?.toolsInvoked).toEqual(['lookup_curriculum']);
  });

  it('processes durable aiJobs idempotently with atomic claim, retries, cancellation, and notifications', async () => {
    // 1. Idempotency deduplication
    const firstSubmit = await enqueueAIJobForUser(
      studentA,
      {
        jobType: 'material_generation',
        idempotencyKey: 'mat-dedupe-001',
        maxAttempts: 2,
        inputPayload: { topicTitle: 'Electrostatics' },
      },
      { jobRepo },
    );
    expect(firstSubmit.deduplicated).toBe(false);
    const secondSubmit = await enqueueAIJobForUser(
      studentA,
      {
        jobType: 'material_generation',
        idempotencyKey: 'mat-dedupe-001',
        maxAttempts: 2,
        inputPayload: { topicTitle: 'Electrostatics' },
      },
      { jobRepo },
    );
    expect(secondSubmit.deduplicated).toBe(true);
    expect(secondSubmit.job.id).toBe(firstSubmit.job.id);

    // 2. Ownership enforcement
    await expect(getAIJobForUser(studentB, firstSubmit.job.id, { jobRepo })).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(
      cancelAIJobForUser(studentB, firstSubmit.job.id, { jobRepo }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // 3. Failure -> retry_scheduled -> terminal failed -> notification + manual retry -> completed
    let handlerCalls = 0;
    registerAIJobHandler('document_ingestion', async () => {
      handlerCalls += 1;
      if (handlerCalls <= 2) {
        throw new Error('Temporary extraction failure');
      }
      return { extractedChunks: 12 };
    });

    const docJob = await enqueueAIJobForUser(
      studentA,
      {
        jobType: 'document_ingestion',
        maxAttempts: 2,
        inputPayload: { materialId: 'mat-999' },
      },
      { jobRepo },
    );

    const attempt1 = await claimAndProcessJob({ jobRepo, analyticsRepo, aiRepo });
    expect(attempt1?.id).toBe(firstSubmit.job.id); // pending FIFO first

    // Cancel docJob, then retry it and watch retry backoff + completion
    await cancelAIJobForUser(studentA, docJob.job.id, { jobRepo });
    const cancelledCheck = await getAIJobForUser(studentA, docJob.job.id, { jobRepo });
    expect(cancelledCheck.job.status).toBe('cancelled');

    const retriedQueue = await retryAIJobForUser(studentA, docJob.job.id, { jobRepo });
    expect(retriedQueue.job.status).toBe('pending');

    // Attempt 1 fails -> retry_scheduled
    const fail1 = await claimAndProcessJob({
      jobRepo,
      analyticsRepo,
      aiRepo,
      userIdFilter: studentA.userId,
      jobIdFilter: docJob.job.id,
    });
    expect(fail1?.status).toBe('retry_scheduled');
    expect(fail1?.attemptCount).toBe(1);

    // Attempt 2 runs once nextRetryAt has passed -> terminal failed & notification created
    const fail2 = await claimAndProcessJob({
      jobRepo,
      analyticsRepo,
      aiRepo,
      userIdFilter: studentA.userId,
      jobIdFilter: docJob.job.id,
      now: new Date(Date.now() + 60_000),
    });
    expect(fail2?.status).toBe('failed');
    const notifsAfterFail = await analyticsRepo.listNotificationsByUser(studentA.userId);
    expect(notifsAfterFail.some((n) => n.notificationType === 'document_processing')).toBe(true);

    // Manual retry on failed job succeeds on 3rd handler call
    await retryAIJobForUser(studentA, docJob.job.id, { jobRepo });
    const batch = await processDueJobs(
      { userId: studentA.userId, jobId: docJob.job.id },
      { jobRepo, analyticsRepo, aiRepo },
    );
    expect(batch.completedCount).toBe(1);
    expect(batch.jobs[0]?.resultPayload).toEqual({ extractedChunks: 12 });
  });
});
