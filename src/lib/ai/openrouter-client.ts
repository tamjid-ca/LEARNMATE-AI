/**
 * LearnMate AI — Centralized Server-Side OpenRouter Gateway Client
 * Enforces SRS Section 4.13 (FR-AI-001, FR-AI-002, FR-AI-005, FR-AI-011) and Section 7.1.
 */

import { DEFAULT_OPENROUTER_BASE_URL, DEFAULT_OPENROUTER_MODEL } from './config.ts';

export interface OpenRouterToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface OpenRouterToolCall {
  id: string;
  name: string;
  argumentsJson: string;
}

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  toolCallId?: string;
  toolCalls?: OpenRouterToolCall[];
}

export interface OpenRouterCompletionRequest {
  model: string;
  messages: OpenRouterMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  responseFormatJson?: boolean;
  tools?: OpenRouterToolDefinition[];
  toolChoice?: 'auto' | 'none';
  signal?: AbortSignal;
}

export interface OpenRouterCompletionResponse {
  content: string;
  modelId: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  toolCalls?: OpenRouterToolCall[];
}

export type OpenRouterTransport = (
  request: OpenRouterCompletionRequest,
) => Promise<OpenRouterCompletionResponse>;

/**
 * Strips any potential API key, Authorization header, or internal secret from error messages
 * before recording in aiUsageLogs or returning to callers.
 */
export function sanitizeProviderError(rawError: unknown): string {
  const msg = rawError instanceof Error ? rawError.message : String(rawError ?? 'Unknown AI error');
  return msg
    .replace(/sk-or-v1-[a-zA-Z0-9_-]+/gi, '[REDACTED_OPENROUTER_KEY]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_MONGODB_URI]')
    .slice(0, 320);
}

export function getOpenRouterServerCredentials(
  env: Record<string, string | undefined> = process.env,
): { apiKey: string | null; baseUrl: string } {
  const apiKey = env.OPENROUTER_API_KEY?.trim() || null;
  const baseUrl = (env.OPENROUTER_BASE_URL?.trim() || DEFAULT_OPENROUTER_BASE_URL).replace(
    /\/+$/,
    '',
  );
  return { apiKey, baseUrl };
}

async function defaultFetchOpenRouterTransport(
  req: OpenRouterCompletionRequest,
): Promise<OpenRouterCompletionResponse> {
  const { apiKey, baseUrl } = getOpenRouterServerCredentials();
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured on the server');
  }

  const controller = new AbortController();
  const timeoutMs = req.timeoutMs ?? 30_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (req.signal) {
    if (req.signal.aborted) {
      controller.abort();
    } else {
      req.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const serializedMessages = req.messages.map((m) => {
    const base: Record<string, unknown> = { role: m.role, content: m.content };
    if (m.name) base.name = m.name;
    if (m.toolCallId) base.tool_call_id = m.toolCallId;
    if (m.toolCalls && m.toolCalls.length > 0) {
      base.tool_calls = m.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.argumentsJson },
      }));
    }
    return base;
  });

  const executeHttpCall = async (
    includeJsonFormat: boolean,
    includeTools: boolean,
  ): Promise<Response> => {
    return fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
        'X-Title': 'LearnMate AI',
      },
      body: JSON.stringify({
        model: req.model || DEFAULT_OPENROUTER_MODEL,
        messages: serializedMessages,
        temperature: req.temperature ?? 0.3,
        max_tokens: req.maxTokens ?? 2000,
        ...(includeJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        ...(includeTools && req.tools && req.tools.length > 0
          ? { tools: req.tools, tool_choice: req.toolChoice ?? 'auto' }
          : {}),
      }),
      signal: controller.signal,
    });
  };

  try {
    let response = await executeHttpCall(
      Boolean(req.responseFormatJson),
      Boolean(req.tools && req.tools.length > 0),
    );

    // Many free models routed via openrouter/free reject response_format or tools with HTTP 400/422.
    if (!response.ok && (response.status === 400 || response.status === 422)) {
      if (req.responseFormatJson || (req.tools && req.tools.length > 0)) {
        response = await executeHttpCall(false, false);
      }
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `OpenRouter HTTP ${response.status}: ${sanitizeProviderError(errorText || response.statusText)}`,
      );
    }

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

    const message = data.choices?.[0]?.message;
    const content = message?.content?.trim() ?? '';
    const toolCalls: OpenRouterToolCall[] = (message?.tool_calls ?? [])
      .filter((tc) => Boolean(tc.function?.name))
      .map((tc, index) => ({
        id: tc.id || `call_${index + 1}`,
        name: String(tc.function?.name),
        argumentsJson: typeof tc.function?.arguments === 'string' ? tc.function.arguments : '{}',
      }));

    if (!content && toolCalls.length === 0) {
      throw new Error('OpenRouter returned an empty completion choice');
    }

    const promptTokens = data.usage?.prompt_tokens ?? 0;
    const completionTokens = data.usage?.completion_tokens ?? 0;
    const totalTokens = data.usage?.total_tokens ?? promptTokens + completionTokens;

    return {
      content,
      modelId: data.model || req.model,
      promptTokens,
      completionTokens,
      totalTokens,
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
    };
  } finally {
    clearTimeout(timer);
    if (req.signal) {
      req.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

let customTransportOverride: OpenRouterTransport | null = null;

export function setOpenRouterTransport(transport: OpenRouterTransport | null): void {
  customTransportOverride = transport;
}

export function getOpenRouterTransport(): OpenRouterTransport {
  return customTransportOverride ?? defaultFetchOpenRouterTransport;
}

/**
 * Formats a completed or streamed text response as a standard Server-Sent Events (SSE) ReadableStream.
 */
export function createSSEStreamFromText(
  text: string,
  modelId: string,
  extraMeta?: Record<string, unknown>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const words = text.split(/(?=\s+)/);
  const chunkSize = Math.max(1, Math.ceil(words.length / 8));

  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < words.length; i += chunkSize) {
        const segment = words.slice(i, i + chunkSize).join('');
        const eventPayload = JSON.stringify({ chunk: segment });
        controller.enqueue(encoder.encode(`data: ${eventPayload}\n\n`));
      }
      const donePayload = JSON.stringify({
        done: true,
        modelId,
        ...(extraMeta ?? {}),
      });
      controller.enqueue(encoder.encode(`data: ${donePayload}\n\n`));
      controller.close();
    },
  });
}
