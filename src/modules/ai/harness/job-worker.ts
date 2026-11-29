/**
 * LearnMate AI — Serverless-Safe Durable Background Job Worker
 * Processes `aiJobs` atomically with idempotency, locking, exponential retry backoff,
 * and persistent notifications upon completion or terminal failure.
 */

import { randomBytes } from 'node:crypto';
import { sanitizeProviderError } from '../../../lib/ai/openrouter-client.ts';
import { AppError } from '../../../lib/api/errors.ts';
import { buildPaginationMeta, type PaginationMeta } from '../../../lib/api/response.ts';
import {
  assertResourceOwnership,
  requireAuth,
  type AuthenticatedActor,
} from '../../../lib/auth/rbac.ts';
import {
  structuredFlashcardOutputSchema,
  structuredMaterialOutputSchema,
  structuredPlannerSuggestionSchema,
  structuredQuizOutputSchema,
} from '../../../lib/validators/ai.ts';
import {
  enqueueAiJobSchema,
  listAiJobsQuerySchema,
} from '../../../lib/validators/ai-harness.ts';
import type { AIJobType } from '../../../types/domain.ts';
import {
  getDefaultAnalyticsRepository,
  type AnalyticsRepository,
} from '../../analytics/analytics-repository.ts';
import { emitPersistentNotificationForUser } from '../../analytics/analytics-service.ts';
import {
  createAIHarnessManager,
  type HarnessManagerDeps,
} from './harness-manager.ts';
import {
  getActiveAIJobRepository,
  type AIJobRecord,
  type AIJobRepository,
} from './job-repository.ts';

export interface JobExecutionHelpers {
  harness: ReturnType<typeof createAIHarnessManager>;
  reportProgress: (progressPercent: number, stageLabel: string) => Promise<void>;
}

export type AIJobHandler = (
  job: AIJobRecord,
  helpers: JobExecutionHelpers,
) => Promise<Record<string, unknown>>;

export interface JobWorkerDeps extends HarnessManagerDeps {
  jobRepo?: AIJobRepository;
  analyticsRepo?: AnalyticsRepository;
  now?: Date;
}

const DEFAULT_LOCK_DURATION_MS = 60_000;
const BASE_RETRY_DELAY_MS = 5_000;

const customJobHandlers = new Map<AIJobType, AIJobHandler>();

/**
 * Allows domain services or later phases (e.g. Phase 08 document ingestion)
 * to plug specialized durable job handlers without modifying worker core loops.
 */
export function registerAIJobHandler(jobType: AIJobType, handler: AIJobHandler | null): void {
  if (!handler) {
    customJobHandlers.delete(jobType);
  } else {
    customJobHandlers.set(jobType, handler);
  }
}

function getStr(payload: Record<string, unknown>, key: string, fallback: string): string {
  const val = payload[key];
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}

async function runBuiltInJobHandler(
  job: AIJobRecord,
  helpers: JobExecutionHelpers,
): Promise<Record<string, unknown>> {
  const override = customJobHandlers.get(job.jobType);
  if (override) {
    return override(job, helpers);
  }

  const p = job.inputPayload;
  await helpers.reportProgress(25, 'Preparing AI context');

  switch (job.jobType) {
    case 'material_generation': {
      const result = await helpers.harness.executeStructured({
        userId: job.userId,
        taskType: 'explanation',
        schema: structuredMaterialOutputSchema,
        jobId: job.id,
        variables: {
          topicTitle: getStr(p, 'topicTitle', 'Study Topic'),
          curriculumContext: getStr(p, 'curriculumContext', 'General Syllabus'),
          materialType: getStr(p, 'materialType', 'topic_explanation'),
          language: getStr(p, 'language', 'en'),
          depth: getStr(p, 'explanationDepth', 'intermediate'),
          userPrompt: getStr(p, 'userPrompt', 'Generate structured study notes.'),
        },
        bypassCache: Boolean(p.regenerate),
      });
      await helpers.reportProgress(90, 'Finalizing generated materials');
      return {
        data: result.data,
        modelId: result.modelId,
        cached: result.cached,
      };
    }

    case 'quiz_generation': {
      const result = await helpers.harness.executeStructured({
        userId: job.userId,
        taskType: 'quiz_generation',
        schema: structuredQuizOutputSchema,
        jobId: job.id,
        variables: {
          topicTitle: getStr(p, 'topicTitle', 'Practice Assessment'),
          curriculumContext: getStr(p, 'curriculumContext', 'General Syllabus'),
          difficulty: getStr(p, 'difficulty', 'medium'),
          questionCount: typeof p.questionCount === 'number' ? p.questionCount : 5,
          language: getStr(p, 'language', 'en'),
          userPrompt: getStr(p, 'userPrompt', 'Generate schema-verified assessment questions.'),
        },
        bypassCache: Boolean(p.regenerate),
      });
      await helpers.reportProgress(90, 'Validating quiz items');
      return { data: result.data, modelId: result.modelId };
    }

    case 'flashcard_generation': {
      const result = await helpers.harness.executeStructured({
        userId: job.userId,
        taskType: 'flashcards',
        schema: structuredFlashcardOutputSchema,
        jobId: job.id,
        variables: {
          topicTitle: getStr(p, 'topicTitle', 'Flashcard Deck'),
          curriculumContext: getStr(p, 'curriculumContext', 'Active Recall'),
          language: getStr(p, 'language', 'en'),
          userPrompt: getStr(p, 'userPrompt', 'Generate concise active-recall flashcards.'),
        },
        bypassCache: Boolean(p.regenerate),
      });
      await helpers.reportProgress(90, 'Finalizing flashcards');
      return { data: result.data, modelId: result.modelId };
    }

    case 'planner_advice': {
      const result = await helpers.harness.executeStructured({
        userId: job.userId,
        taskType: 'planner',
        schema: structuredPlannerSuggestionSchema,
        jobId: job.id,
        variables: {
          curriculumContext: getStr(p, 'curriculumContext', 'Study Plan Syllabus'),
          userPrompt: getStr(p, 'userPrompt', 'Prioritize weak topics and upcoming revisions.'),
          language: getStr(p, 'language', 'en'),
        },
        bypassCache: Boolean(p.regenerate),
      });
      return { data: result.data, modelId: result.modelId };
    }

    case 'research_answer': {
      const result = await helpers.harness.executeText({
        userId: job.userId,
        taskType: 'tutor',
        jobId: job.id,
        enableTools: true,
        variables: {
          language: getStr(p, 'language', 'en'),
          depth: getStr(p, 'depth', 'intermediate'),
          curriculumContext: getStr(p, 'curriculumContext', 'General Study'),
          topicTitle: getStr(p, 'topicTitle', 'Research Question'),
          customInstructions: getStr(p, 'customInstructions', ''),
          userPrompt: getStr(p, 'userPrompt', 'Explain the requested topic clearly.'),
        },
      });
      return {
        content: result.content,
        modelId: result.modelId,
        toolsInvoked: result.toolsInvoked,
        toolActivities: result.toolActivities,
      };
    }

    case 'document_ingestion': {
      await helpers.reportProgress(60, 'Validating document ingestion metadata');
      return {
        materialId: getStr(p, 'materialId', ''),
        status: 'acknowledged',
        note: 'Document ingestion job worker step executed cleanly.',
      };
    }
  }
}

async function notifyJobOutcome(
  job: AIJobRecord,
  outcome: 'completed' | 'failed',
  analyticsRepo: AnalyticsRepository,
): Promise<void> {
  try {
    const isDocumentJob = job.jobType === 'document_ingestion';
    const actionUrl = isDocumentJob
      ? '/documents'
      : job.jobType === 'quiz_generation'
        ? '/quizzes'
        : job.jobType === 'flashcard_generation'
          ? '/flashcards'
          : job.jobType === 'planner_advice'
            ? '/planner'
            : '/materials';

    await emitPersistentNotificationForUser(
      job.userId,
      {
        notificationType: isDocumentJob ? 'document_processing' : 'ai_generation',
        title:
          outcome === 'completed'
            ? `Background task finished: ${job.jobType.replace(/_/g, ' ')}`
            : `Background task needs attention: ${job.jobType.replace(/_/g, ' ')}`,
        message:
          outcome === 'completed'
            ? 'Your AI generation or processing job completed successfully and is ready to review.'
            : job.errorMessage || 'A background job exhausted retry attempts.',
        actionUrl,
        dedupeKey: `ai_job:${job.id}:${outcome}`,
      },
      analyticsRepo,
    );
  } catch {
    // Non-critical notification side effect must never fail job completion
  }
}

export async function enqueueAIJobForUser(
  actor: AuthenticatedActor | null | undefined,
  rawInput: unknown,
  deps: JobWorkerDeps = {},
): Promise<{ job: AIJobRecord; deduplicated: boolean }> {
  const verified = requireAuth(actor);
  const parsed = enqueueAiJobSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw AppError.validation('Invalid AI job submission payload', parsed.error.flatten());
  }

  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();
  const { job, deduplicated } = await jobRepo.enqueue({
    userId: verified.userId,
    jobType: parsed.data.jobType,
    idempotencyKey: parsed.data.idempotencyKey,
    maxAttempts: parsed.data.maxAttempts,
    inputPayload: parsed.data.inputPayload,
  });

  if (parsed.data.processImmediately && !deduplicated) {
    const processed = await claimAndProcessJob({
      ...deps,
      jobRepo,
      userIdFilter: verified.userId,
      jobIdFilter: job.id,
    });
    if (processed) {
      return { job: processed, deduplicated: false };
    }
  }

  return { job, deduplicated };
}

export async function listAIJobsForUser(
  actor: AuthenticatedActor | null | undefined,
  rawQuery: unknown,
  deps: JobWorkerDeps = {},
): Promise<{ jobs: AIJobRecord[]; meta: PaginationMeta }> {
  const verified = requireAuth(actor);
  const parsed = listAiJobsQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    throw AppError.validation('Invalid AI jobs query parameters', parsed.error.flatten());
  }

  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();
  const { items, total } = await jobRepo.listByUser({
    userId: verified.userId,
    status: parsed.data.status,
    jobType: parsed.data.jobType,
    page: parsed.data.page,
    limit: parsed.data.limit,
  });

  return {
    jobs: items,
    meta: buildPaginationMeta(parsed.data.page, parsed.data.limit, total),
  };
}

export async function getAIJobForUser(
  actor: AuthenticatedActor | null | undefined,
  jobId: string,
  deps: JobWorkerDeps = {},
): Promise<{ job: AIJobRecord }> {
  const verified = requireAuth(actor);
  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();
  const existing = await jobRepo.findById(jobId);
  if (!existing) {
    throw AppError.notFound('AI job');
  }
  assertResourceOwnership(verified, existing.userId, true);
  return { job: existing };
}

export async function cancelAIJobForUser(
  actor: AuthenticatedActor | null | undefined,
  jobId: string,
  deps: JobWorkerDeps = {},
): Promise<{ job: AIJobRecord }> {
  const verified = requireAuth(actor);
  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();
  const existing = await jobRepo.findById(jobId);
  if (!existing) {
    throw AppError.notFound('AI job');
  }
  assertResourceOwnership(verified, existing.userId, false);

  const cancelled = await jobRepo.cancelJob(jobId, verified.userId);
  if (!cancelled) {
    throw AppError.conflict('Only pending, retry-scheduled, or active jobs can be cancelled.');
  }
  return { job: cancelled };
}

export async function retryAIJobForUser(
  actor: AuthenticatedActor | null | undefined,
  jobId: string,
  deps: JobWorkerDeps = {},
): Promise<{ job: AIJobRecord }> {
  const verified = requireAuth(actor);
  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();
  const existing = await jobRepo.findById(jobId);
  if (!existing) {
    throw AppError.notFound('AI job');
  }
  assertResourceOwnership(verified, existing.userId, false);

  const retried = await jobRepo.retryJob(jobId, verified.userId);
  if (!retried) {
    throw AppError.conflict('Only failed or cancelled jobs can be queued for retry.');
  }
  return { job: retried };
}

export async function claimAndProcessJob(
  deps: JobWorkerDeps & { userIdFilter?: string; jobIdFilter?: string } = {},
): Promise<AIJobRecord | null> {
  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();
  const analyticsRepo = deps.analyticsRepo ?? getDefaultAnalyticsRepository();
  const workerLockId = `worker:${randomBytes(8).toString('hex')}`;
  const now = deps.now ?? new Date();

  const claimed = await jobRepo.claimNextDueJob(workerLockId, DEFAULT_LOCK_DURATION_MS, {
    userId: deps.userIdFilter,
    jobId: deps.jobIdFilter,
    now,
  });

  if (!claimed) {
    return null;
  }

  const harness = createAIHarnessManager(deps);
  try {
    const resultPayload = await runBuiltInJobHandler(claimed, {
      harness,
      reportProgress: async (progressPercent: number, stageLabel: string) => {
        await jobRepo.updateProgress(claimed.id, workerLockId, progressPercent, stageLabel);
      },
    });
    const completed = await jobRepo.completeJob(claimed.id, workerLockId, resultPayload);
    if (completed) {
      await notifyJobOutcome(completed, 'completed', analyticsRepo);
      return completed;
    }
    return claimed;
  } catch (err) {
    const sanitized = sanitizeProviderError(err);
    const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, Math.max(0, claimed.attemptCount - 1));
    const updated = await jobRepo.failOrScheduleRetry(
      claimed.id,
      workerLockId,
      sanitized,
      delayMs,
      new Date(),
    );
    if (updated?.status === 'failed') {
      await notifyJobOutcome(updated, 'failed', analyticsRepo);
    }
    return updated ?? claimed;
  }
}

export async function processDueJobs(
  options: { limit?: number; userId?: string; jobId?: string; now?: Date } = {},
  deps: JobWorkerDeps = {},
): Promise<{
  processedCount: number;
  completedCount: number;
  retryScheduledCount: number;
  failedCount: number;
  jobs: AIJobRecord[];
}> {
  const maxJobs = Math.max(1, Math.min(options.limit ?? 5, 10));
  const processed: AIJobRecord[] = [];
  let completedCount = 0;
  let retryScheduledCount = 0;
  let failedCount = 0;

  for (let i = 0; i < maxJobs; i += 1) {
    const result = await claimAndProcessJob({
      ...deps,
      now: options.now,
      userIdFilter: options.userId,
      jobIdFilter: options.jobId,
    });
    if (!result) break;
    processed.push(result);
    if (result.status === 'completed') completedCount += 1;
    else if (result.status === 'retry_scheduled') retryScheduledCount += 1;
    else if (result.status === 'failed') failedCount += 1;
  }

  return {
    processedCount: processed.length,
    completedCount,
    retryScheduledCount,
    failedCount,
    jobs: processed,
  };
}
