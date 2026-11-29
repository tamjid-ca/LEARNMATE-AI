/**
 * LearnMate AI — Registers External Web Search & Safe Fetcher into Phase 03 ToolRegistry
 */

import { registerExternalToolHandler } from '../harness/tool-registry.ts';
import { fetchSafeWebpage, SSRFBlockedError } from './safe-fetcher.ts';
import {
  resolveActiveWebSearchAdapter,
  WebSearchUnavailableError,
} from './search-adapter.ts';

let registered = false;

export function ensureWebToolsRegistered(force = false): void {
  if (registered && !force) return;
  registered = true;

  registerExternalToolHandler('web_search', async (args) => {
    const query = typeof args.query === 'string' ? args.query : '';
    const limit = typeof args.limit === 'number' ? args.limit : 4;
    try {
      const adapter = resolveActiveWebSearchAdapter();
      const results = await adapter.search(query, { limit });
      return {
        output: { available: true, provider: adapter.providerName, results },
        summary: `Searched ${adapter.providerName} and found ${results.length} verifiable web source(s).`,
        sourcesCount: results.length,
      };
    } catch (err) {
      if (err instanceof WebSearchUnavailableError) {
        return {
          output: { available: false, reason: err.message, results: [] },
          summary: err.message,
          sourcesCount: 0,
        };
      }
      throw err;
    }
  });

  registerExternalToolHandler('fetch_webpage', async (args) => {
    const url = typeof args.url === 'string' ? args.url : '';
    try {
      const page = await fetchSafeWebpage(url);
      return {
        output: {
          available: true,
          url: page.finalUrl,
          title: page.title,
          retrievedAt: page.retrievedAt,
          content: page.wrappedContent,
        },
        summary: `Safely inspected "${page.title || page.finalUrl}".`,
        sourcesCount: 1,
      };
    } catch (err) {
      if (err instanceof SSRFBlockedError) {
        return {
          output: { available: false, blocked: true, reason: err.message },
          summary: `Blocked unsafe URL: ${err.message}`,
          sourcesCount: 0,
        };
      }
      throw err;
    }
  });
}
