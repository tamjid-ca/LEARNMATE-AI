/**
 * LearnMate AI — External Web Search Adapters (Tavily & Brave Search)
 * Provider-independent search abstraction returning normalized verified citations,
 * never fabricating external sources when keys are unconfigured or requests fail.
 */

export interface NormalizedWebSearchResult {
  title: string;
  url: string;
  publisher: string;
  snippet: string;
  publishedAt?: string;
  retrievedAt: string;
}

export interface WebSearchOptions {
  limit?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface WebSearchAdapter {
  readonly providerName: string;
  search(query: string, options?: WebSearchOptions): Promise<NormalizedWebSearchResult[]>;
}

export class WebSearchUnavailableError extends Error {
  readonly code = 'WEB_SEARCH_UNAVAILABLE';

  constructor(message = 'Live web search is not configured on the server.') {
    super(message);
    this.name = 'WebSearchUnavailableError';
  }
}

function extractPublisherDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '') || 'web';
  } catch {
    return 'web';
  }
}

function createCombinedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onAbort);
    },
  };
}

export class TavilyWebSearchAdapter implements WebSearchAdapter {
  readonly providerName = 'tavily';
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async search(query: string, options?: WebSearchOptions): Promise<NormalizedWebSearchResult[]> {
    const limit = Math.max(1, Math.min(options?.limit ?? 5, 8));
    const timeoutMs = options?.timeoutMs ?? 8_000;
    const { signal, cleanup } = createCombinedSignal(timeoutMs, options?.signal);

    try {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: this.apiKey,
          query,
          search_depth: 'basic',
          max_results: limit,
          include_answer: false,
        }),
        signal,
      });

      if (!response.ok) {
        throw new Error(`Tavily HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        results?: Array<{
          title?: string;
          url?: string;
          content?: string;
          published_date?: string;
        }>;
      };
      const retrievedAt = new Date().toISOString();

      return (data.results ?? [])
        .filter((r) => Boolean(r.url && /^https?:\/\//i.test(r.url)))
        .slice(0, limit)
        .map((r) => ({
          title: (r.title || extractPublisherDomain(r.url!)).trim(),
          url: r.url!.trim(),
          publisher: extractPublisherDomain(r.url!),
          snippet: (r.content || '').trim().slice(0, 500),
          ...(r.published_date ? { publishedAt: r.published_date } : {}),
          retrievedAt,
        }));
    } finally {
      cleanup();
    }
  }
}

export class BraveWebSearchAdapter implements WebSearchAdapter {
  readonly providerName = 'brave';
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async search(query: string, options?: WebSearchOptions): Promise<NormalizedWebSearchResult[]> {
    const limit = Math.max(1, Math.min(options?.limit ?? 5, 8));
    const timeoutMs = options?.timeoutMs ?? 8_000;
    const { signal, cleanup } = createCombinedSignal(timeoutMs, options?.signal);

    try {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', query);
      url.searchParams.set('count', String(limit));

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': this.apiKey,
        },
        signal,
      });

      if (!response.ok) {
        throw new Error(`Brave Search HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        web?: {
          results?: Array<{
            title?: string;
            url?: string;
            description?: string;
            page_age?: string;
          }>;
        };
      };
      const retrievedAt = new Date().toISOString();

      return (data.web?.results ?? [])
        .filter((r) => Boolean(r.url && /^https?:\/\//i.test(r.url)))
        .slice(0, limit)
        .map((r) => ({
          title: (r.title || extractPublisherDomain(r.url!)).trim(),
          url: r.url!.trim(),
          publisher: extractPublisherDomain(r.url!),
          snippet: (r.description || '').trim().slice(0, 500),
          ...(r.page_age ? { publishedAt: r.page_age } : {}),
          retrievedAt,
        }));
    } finally {
      cleanup();
    }
  }
}

let customSearchAdapterOverride: WebSearchAdapter | null = null;

export function setWebSearchAdapterOverride(adapter: WebSearchAdapter | null): void {
  customSearchAdapterOverride = adapter;
}

export function resolveActiveWebSearchAdapter(
  env: Record<string, string | undefined> = process.env,
): WebSearchAdapter {
  if (customSearchAdapterOverride) {
    return customSearchAdapterOverride;
  }
  const tavilyKey = env.TAVILY_API_KEY?.trim();
  if (tavilyKey) {
    return new TavilyWebSearchAdapter(tavilyKey);
  }
  const braveKey = env.BRAVE_SEARCH_API_KEY?.trim();
  if (braveKey) {
    return new BraveWebSearchAdapter(braveKey);
  }
  throw new WebSearchUnavailableError(
    'Live web search provider is not configured (set TAVILY_API_KEY or BRAVE_SEARCH_API_KEY).',
  );
}

/**
 * Heuristic check to determine whether a tutor query warrants live web search
 * when automatic research is enabled in user harness settings.
 */
export function shouldTriggerAutoWebSearch(prompt: string): boolean {
  const q = prompt.toLowerCase();
  return /\b(latest|recent|current|today|2025|2026|2027|circular|notice|syllabus update|admission date|bcs update|verify online|web search|look up online|news)\b/.test(
    q,
  );
}
