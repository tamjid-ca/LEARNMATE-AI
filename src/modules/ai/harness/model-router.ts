/**
 * LearnMate AI — Capability-Aware OpenRouter Model Router
 * Merges administrator governance (`AIPlatformConfig`), model capability metadata,
 * and optional user overrides without ever allowing unauthorized model bypasses.
 */

import { AI_TASK_REGISTRY, DEFAULT_OPENROUTER_MODEL } from '../../../lib/ai/config.ts';
import type { AITaskType } from '../../../types/domain.ts';
import type { AIPlatformConfig } from '../ai-repository.ts';

export interface ModelCapabilityProfile {
  modelId: string;
  label: string;
  provider: string;
  tier: 'free' | 'standard' | 'premium';
  supportsTools: boolean;
  supportsStructuredOutput: boolean;
  supportsStreaming: boolean;
  maxOutputTokens: number;
  contextTokens: number;
  description: string;
}

export const MODEL_CAPABILITY_CATALOG: Record<string, ModelCapabilityProfile> = {
  'openrouter/free': {
    modelId: 'openrouter/free',
    label: 'OpenRouter Auto Free Router',
    provider: 'OpenRouter',
    tier: 'free',
    supportsTools: false,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 4096,
    contextTokens: 32_768,
    description: 'Zero-cost resilient OpenRouter router with broad free-model fallback.',
  },
  'google/gemini-2.0-flash-exp:free': {
    modelId: 'google/gemini-2.0-flash-exp:free',
    label: 'Gemini 2.0 Flash (Free)',
    provider: 'Google',
    tier: 'free',
    supportsTools: true,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 8192,
    contextTokens: 1_000_000,
    description: 'Fast multimodal reasoning model with native tool-calling and JSON support.',
  },
  'meta-llama/llama-3.3-70b-instruct:free': {
    modelId: 'meta-llama/llama-3.3-70b-instruct:free',
    label: 'Llama 3.3 70B Instruct (Free)',
    provider: 'Meta',
    tier: 'free',
    supportsTools: true,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 4096,
    contextTokens: 65_536,
    description: 'Strong bilingual and structured reasoning open-weight instruction model.',
  },
  'qwen/qwen-2.5-72b-instruct:free': {
    modelId: 'qwen/qwen-2.5-72b-instruct:free',
    label: 'Qwen 2.5 72B Instruct (Free)',
    provider: 'Alibaba',
    tier: 'free',
    supportsTools: true,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 4096,
    contextTokens: 32_768,
    description: 'High-accuracy STEM and JSON synthesis model.',
  },
  'deepseek/deepseek-chat-v3-0324:free': {
    modelId: 'deepseek/deepseek-chat-v3-0324:free',
    label: 'DeepSeek V3 Chat (Free)',
    provider: 'DeepSeek',
    tier: 'free',
    supportsTools: false,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 4096,
    contextTokens: 65_536,
    description: 'Detailed step-by-step analytical reasoning model.',
  },
  'openai/gpt-4o-mini': {
    modelId: 'openai/gpt-4o-mini',
    label: 'GPT-4o Mini',
    provider: 'OpenAI',
    tier: 'standard',
    supportsTools: true,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 8192,
    contextTokens: 128_000,
    description: 'Reliable low-latency commercial model with strict JSON and tool calling.',
  },
  'anthropic/claude-3.5-haiku': {
    modelId: 'anthropic/claude-3.5-haiku',
    label: 'Claude 3.5 Haiku',
    provider: 'Anthropic',
    tier: 'standard',
    supportsTools: true,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 8192,
    contextTokens: 200_000,
    description: 'Fast instructional clarity and citation-aware synthesis model.',
  },
};

export function getModelCapability(modelId: string): ModelCapabilityProfile {
  const known = MODEL_CAPABILITY_CATALOG[modelId];
  if (known) return known;
  return {
    modelId,
    label: modelId,
    provider: modelId.split('/')[0] ?? 'OpenRouter',
    tier: modelId.endsWith(':free') || modelId === DEFAULT_OPENROUTER_MODEL ? 'free' : 'standard',
    supportsTools: false,
    supportsStructuredOutput: true,
    supportsStreaming: true,
    maxOutputTokens: 4096,
    contextTokens: 32_768,
    description: 'Administrator-configured OpenRouter model.',
  };
}

/**
 * Returns the administrator-permitted list of models available for student selection.
 */
export function getPermittedModelsForUser(platformConfig: AIPlatformConfig): ModelCapabilityProfile[] {
  const configuredIds =
    platformConfig.allowedUserModels && platformConfig.allowedUserModels.length > 0
      ? platformConfig.allowedUserModels
      : [
          platformConfig.defaultModel,
          ...Object.values(platformConfig.taskModels),
          ...platformConfig.fallbackModels,
          DEFAULT_OPENROUTER_MODEL,
        ];
  const uniqueIds = Array.from(new Set(configuredIds.filter(Boolean)));
  return uniqueIds.map(getModelCapability);
}

export interface ResolveModelChainInput {
  taskType: AITaskType;
  platformConfig: AIPlatformConfig;
  userPreferredModelId?: string;
  requireTools?: boolean;
  requireStructuredOutput?: boolean;
  requireStreaming?: boolean;
}

export interface ResolvedModelChain {
  candidates: string[];
  profiles: ModelCapabilityProfile[];
  acceptedUserOverride: boolean;
  userOverrideBlockedReason?: string;
  usesPromptToolFallback: boolean;
}

/**
 * Resolves the ordered candidate model chain while strictly enforcing admin allowlists
 * and capability compatibility (native tools, structured JSON, streaming).
 */
export function resolveModelChain(input: ResolveModelChainInput): ResolvedModelChain {
  const { taskType, platformConfig, userPreferredModelId } = input;
  const adminPrimary =
    platformConfig.taskModels[taskType] ||
    platformConfig.defaultModel ||
    AI_TASK_REGISTRY[taskType].defaultModel;

  const baseCandidates = [
    adminPrimary,
    ...platformConfig.fallbackModels,
    ...AI_TASK_REGISTRY[taskType].fallbackModels,
  ].filter(Boolean);

  let acceptedUserOverride = false;
  let userOverrideBlockedReason: string | undefined;
  const ordered: string[] = [];

  if (userPreferredModelId?.trim()) {
    const requested = userPreferredModelId.trim();
    if (platformConfig.allowUserModelOverride === false) {
      userOverrideBlockedReason = 'Administrator policy has disabled per-user model overrides.';
    } else {
      const permittedIds = new Set(getPermittedModelsForUser(platformConfig).map((m) => m.modelId));
      if (!permittedIds.has(requested)) {
        userOverrideBlockedReason = `Model "${requested}" is not included in the administrator allowlist.`;
      } else {
        acceptedUserOverride = true;
        ordered.push(requested);
      }
    }
  }

  for (const candidate of baseCandidates) {
    if (!ordered.includes(candidate)) {
      ordered.push(candidate);
    }
  }

  const finalList = ordered.length > 0 ? ordered : [DEFAULT_OPENROUTER_MODEL];

  let ranked = [...finalList];
  if (input.requireTools) {
    const toolCapable = ranked.filter((id) => getModelCapability(id).supportsTools);
    const nonTool = ranked.filter((id) => !getModelCapability(id).supportsTools);
    ranked = [...toolCapable, ...nonTool];
  }
  if (input.requireStructuredOutput) {
    const jsonCapable = ranked.filter((id) => getModelCapability(id).supportsStructuredOutput);
    const nonJson = ranked.filter((id) => !getModelCapability(id).supportsStructuredOutput);
    ranked = [...jsonCapable, ...nonJson];
  }
  if (input.requireStreaming) {
    const streamCapable = ranked.filter((id) => getModelCapability(id).supportsStreaming);
    const nonStream = ranked.filter((id) => !getModelCapability(id).supportsStreaming);
    ranked = [...streamCapable, ...nonStream];
  }

  const profiles = ranked.map(getModelCapability);
  const usesPromptToolFallback =
    Boolean(input.requireTools) && !profiles.some((profile) => profile.supportsTools);

  return {
    candidates: ranked,
    profiles,
    acceptedUserOverride,
    userOverrideBlockedReason,
    usesPromptToolFallback,
  };
}
