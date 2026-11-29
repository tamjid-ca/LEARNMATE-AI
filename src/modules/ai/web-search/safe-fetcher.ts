/**
 * LearnMate AI — SSRF-Safe Public Webpage Fetcher & HTML Sanitizer
 * Blocks loopback, RFC1918 private networks, link-local / cloud metadata IPs,
 * unsafe schemes, DNS-rebinding private addresses, and blind redirects.
 */

import { lookup } from 'node:dns/promises';
import net from 'node:net';

export class SSRFBlockedError extends Error {
  readonly code = 'SSRF_BLOCKED';

  constructor(message: string) {
    super(message);
    this.name = 'SSRFBlockedError';
  }
}

export type DnsLookupFn = (hostname: string) => Promise<string[]>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const results = await lookup(hostname, { all: true });
  return results.map((entry) => entry.address);
};

function normalizeIpString(raw: string): string {
  return raw.trim().replace(/^\[|\]$/g, '').split('%')[0]?.toLowerCase() ?? '';
}

function isBlockedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved (240/4, 255.255.255.255)
  return false;
}

/**
 * Checks whether an IPv4 or IPv6 literal belongs to loopback, private, link-local,
 * metadata, multicast, or unspecified ranges.
 */
export function isPrivateOrBlockedIp(rawIp: string): boolean {
  const ip = normalizeIpString(rawIp);
  if (!ip) return true;

  if (net.isIPv4(ip)) {
    return isBlockedIPv4(ip);
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    const expandedZero = ip.replace(/:/g, '');
    if (/^0+$/.test(expandedZero) || /^0+1$/.test(expandedZero)) return true;

    // Dotted IPv4-mapped ::ffff:127.0.0.1
    const dottedMapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (dottedMapped?.[1]) {
      return isBlockedIPv4(dottedMapped[1]);
    }

    // Hex IPv4-mapped ::ffff:7f00:1
    const hexMapped = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMapped) {
      const hi = parseInt(hexMapped[1]!, 16);
      const lo = parseInt(hexMapped[2]!, 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isBlockedIPv4(ipv4);
    }

    const firstGroupHex = ip.split(':')[0] || '0';
    const firstWord = parseInt(firstGroupHex, 16);
    if (Number.isNaN(firstWord)) return true;
    if ((firstWord & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique local address
    if ((firstWord & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-local
    if ((firstWord & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

/**
 * Validates URL scheme, rejects credentials and local domains, resolves DNS,
 * and ensures every resolved IP is publicly routable.
 */
export async function assertSafePublicUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn = defaultDnsLookup,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SSRFBlockedError('Invalid webpage URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SSRFBlockedError(`Unsupported URL scheme "${parsed.protocol}". Only HTTP/HTTPS allowed.`);
  }

  if (parsed.username || parsed.password) {
    throw new SSRFBlockedError('URLs containing embedded credentials are not permitted.');
  }

  const hostname = normalizeIpString(parsed.hostname);
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new SSRFBlockedError(`Blocked internal or localhost target "${hostname}".`);
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new SSRFBlockedError(`Blocked private or reserved IP address "${hostname}".`);
    }
    return parsed;
  }

  let resolvedIps: string[];
  try {
    resolvedIps = await dnsLookup(hostname);
  } catch {
    throw new SSRFBlockedError(`Unable to resolve DNS for target "${hostname}".`);
  }

  if (!resolvedIps || resolvedIps.length === 0) {
    throw new SSRFBlockedError(`No public DNS records resolved for "${hostname}".`);
  }

  for (const ip of resolvedIps) {
    if (isPrivateOrBlockedIp(ip)) {
      throw new SSRFBlockedError(
        `DNS resolution for "${hostname}" targeted blocked internal IP "${ip}".`,
      );
    }
  }

  return parsed;
}

export function extractReadableTextFromHtml(html: string): { title?: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch?.[1]?.replace(/\s+/g, ' ').trim();

  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|object|embed)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  const lines = stripped
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  return {
    ...(rawTitle ? { title: rawTitle } : {}),
    text: lines.join('\n').slice(0, 12_000),
  };
}

export function wrapUntrustedWebSource(url: string, retrievedAt: string, text: string): string {
  const escaped = text.replace(/<\/?untrusted_web_source[^>]*>/gi, '[escaped_tag]');
  return `<untrusted_web_source url="${url}" retrieved_at="${retrievedAt}">\n${escaped}\n</untrusted_web_source>`;
}

export interface SafeWebpageFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  dnsLookup?: DnsLookupFn;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export interface SafeWebpageResult {
  url: string;
  finalUrl: string;
  title?: string;
  text: string;
  wrappedContent: string;
  retrievedAt: string;
}

const DEFAULT_MAX_BYTES = 1_572_864; // 1.5 MB
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_REDIRECTS = 3;

/**
 * Fetches a public HTML/text webpage safely with manual hop-by-hop redirect validation,
 * bounded timeout, strict size caps, and prompt-injection delimiter wrapping.
 */
export async function fetchSafeWebpage(
  rawUrl: string,
  options?: SafeWebpageFetchOptions,
): Promise<SafeWebpageResult> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = options?.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const dnsLookup = options?.dnsLookup ?? defaultDnsLookup;
  const fetchFn = options?.fetchImpl ?? fetch;

  let currentUrl = (await assertSafePublicUrl(rawUrl, dnsLookup)).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    let response: Response | null = null;
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      response = await fetchFn(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'text/html, text/plain, application/xhtml+xml;q=0.9',
          'User-Agent': 'LearnMateAI-SafeResearchBot/1.0',
        },
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new SSRFBlockedError('Redirect response missing Location header.');
        }
        if (hop >= maxRedirects) {
          throw new SSRFBlockedError(`Exceeded maximum redirect hops (${maxRedirects}).`);
        }
        const resolvedRedirect = new URL(location, currentUrl).toString();
        currentUrl = (await assertSafePublicUrl(resolvedRedirect, dnsLookup)).toString();
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      throw new Error(`Webpage fetch failed with status ${response?.status ?? 'unknown'}`);
    }

    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (
      contentType &&
      !contentType.includes('text/') &&
      !contentType.includes('application/xhtml+xml')
    ) {
      throw new SSRFBlockedError(`Unsupported webpage content-type "${contentType}".`);
    }

    const headerLen = Number(response.headers.get('content-length') ?? '0');
    if (Number.isFinite(headerLen) && headerLen > maxBytes) {
      throw new SSRFBlockedError(`Webpage exceeds max response byte limit (${maxBytes}).`);
    }

    let rawBody = '';
    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let totalRead = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalRead += value.byteLength;
          if (totalRead > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new SSRFBlockedError(`Webpage stream exceeded ${maxBytes} bytes.`);
          }
          rawBody += decoder.decode(value, { stream: true });
        }
      }
      rawBody += decoder.decode();
    } else {
      rawBody = await response.text();
      if (Buffer.byteLength(rawBody, 'utf8') > maxBytes) {
        throw new SSRFBlockedError(`Webpage body exceeded ${maxBytes} bytes.`);
      }
    }

    const extracted = extractReadableTextFromHtml(rawBody);
    const retrievedAt = new Date().toISOString();
    const wrappedContent = wrapUntrustedWebSource(currentUrl, retrievedAt, extracted.text);

    return {
      url: rawUrl,
      finalUrl: currentUrl,
      ...(extracted.title ? { title: extracted.title } : {}),
      text: extracted.text,
      wrappedContent,
      retrievedAt,
    };
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onAbort);
  }
}
