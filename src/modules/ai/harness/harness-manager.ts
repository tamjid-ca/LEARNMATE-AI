/**
 * LearnMate AI — Centralized Agentic AI Harness Manager
 * Orchestrates admin governance, quotas, user personalization settings,
 * capability-aware ModelRouter, TaskRouter, bounded ToolRegistry loops,
 * Zod structured validation + repair retries, and telemetry logging.
 */

import { createHash } from 'node:crypto';
import type { z } from 'zod';
import {
  createSSEStreamFromText,
  getOpenRouterTransport,
  sanitizeProviderError,
  type OpenRouterMessage,
  type OpenRouterTransport,
} from '../../../lib/ai/openrouter-client.ts';
import { interpolatePromptTemplate } from '../../../lib/ai/prompt-templates.ts';
import { AppError } from '../../../lib/api/errors.ts';
import {
  assertResourceOwnership,
  requireAuth,
  type AuthenticatedActor,
} from '../../../lib/auth/rbac.ts';
import { validateStructuredAIOutput } from '../../../lib/validators/ai.ts';
import { updateHarnessSettingsSchema } from '../../../lib/validators/ai-harness.ts';
import type { AITaskType, AIToolName, UserRole } from '../../../types/domain.ts';
import {
  getActiveCurriculumRepository,
  type CurriculumRepository,
} from '../../curriculum/curriculum-repository.ts';
import type { DocumentRepository } from '../../documents/document-repository.ts';
import type { StudyPlanRepository } from '../../planner/planner-repository.ts';
import {
  getActiveAIRepository,
  type AIPlatformConfig,
  type AIRepository,
} from '../ai-repository.ts';
import {
  buildDefaultUserHarnessSettings,
  getActiveHarnessSettingsRepository,
  type HarnessSettingsRepository,
  type UserHarnessSettingsRecord,
} from './harness-settings-repository.ts';
import {
  getPermittedModelsForUser,
  resolveModelChain,
  type ModelCapabilityProfile,
} from './model-router.ts';
import { getTaskPolicy, resolveEffectiveTools } from './task-router.ts';
import { createDefaultToolRegistry, type ToolActivityEvent } from './tool-registry.ts';

export interface HarnessManagerDeps {
  aiRepo?: AIRepository;
  harnessSettingsRepo?: HarnessSettingsRepository;
  curriculumRepo?: CurriculumRepository;
  docRepo?: DocumentRepository;
  plannerRepo?: StudyPlanRepository;
  transport?: OpenRouterTransport;
}

export interface HarnessExecuteTextInput {
  userId?: string;
  actorRole?: UserRole;
  taskType: AITaskType;
  variables: Record<string, string | number | undefined>;
  conversationHistory?: OpenRouterMessage[];
  cacheKey?: string;
  bypassCache?: boolean;
  temperatureOverride?: number;
  maxTokensOverride?: number;
  overrideModelId?: string;
  enableTools?: boolean;
  requestedTools?: readonly AIToolName[];
  signal?: AbortSignal;
  jobId?: string;
  additionalSystemDirective?: string;
}

export interface HarnessExecuteTextResult {
  content: string;
  modelId: string;
  fallbackUsed: boolean;
  cached: boolean;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  toolsInvoked: AIToolName[];
  toolActivities: ToolActivityEvent[];
}

export interface HarnessExecuteStructuredInput<T> extends HarnessExecuteTextInput {
  schema: z.ZodType<T>;
}

export interface HarnessExecuteStructuredResult<T> extends HarnessExecuteTextResult {
  data: T;
  attemptsUsed: number;
}

export function computeHarnessCacheKey(
  taskType: AITaskType,
  variables: Record<string, string | number | undefined>,
): string {
  const sortedEntries = Object.entries(variables)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  const digest = createHash('sha256')
    .update(JSON.stringify({ taskType, sortedEntries }))
    .digest('hex')
    .slice(0, 32);
  return `${taskType}:${digest}`;
}

async function enforceDailyQuota(
  userId: string | undefined,
  taskType: AITaskType,
  platformConfig: AIPlatformConfig,
  repo: AIRepository,
  jobId?: string,
): Promise<void> {
  if (!userId) return;
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const stats = await repo.getUserDailyUsageStats(userId, startOfDay);
  if (stats.requestCount >= platformConfig.dailyRequestLimitPerStudent) {
    await repo.recordUsageLog({
      userId,
      taskType,
      modelId: platformConfig.taskModels[taskType] || platformConfig.defaultModel,
      fallbackUsed: false,
      status: 'rate_limited',
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      jobId,
      sanitizedError: `Daily AI request limit (${platformConfig.dailyRequestLimitPerStudent}) reached`,
    });
    throw AppError.rateLimited(
      `You have reached your daily limit of ${platformConfig.dailyRequestLimitPerStudent} AI generations. Please try again tomorrow.`,
    );
  }

  if (stats.totalTokens >= platformConfig.dailyTokenLimitPerStudent) {
    await repo.recordUsageLog({
      userId,
      taskType,
      modelId: platformConfig.taskModels[taskType] || platformConfig.defaultModel,
      fallbackUsed: false,
      status: 'rate_limited',
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      jobId,
      sanitizedError: `Daily AI token quota (${platformConfig.dailyTokenLimitPerStudent}) reached`,
    });
    throw AppError.rateLimited(
      'You have reached your daily AI token allowance. Please continue studying saved materials and try again tomorrow.',
    );
  }
}

function appendPersonalizationToSystemPrompt(
  baseSystemPrompt: string,
  userSettings: UserHarnessSettingsRecord | null,
  supportsPersonalization: boolean,
  additionalDirective?: string,
): string {
  const addons: string[] = [];
  if (supportsPersonalization && userSettings) {
    addons.push(
      `[User Harness Profile]: Mode=${userSettings.mode}; Format=${userSettings.responseFormat}; Depth=${userSettings.explanationDepth}; CitationStyle=${userSettings.citationStyle}.`,
    );
    if (userSettings.customInstructions) {
      addons.push(`[Custom User Guidance]: ${userSettings.customInstructions}`);
    }
    if (userSettings.learningObjectives.length > 0) {
      addons.push(`[Learning Objectives]: ${userSettings.learningObjectives.join('; ')}`);
    }
  }
  if (additionalDirective) {
    addons.push(additionalDirective);
  }
  if (addons.length === 0) {
    return baseSystemPrompt;
  }
  return `${baseSystemPrompt}\n\n${addons.join('\n')}`;
}

function parseToolArgsSafe(rawJson: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(rawJson || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function createAIHarnessManager(deps: HarnessManagerDeps = {}) {
  const aiRepo = deps.aiRepo ?? getActiveAIRepository();
  const harnessSettingsRepo =
    deps.harnessSettingsRepo ?? getActiveHarnessSettingsRepository();
  const curriculumRepo = deps.curriculumRepo ?? getActiveCurriculumRepository();
  const transport = deps.transport ?? getOpenRouterTransport();
  const toolRegistry = createDefaultToolRegistry();

  return {
    async getSettings(actor: AuthenticatedActor | null | undefined): Promise<{
      settings: UserHarnessSettingsRecord;
      hasCustomSettings: boolean;
      permittedModels: ModelCapabilityProfile[];
      allowUserModelOverride: boolean;
      maxToolsPerTurn: number;
    }> {
      const verified = requireAuth(actor);
      const [existing, platformConfig] = await Promise.all([
        harnessSettingsRepo.findByUserId(verified.userId),
        aiRepo.getPlatformConfig(),
      ]);
      const settings = existing ?? buildDefaultUserHarnessSettings(verified.userId);
      return {
        settings,
        hasCustomSettings: existing !== null,
        permittedModels: getPermittedModelsForUser(platformConfig),
        allowUserModelOverride: platformConfig.allowUserModelOverride !== false,
        maxToolsPerTurn: platformConfig.maxToolsPerTurn ?? 3,
      };
    },

    async updateSettings(
      actor: AuthenticatedActor | null | undefined,
      rawInput: unknown,
    ): Promise<{
      settings: UserHarnessSettingsRecord;
      permittedModels: ModelCapabilityProfile[];
    }> {
      const verified = requireAuth(actor);
      const parsed = updateHarnessSettingsSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw AppError.validation('Invalid AI harness settings payload', parsed.error.flatten());
      }

      const data = parsed.data;
      const platformConfig = await aiRepo.getPlatformConfig();
      const permittedModels = getPermittedModelsForUser(platformConfig);

      if (data.preferredModelId) {
        if (platformConfig.allowUserModelOverride === false) {
          throw AppError.forbidden('Administrator policy disables custom model selection.');
        }
        const allowedSet = new Set(permittedModels.map((m) => m.modelId));
        if (!allowedSet.has(data.preferredModelId)) {
          throw AppError.validation(
            `Model "${data.preferredModelId}" is not in the administrator-approved model list.`,
          );
        }
      }

      if (data.defaultSubjectId) {
        const subject = await curriculumRepo.findSubjectById(data.defaultSubjectId);
        if (!subject) {
          throw AppError.notFound('Subject');
        }
        if ((subject.scope ?? 'global') === 'custom' && subject.ownerUserId) {
          assertResourceOwnership(verified, subject.ownerUserId, true);
        }
      }

      const updated = await harnessSettingsRepo.upsertByUserId(verified.userId, data);
      return {
        settings: updated,
        permittedModels,
      };
    },

    async resetSettings(
      actor: AuthenticatedActor | null | undefined,
    ): Promise<{ settings: UserHarnessSettingsRecord; reset: true }> {
      const verified = requireAuth(actor);
      await harnessSettingsRepo.deleteByUserId(verified.userId);
      return {
        settings: buildDefaultUserHarnessSettings(verified.userId),
        reset: true,
      };
    },

    async executeText(input: HarnessExecuteTextInput): Promise<HarnessExecuteTextResult> {
      const platformConfig = await aiRepo.getPlatformConfig();
      await enforceDailyQuota(input.userId, input.taskType, platformConfig, aiRepo, input.jobId);

      const policy = getTaskPolicy(input.taskType);
      const effectiveCacheKey =
        input.cacheKey ??
        (platformConfig.enableResponseCaching &&
        policy.cacheable &&
        !input.conversationHistory?.length &&
        !input.enableTools
          ? computeHarnessCacheKey(input.taskType, input.variables)
          : undefined);

      if (
        platformConfig.enableResponseCaching &&
        !input.bypassCache &&
        !input.enableTools &&
        effectiveCacheKey
      ) {
        const cached = await aiRepo.getCachedOutput(effectiveCacheKey);
        if (cached) {
          await aiRepo.recordUsageLog({
            userId: input.userId,
            taskType: input.taskType,
            modelId: cached.modelId,
            fallbackUsed: false,
            status: 'cached',
            latencyMs: 0,
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            jobId: input.jobId,
          });
          return {
            content: cached.text,
            modelId: cached.modelId,
            fallbackUsed: false,
            cached: true,
            latencyMs: 0,
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            toolsInvoked: [],
            toolActivities: [],
          };
        }
      }

      const [template, userSettings] = await Promise.all([
        aiRepo.getActivePromptTemplate(input.taskType),
        input.userId ? harnessSettingsRepo.findByUserId(input.userId) : Promise.resolve(null),
      ]);

      const systemPrompt = appendPersonalizationToSystemPrompt(
        interpolatePromptTemplate(template.systemPrompt, input.variables),
        userSettings,
        policy.supportsUserPersonalization,
        input.additionalSystemDirective,
      );
      const userPrompt = interpolatePromptTemplate(template.userPromptTemplate, input.variables);

      const effectiveTools = input.enableTools
        ? resolveEffectiveTools({
            taskType: input.taskType,
            requestedTools: input.requestedTools,
            userPreferences: userSettings ?? undefined,
            platformConfig,
          })
        : [];

      const modelResolution = resolveModelChain({
        taskType: input.taskType,
        platformConfig,
        userPreferredModelId: input.overrideModelId ?? userSettings?.preferredModelId,
        requireTools: effectiveTools.length > 0,
        requireStructuredOutput: policy.requiresStructuredOutput,
      });

      const toolDeclarations =
        effectiveTools.length > 0
          ? toolRegistry.getOpenRouterToolDeclarations(effectiveTools)
          : undefined;
      const maxToolTurns = Math.min(policy.maxToolCalls, platformConfig.maxToolsPerTurn ?? 3);

      const startedAt = Date.now();
      let lastError: unknown = null;

      for (let idx = 0; idx < modelResolution.candidates.length; idx += 1) {
        const model = modelResolution.candidates[idx]!;
        const fallbackUsed = idx > 0;
        const toolsInvoked: AIToolName[] = [];
        const toolActivities: ToolActivityEvent[] = [];
        let promptTokens = 0;
        let completionTokens = 0;
        let totalTokens = 0;

        const workingMessages: OpenRouterMessage[] = [
          { role: 'system', content: systemPrompt },
          ...(input.conversationHistory ?? []),
          { role: 'user', content: userPrompt },
        ];

        try {
          let finalContent = '';
          let finalModelId = model;

          for (let step = 0; step <= maxToolTurns; step += 1) {
            const allowToolsThisTurn =
              Boolean(toolDeclarations?.length) && step < maxToolTurns;

            const response = await transport({
              model,
              messages: workingMessages,
              temperature: input.temperatureOverride ?? template.temperature ?? policy.defaultTemperature,
              maxTokens: input.maxTokensOverride ?? template.maxOutputTokens ?? policy.maxOutputTokens,
              timeoutMs: policy.timeoutMs,
              responseFormatJson: policy.requiresStructuredOutput,
              ...(allowToolsThisTurn ? { tools: toolDeclarations, toolChoice: 'auto' } : {}),
              ...(input.signal ? { signal: input.signal } : {}),
            });

            promptTokens += response.promptTokens;
            completionTokens += response.completionTokens;
            totalTokens += response.totalTokens;
            finalModelId = response.modelId || model;

            if (response.toolCalls && response.toolCalls.length > 0 && allowToolsThisTurn) {
              workingMessages.push({
                role: 'assistant',
                content: response.content || '',
                toolCalls: response.toolCalls,
              });

              for (const call of response.toolCalls.slice(0, maxToolTurns)) {
                const parsedArgs = parseToolArgsSafe(call.argumentsJson);
                const toolOutcome = await toolRegistry.executeToolCall(
                  call.name,
                  parsedArgs,
                  {
                    userId: input.userId,
                    actorRole: input.actorRole,
                    curriculumRepo,
                    docRepo: deps.docRepo,
                    plannerRepo: deps.plannerRepo,
                  },
                  effectiveTools,
                );
                toolActivities.push(toolOutcome.activity);
                if (toolOutcome.ok) {
                  toolsInvoked.push(toolOutcome.activity.toolName);
                }
                workingMessages.push({
                  role: 'tool',
                  toolCallId: call.id,
                  name: call.name,
                  content: JSON.stringify(
                    toolOutcome.ok ? toolOutcome.output : { error: toolOutcome.error },
                  ),
                });
              }
              continue;
            }

            finalContent = response.content;
            break;
          }

          if (!finalContent) {
            throw new Error('Model completed tool loop without producing a final textual answer');
          }

          const latencyMs = Math.max(1, Date.now() - startedAt);
          const uniqueTools = Array.from(new Set(toolsInvoked));
          await aiRepo.recordUsageLog({
            userId: input.userId,
            taskType: input.taskType,
            modelId: finalModelId,
            fallbackUsed,
            status: 'success',
            latencyMs,
            promptTokens,
            completionTokens,
            totalTokens,
            toolsInvoked: uniqueTools,
            jobId: input.jobId,
          });

          if (platformConfig.enableResponseCaching && effectiveCacheKey && uniqueTools.length === 0) {
            await aiRepo.setCachedOutput(effectiveCacheKey, {
              text: finalContent,
              modelId: finalModelId,
            });
          }

          return {
            content: finalContent,
            modelId: finalModelId,
            fallbackUsed,
            cached: false,
            latencyMs,
            promptTokens,
            completionTokens,
            totalTokens,
            toolsInvoked: uniqueTools,
            toolActivities,
          };
        } catch (err) {
          if (err instanceof AppError && (err.statusCode === 401 || err.statusCode === 403)) {
            throw err;
          }
          lastError = err;
        }
      }

      const latencyMs = Math.max(1, Date.now() - startedAt);
      const sanitizedError = sanitizeProviderError(lastError);
      await aiRepo.recordUsageLog({
        userId: input.userId,
        taskType: input.taskType,
        modelId: modelResolution.candidates[0] ?? platformConfig.defaultModel,
        fallbackUsed: modelResolution.candidates.length > 1,
        status: 'provider_error',
        latencyMs,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        jobId: input.jobId,
        sanitizedError,
      });

      throw AppError.aiProvider(
        'The AI study service is temporarily unavailable or rate-limited. Please try again shortly.',
        { reason: sanitizedError },
      );
    },

    async executeStructured<T>(
      input: HarnessExecuteStructuredInput<T>,
    ): Promise<HarnessExecuteStructuredResult<T>> {
      const platformConfig = await aiRepo.getPlatformConfig();
      await enforceDailyQuota(input.userId, input.taskType, platformConfig, aiRepo, input.jobId);

      const policy = getTaskPolicy(input.taskType);
      const effectiveCacheKey =
        input.cacheKey ??
        (platformConfig.enableResponseCaching && policy.cacheable
          ? computeHarnessCacheKey(input.taskType, input.variables)
          : undefined);

      if (platformConfig.enableResponseCaching && !input.bypassCache && effectiveCacheKey) {
        const cached = await aiRepo.getCachedOutput(effectiveCacheKey);
        if (cached) {
          const validatedCache = validateStructuredAIOutput(cached.text, input.schema);
          if (validatedCache.success) {
            await aiRepo.recordUsageLog({
              userId: input.userId,
              taskType: input.taskType,
              modelId: cached.modelId,
              fallbackUsed: false,
              status: 'cached',
              latencyMs: 0,
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
              jobId: input.jobId,
            });
            return {
              data: validatedCache.data,
              content: cached.text,
              modelId: cached.modelId,
              fallbackUsed: false,
              cached: true,
              latencyMs: 0,
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
              attemptsUsed: 0,
              toolsInvoked: [],
              toolActivities: [],
            };
          }
        }
      }

      const [template, userSettings] = await Promise.all([
        aiRepo.getActivePromptTemplate(input.taskType),
        input.userId ? harnessSettingsRepo.findByUserId(input.userId) : Promise.resolve(null),
      ]);

      const systemPrompt = appendPersonalizationToSystemPrompt(
        interpolatePromptTemplate(template.systemPrompt, input.variables),
        userSettings,
        policy.supportsUserPersonalization,
        input.additionalSystemDirective,
      );
      const baseUserPrompt = interpolatePromptTemplate(template.userPromptTemplate, input.variables);

      const modelResolution = resolveModelChain({
        taskType: input.taskType,
        platformConfig,
        userPreferredModelId: input.overrideModelId ?? userSettings?.preferredModelId,
        requireStructuredOutput: true,
      });

      const maxAttempts = Math.min(3, Math.max(1, policy.maxValidationRetries + 1));
      const startedAt = Date.now();

      let repairHint = '';
      let lastValidationError = '';
      let lastProviderError: unknown = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const model =
          modelResolution.candidates[Math.min(attempt - 1, modelResolution.candidates.length - 1)]!;
        const fallbackUsed = attempt > 1;

        const messages: OpenRouterMessage[] = [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: repairHint
              ? `${baseUserPrompt}\n\n[SCHEMA REPAIR REQUIRED]: Your previous response failed validation (${repairHint}). Return ONLY valid JSON matching the required schema.`
              : baseUserPrompt,
          },
        ];

        try {
          const response = await transport({
            model,
            messages,
            temperature: input.temperatureOverride ?? template.temperature ?? policy.defaultTemperature,
            maxTokens: input.maxTokensOverride ?? template.maxOutputTokens ?? policy.maxOutputTokens,
            timeoutMs: policy.timeoutMs,
            responseFormatJson: true,
            ...(input.signal ? { signal: input.signal } : {}),
          });

          const validation = validateStructuredAIOutput(response.content, input.schema);
          if (validation.success) {
            const latencyMs = Math.max(1, Date.now() - startedAt);
            await aiRepo.recordUsageLog({
              userId: input.userId,
              taskType: input.taskType,
              modelId: response.modelId,
              fallbackUsed,
              status: 'success',
              latencyMs,
              promptTokens: response.promptTokens,
              completionTokens: response.completionTokens,
              totalTokens: response.totalTokens,
              toolsInvoked: [],
              jobId: input.jobId,
            });

            if (platformConfig.enableResponseCaching && effectiveCacheKey) {
              await aiRepo.setCachedOutput(effectiveCacheKey, {
                text: response.content,
                modelId: response.modelId,
              });
            }

            return {
              data: validation.data,
              content: response.content,
              modelId: response.modelId,
              fallbackUsed,
              cached: false,
              latencyMs,
              promptTokens: response.promptTokens,
              completionTokens: response.completionTokens,
              totalTokens: response.totalTokens,
              attemptsUsed: attempt,
              toolsInvoked: [],
              toolActivities: [],
            };
          }

          lastValidationError = validation.error;
          repairHint = validation.error;
        } catch (err) {
          lastProviderError = err;
          repairHint = sanitizeProviderError(err);
        }
      }

      const latencyMs = Math.max(1, Date.now() - startedAt);
      const status = lastValidationError ? 'validation_failed' : 'provider_error';
      const sanitizedError = sanitizeProviderError(
        lastValidationError || lastProviderError || 'Structured output validation failed',
      );

      await aiRepo.recordUsageLog({
        userId: input.userId,
        taskType: input.taskType,
        modelId: modelResolution.candidates[0] ?? platformConfig.defaultModel,
        fallbackUsed: maxAttempts > 1,
        status,
        latencyMs,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        jobId: input.jobId,
        sanitizedError,
      });

      throw AppError.aiProvider(
        lastValidationError
          ? 'The AI model returned an invalid structure after bounded repair retries. Please try again.'
          : 'The AI study service is temporarily unavailable or rate-limited.',
        { status, reason: sanitizedError },
      );
    },

    async streamChat(input: HarnessExecuteTextInput): Promise<{
      stream: ReadableStream<Uint8Array>;
      result: HarnessExecuteTextResult;
    }> {
      const result = await this.executeText(input);
      const stream = createSSEStreamFromText(result.content, result.modelId, {
        fallbackUsed: result.fallbackUsed,
        cached: result.cached,
        toolsInvoked: result.toolsInvoked,
        toolActivities: result.toolActivities,
      });
      return { stream, result };
    },
  };
}

export async function getHarnessSettingsForUser(
  actor: AuthenticatedActor | null | undefined,
  deps?: HarnessManagerDeps,
) {
  return createAIHarnessManager(deps).getSettings(actor);
}

export async function updateHarnessSettingsForUser(
  actor: AuthenticatedActor | null | undefined,
  rawInput: unknown,
  deps?: HarnessManagerDeps,
) {
  return createAIHarnessManager(deps).updateSettings(actor, rawInput);
}

export async function resetHarnessSettingsForUser(
  actor: AuthenticatedActor | null | undefined,
  deps?: HarnessManagerDeps,
) {
  return createAIHarnessManager(deps).resetSettings(actor);
}

export async function executeHarnessText(
  input: HarnessExecuteTextInput,
  deps?: HarnessManagerDeps,
) {
  return createAIHarnessManager(deps).executeText(input);
}

export async function executeHarnessStructured<T>(
  input: HarnessExecuteStructuredInput<T>,
  deps?: HarnessManagerDeps,
) {
  return createAIHarnessManager(deps).executeStructured(input);
}

export async function streamHarnessChat(
  input: HarnessExecuteTextInput,
  deps?: HarnessManagerDeps,
) {
  return createAIHarnessManager(deps).streamChat(input);
}
