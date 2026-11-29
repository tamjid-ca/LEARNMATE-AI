/**
 * LearnMate AI — Centralized AI Orchestration & Admin Governance Service
 * Implements SRS Section 4.12 (FR-ADMIN-006..009), Section 4.13 (FR-AI-001..011), and Section 7.
 */

import type { z } from 'zod';
import {
  AI_TASK_REGISTRY,
} from '../../lib/ai/config.ts';
import {
  getOpenRouterTransport,
  type OpenRouterMessage,
  type OpenRouterTransport,
} from '../../lib/ai/openrouter-client.ts';
import { AppError } from '../../lib/api/errors.ts';
import { buildPaginationMeta, type PaginationMeta } from '../../lib/api/response.ts';
import { requirePermission, type AuthenticatedActor } from '../../lib/auth/rbac.ts';
import {
  aiUsageLogQuerySchema,
  updateAiPlatformConfigSchema,
  upsertPromptTemplateSchema,
} from '../../lib/validators/ai.ts';
import type { AITaskType } from '../../types/domain.ts';
import {
  getActiveAIRepository,
  type AIPlatformConfig,
  type AIRepository,
  type AIUsageLogRecord,
  type PromptTemplateRecord,
} from './ai-repository.ts';
import {
  computeHarnessCacheKey,
  createAIHarnessManager,
} from './harness/harness-manager.ts';

export interface ExecuteAITaskInput {
  userId?: string;
  taskType: AITaskType;
  variables: Record<string, string | number | undefined>;
  conversationHistory?: OpenRouterMessage[];
  cacheKey?: string;
  bypassCache?: boolean;
  temperatureOverride?: number;
  maxTokensOverride?: number;
}

export interface ExecuteAITaskResult {
  content: string;
  modelId: string;
  fallbackUsed: boolean;
  cached: boolean;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ExecuteStructuredAITaskInput<T> extends ExecuteAITaskInput {
  schema: z.ZodType<T>;
}

export interface ExecuteStructuredAITaskResult<T> extends ExecuteAITaskResult {
  data: T;
  attemptsUsed: number;
}

export function computeAICacheKey(
  taskType: AITaskType,
  variables: Record<string, string | number | undefined>,
): string {
  return computeHarnessCacheKey(taskType, variables);
}

export async function executeAITask(
  input: ExecuteAITaskInput,
  repo: AIRepository = getActiveAIRepository(),
  transport: OpenRouterTransport = getOpenRouterTransport(),
): Promise<ExecuteAITaskResult> {
  const result = await createAIHarnessManager({ aiRepo: repo, transport }).executeText(input);
  return {
    content: result.content,
    modelId: result.modelId,
    fallbackUsed: result.fallbackUsed,
    cached: result.cached,
    latencyMs: result.latencyMs,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
    totalTokens: result.totalTokens,
  };
}

export async function executeStructuredAITask<T>(
  input: ExecuteStructuredAITaskInput<T>,
  repo: AIRepository = getActiveAIRepository(),
  transport: OpenRouterTransport = getOpenRouterTransport(),
): Promise<ExecuteStructuredAITaskResult<T>> {
  const result = await createAIHarnessManager({ aiRepo: repo, transport }).executeStructured<T>(
    input,
  );
  return {
    data: result.data,
    content: result.content,
    modelId: result.modelId,
    fallbackUsed: result.fallbackUsed,
    cached: result.cached,
    latencyMs: result.latencyMs,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
    totalTokens: result.totalTokens,
    attemptsUsed: result.attemptsUsed,
  };
}

export async function streamAITask(
  input: ExecuteAITaskInput,
  repo: AIRepository = getActiveAIRepository(),
  transport: OpenRouterTransport = getOpenRouterTransport(),
): Promise<{
  stream: ReadableStream<Uint8Array>;
  result: ExecuteAITaskResult;
}> {
  const streamed = await createAIHarnessManager({ aiRepo: repo, transport }).streamChat(input);
  return {
    stream: streamed.stream,
    result: {
      content: streamed.result.content,
      modelId: streamed.result.modelId,
      fallbackUsed: streamed.result.fallbackUsed,
      cached: streamed.result.cached,
      latencyMs: streamed.result.latencyMs,
      promptTokens: streamed.result.promptTokens,
      completionTokens: streamed.result.completionTokens,
      totalTokens: streamed.result.totalTokens,
    },
  };
}

/**
 * Administrative AI Configuration, Prompt Template, and Usage Observability Services
 */
export async function getAdminAIConfig(
  actor: AuthenticatedActor | null | undefined,
  repo: AIRepository = getActiveAIRepository(),
): Promise<{
  config: AIPlatformConfig;
  taskRegistry: typeof AI_TASK_REGISTRY;
  openRouterKeyConfigured: boolean;
}> {
  requirePermission(actor, 'admin:ai_config');
  const config = await repo.getPlatformConfig();
  return {
    config,
    taskRegistry: AI_TASK_REGISTRY,
    openRouterKeyConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
  };
}

export async function updateAdminAIConfig(
  actor: AuthenticatedActor | null | undefined,
  rawInput: unknown,
  repo: AIRepository = getActiveAIRepository(),
): Promise<{ config: AIPlatformConfig }> {
  const verified = requirePermission(actor, 'admin:ai_config');
  const parsed = updateAiPlatformConfigSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw AppError.validation('Invalid AI platform configuration payload', parsed.error.flatten());
  }

  const current = await repo.getPlatformConfig();
  const nextTaskModels = parsed.data.taskModels
    ? ({ ...current.taskModels, ...parsed.data.taskModels } as Record<AITaskType, string>)
    : undefined;

  const updated = await repo.updatePlatformConfig(
    {
      ...(parsed.data.defaultModel !== undefined ? { defaultModel: parsed.data.defaultModel } : {}),
      ...(nextTaskModels !== undefined ? { taskModels: nextTaskModels } : {}),
      ...(parsed.data.fallbackModels !== undefined
        ? { fallbackModels: parsed.data.fallbackModels }
        : {}),
      ...(parsed.data.dailyRequestLimitPerStudent !== undefined
        ? { dailyRequestLimitPerStudent: parsed.data.dailyRequestLimitPerStudent }
        : {}),
      ...(parsed.data.dailyTokenLimitPerStudent !== undefined
        ? { dailyTokenLimitPerStudent: parsed.data.dailyTokenLimitPerStudent }
        : {}),
      ...(parsed.data.enableResponseCaching !== undefined
        ? { enableResponseCaching: parsed.data.enableResponseCaching }
        : {}),
      ...(parsed.data.allowedUserModels !== undefined
        ? { allowedUserModels: parsed.data.allowedUserModels }
        : {}),
      ...(parsed.data.allowUserModelOverride !== undefined
        ? { allowUserModelOverride: parsed.data.allowUserModelOverride }
        : {}),
      ...(parsed.data.maxToolsPerTurn !== undefined
        ? { maxToolsPerTurn: parsed.data.maxToolsPerTurn }
        : {}),
      ...(parsed.data.disabledTools !== undefined
        ? { disabledTools: parsed.data.disabledTools }
        : {}),
    },
    verified.userId,
  );

  await repo.recordAuditLog({
    actorId: verified.userId,
    actorRole: verified.role,
    action: 'admin.ai_config.update',
    targetCollection: 'appSettings',
    targetId: 'ai_platform_config',
    metadata: parsed.data as Record<string, unknown>,
  });

  return { config: updated };
}

export async function listAdminPromptTemplates(
  actor: AuthenticatedActor | null | undefined,
  taskType?: AITaskType,
  repo: AIRepository = getActiveAIRepository(),
): Promise<{ templates: PromptTemplateRecord[] }> {
  requirePermission(actor, 'admin:prompts');
  const templates = await repo.listPromptTemplates(taskType);
  return { templates };
}

export async function upsertAdminPromptTemplate(
  actor: AuthenticatedActor | null | undefined,
  rawInput: unknown,
  repo: AIRepository = getActiveAIRepository(),
): Promise<{ template: PromptTemplateRecord }> {
  const verified = requirePermission(actor, 'admin:prompts');
  const parsed = upsertPromptTemplateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw AppError.validation('Invalid prompt template payload', parsed.error.flatten());
  }

  const created = await repo.upsertPromptTemplate(parsed.data, verified.userId);
  await repo.recordAuditLog({
    actorId: verified.userId,
    actorRole: verified.role,
    action: 'admin.prompt_template.upsert',
    targetCollection: 'promptTemplates',
    targetId: created.id,
    metadata: { taskType: created.taskType, version: created.version },
  });

  return { template: created };
}

export async function getAdminAIUsageDashboard(
  actor: AuthenticatedActor | null | undefined,
  rawQuery: unknown,
  repo: AIRepository = getActiveAIRepository(),
): Promise<{
  logs: AIUsageLogRecord[];
  summary: {
    totalRequests: number;
    totalTokens: number;
    averageLatencyMs: number;
    errorCount: number;
    cachedCount: number;
    rateLimitedCount: number;
    byStatus: Record<string, number>;
    byTask: Record<string, number>;
  };
  meta: PaginationMeta;
}> {
  requirePermission(actor, 'admin:usage_logs');
  const parsed = aiUsageLogQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    throw AppError.validation('Invalid AI usage log filter parameters', parsed.error.flatten());
  }

  const query = parsed.data;
  const { items, total } = await repo.listUsageLogs(query);

  let totalTokens = 0;
  let totalLatency = 0;
  let errorCount = 0;
  let cachedCount = 0;
  let rateLimitedCount = 0;
  const byStatus: Record<string, number> = {};
  const byTask: Record<string, number> = {};

  for (const log of items) {
    totalTokens += log.totalTokens;
    totalLatency += log.latencyMs;
    byStatus[log.status] = (byStatus[log.status] ?? 0) + 1;
    byTask[log.taskType] = (byTask[log.taskType] ?? 0) + 1;

    if (log.status === 'provider_error' || log.status === 'validation_failed') {
      errorCount += 1;
    } else if (log.status === 'cached') {
      cachedCount += 1;
    } else if (log.status === 'rate_limited') {
      rateLimitedCount += 1;
    }
  }

  return {
    logs: items,
    summary: {
      totalRequests: total,
      totalTokens,
      averageLatencyMs: items.length > 0 ? Math.round(totalLatency / items.length) : 0,
      errorCount,
      cachedCount,
      rateLimitedCount,
      byStatus,
      byTask,
    },
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}
