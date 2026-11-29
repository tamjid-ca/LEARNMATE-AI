/**
 * LearnMate AI — Centralized Task & Tool Policy Router
 * Maps every AI task and durable background job type to approved tool allowlists,
 * bounded execution limits, and caching/validation rules.
 */

import { AI_TASK_REGISTRY } from '../../../lib/ai/config.ts';
import type { AIJobType, AITaskType, AIToolName } from '../../../types/domain.ts';
import type { AIPlatformConfig } from '../ai-repository.ts';

export interface HarnessTaskPolicy {
  taskType: AITaskType;
  allowedTools: readonly AIToolName[];
  maxToolCalls: number;
  defaultTemperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  maxValidationRetries: number;
  requiresStructuredOutput: boolean;
  supportsStreaming: boolean;
  cacheable: boolean;
  supportsUserPersonalization: boolean;
}

export const HARNESS_TASK_POLICIES: Record<AITaskType, HarnessTaskPolicy> = {
  tutor: {
    taskType: 'tutor',
    allowedTools: [
      'lookup_curriculum',
      'lookup_topic_detail',
      'search_uploaded_documents',
      'study_plan_context',
      'web_search',
      'fetch_webpage',
    ],
    maxToolCalls: 3,
    defaultTemperature: AI_TASK_REGISTRY.tutor.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.tutor.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.tutor.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.tutor.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.tutor.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.tutor.supportsStreaming,
    cacheable: true,
    supportsUserPersonalization: true,
  },
  explanation: {
    taskType: 'explanation',
    allowedTools: ['lookup_curriculum', 'lookup_topic_detail', 'search_uploaded_documents'],
    maxToolCalls: 2,
    defaultTemperature: AI_TASK_REGISTRY.explanation.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.explanation.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.explanation.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.explanation.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.explanation.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.explanation.supportsStreaming,
    cacheable: true,
    supportsUserPersonalization: true,
  },
  summarization: {
    taskType: 'summarization',
    allowedTools: ['lookup_topic_detail', 'search_uploaded_documents'],
    maxToolCalls: 2,
    defaultTemperature: AI_TASK_REGISTRY.summarization.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.summarization.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.summarization.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.summarization.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.summarization.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.summarization.supportsStreaming,
    cacheable: true,
    supportsUserPersonalization: true,
  },
  quiz_generation: {
    taskType: 'quiz_generation',
    allowedTools: ['lookup_curriculum', 'lookup_topic_detail', 'search_uploaded_documents'],
    maxToolCalls: 2,
    defaultTemperature: AI_TASK_REGISTRY.quiz_generation.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.quiz_generation.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.quiz_generation.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.quiz_generation.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.quiz_generation.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.quiz_generation.supportsStreaming,
    cacheable: true,
    supportsUserPersonalization: false,
  },
  quiz_evaluation: {
    taskType: 'quiz_evaluation',
    allowedTools: [],
    maxToolCalls: 0,
    defaultTemperature: AI_TASK_REGISTRY.quiz_evaluation.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.quiz_evaluation.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.quiz_evaluation.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.quiz_evaluation.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.quiz_evaluation.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.quiz_evaluation.supportsStreaming,
    cacheable: true,
    supportsUserPersonalization: false,
  },
  flashcards: {
    taskType: 'flashcards',
    allowedTools: ['lookup_topic_detail', 'search_uploaded_documents'],
    maxToolCalls: 2,
    defaultTemperature: AI_TASK_REGISTRY.flashcards.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.flashcards.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.flashcards.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.flashcards.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.flashcards.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.flashcards.supportsStreaming,
    cacheable: true,
    supportsUserPersonalization: false,
  },
  planner: {
    taskType: 'planner',
    allowedTools: ['lookup_curriculum', 'study_plan_context'],
    maxToolCalls: 2,
    defaultTemperature: AI_TASK_REGISTRY.planner.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.planner.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.planner.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.planner.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.planner.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.planner.supportsStreaming,
    cacheable: true,
    supportsUserPersonalization: false,
  },
  document_qa: {
    taskType: 'document_qa',
    allowedTools: ['search_uploaded_documents'],
    maxToolCalls: 2,
    defaultTemperature: AI_TASK_REGISTRY.document_qa.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.document_qa.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.document_qa.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.document_qa.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.document_qa.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.document_qa.supportsStreaming,
    cacheable: false,
    supportsUserPersonalization: true,
  },
  recommendations: {
    taskType: 'recommendations',
    allowedTools: ['lookup_curriculum', 'study_plan_context'],
    maxToolCalls: 2,
    defaultTemperature: AI_TASK_REGISTRY.recommendations.temperature,
    maxOutputTokens: AI_TASK_REGISTRY.recommendations.maxOutputTokens,
    timeoutMs: AI_TASK_REGISTRY.recommendations.timeoutMs,
    maxValidationRetries: AI_TASK_REGISTRY.recommendations.maxValidationRetries,
    requiresStructuredOutput: AI_TASK_REGISTRY.recommendations.requiresStructuredOutput,
    supportsStreaming: AI_TASK_REGISTRY.recommendations.supportsStreaming,
    cacheable: false,
    supportsUserPersonalization: false,
  },
};

export const JOB_TYPE_TO_TASK_TYPE: Record<AIJobType, AITaskType> = {
  material_generation: 'explanation',
  quiz_generation: 'quiz_generation',
  flashcard_generation: 'flashcards',
  planner_advice: 'planner',
  document_ingestion: 'summarization',
  research_answer: 'tutor',
};

export function getTaskPolicy(taskType: AITaskType): HarnessTaskPolicy {
  return HARNESS_TASK_POLICIES[taskType];
}

export function resolveEffectiveTools(params: {
  taskType: AITaskType;
  requestedTools?: readonly AIToolName[];
  userPreferences?: { enableWebSearch?: boolean; useUploadedDocs?: boolean };
  platformConfig?: Pick<AIPlatformConfig, 'disabledTools'>;
  disableTools?: boolean;
}): AIToolName[] {
  if (params.disableTools) {
    return [];
  }

  const policy = getTaskPolicy(params.taskType);
  if (policy.allowedTools.length === 0 || policy.maxToolCalls <= 0) {
    return [];
  }

  const requestedSet = params.requestedTools ? new Set(params.requestedTools) : null;
  const adminDisabledSet = new Set(params.platformConfig?.disabledTools ?? []);
  const allowWeb = Boolean(params.userPreferences?.enableWebSearch);
  const allowDocs = params.userPreferences?.useUploadedDocs !== false;

  return policy.allowedTools.filter((tool) => {
    if (requestedSet && !requestedSet.has(tool)) return false;
    if (adminDisabledSet.has(tool)) return false;
    if ((tool === 'web_search' || tool === 'fetch_webpage') && !allowWeb) return false;
    if (tool === 'search_uploaded_documents' && !allowDocs) return false;
    return true;
  });
}
