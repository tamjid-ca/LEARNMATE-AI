'use client';

import type {
  AICitationStyle,
  AIHarnessMode,
  AIResponseFormat,
  ExplanationDepth,
  SupportedLanguage,
} from '@/types/domain';

export interface AICitationSource {
  id?: string;
  sourceType?: 'curriculum' | 'document' | 'web_search' | 'web_inspected';
  title: string;
  publisher?: string;
  url?: string;
  locator?: string;
  excerpt?: string;
  publishedAt?: string;
  retrievedAt?: string;
  retrievalStatus?: 'verified' | 'snippet_only' | 'unavailable';
}

export interface AIToolActivity {
  toolName: string;
  phaseLabel: string;
  status: 'completed' | 'skipped' | 'error';
  summary: string;
  durationMs?: number;
  sourcesCount?: number;
}

export interface AIMessageView {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  modelId?: string;
  isDocumentGrounded: boolean;
  sourceReferences: AICitationSource[];
  toolActivitySummary?: AIToolActivity[];
  feedbackRating?: 'helpful' | 'unhelpful' | 'flagged';
  createdAt: string;
}

export interface AIModelOption {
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

export interface UserHarnessSettingsView {
  mode: AIHarnessMode;
  customInstructions?: string;
  preferredLanguage: SupportedLanguage;
  explanationDepth: ExplanationDepth;
  responseFormat: AIResponseFormat;
  preferredModelId?: string;
  enableWebSearch: boolean;
  useUploadedDocs: boolean;
  citationStyle: AICitationStyle;
  defaultSubjectId?: string;
  learningObjectives: string[];
}
