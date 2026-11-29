import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GET as healthRoute } from '../src/app/api/v1/health/route.ts';
import { buildHealthReadinessReport } from '../src/lib/health/readiness.ts';

describe('State 13 — Deployment Config, Readiness Health & Environment Hygiene', () => {
  it('validates vercel.json cron schedule, security headers, API no-store cache, and 60s function maxDuration', () => {
    const raw = readFileSync(join(process.cwd(), 'vercel.json'), 'utf8');
    const config = JSON.parse(raw) as {
      crons?: Array<{ path: string; schedule: string }>;
      functions?: Record<string, { maxDuration?: number }>;
      headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };

    expect(config.crons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: expect.stringContaining('/api/v1/jobs/process'),
          schedule: '*/5 * * * *',
        }),
      ]),
    );

    expect(
      config.functions?.['src/app/api/v1/tutor/conversations/[conversationId]/messages/route.ts']
        ?.maxDuration,
    ).toBe(60);
    expect(config.functions?.['src/app/api/v1/documents/route.ts']?.maxDuration).toBe(60);
    expect(config.functions?.['src/app/api/v1/jobs/process/route.ts']?.maxDuration).toBe(60);

    const globalHeaders = config.headers?.find((h) => h.source === '/(.*)')?.headers ?? [];
    expect(globalHeaders).toEqual(
      expect.arrayContaining([
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ]),
    );

    const apiHeaders = config.headers?.find((h) => h.source === '/api/v1/(.*)')?.headers ?? [];
    expect(apiHeaders).toEqual(
      expect.arrayContaining([{ key: 'Cache-Control', value: 'no-store' }]),
    );
  });

  it('returns shallow health readiness with 30 collections, 9 AI tasks, and never leaks secrets', async () => {
    const fakeSecretEnv = {
      MONGODB_URI: 'mongodb+srv://admin:supersecretpw@cluster.mongodb.net/learnmate',
      AUTH_SECRET: 'super-secret-auth-key-at-least-32-bytes',
      OPENROUTER_API_KEY: 'sk-or-v1-live-secret-token',
      OPENROUTER_DEFAULT_MODEL: 'openrouter/free',
      BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_secret_token',
      CRON_SECRET: 'cron-super-secret-token',
      TAVILY_API_KEY: 'tvly-secret-key',
      AI_EMBEDDING_MODEL: 'text-embedding-3-small',
      ATLAS_VECTOR_INDEX_NAME: 'doc_chunks_vec',
    };

    const report = await buildHealthReadinessReport({ deep: false, env: fakeSecretEnv });
    expect(report.state).toBe('13');
    expect(report.status).toBe('ok');
    expect(report.registeredCollections).toBe(30);
    expect(report.registeredAITasks).toBe(9);
    expect(report.checks).toEqual({
      database: { configured: true, status: 'configured' },
      aiGateway: { openrouterConfigured: true, defaultModel: 'openrouter/free' },
      storage: { provider: 'vercel_blob', blobConfigured: true },
      rag: {
        retrievalMode: 'vector_hybrid',
        embeddingsConfigured: true,
        vectorIndexConfigured: true,
      },
      webSearch: { configured: true, provider: 'tavily' },
      security: { authSecretConfigured: true, cronSecretConfigured: true },
    });

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('supersecretpw');
    expect(serialized).not.toContain('super-secret-auth-key');
    expect(serialized).not.toContain('sk-or-v1-live-secret-token');
    expect(serialized).not.toContain('vercel_blob_rw_secret_token');
    expect(serialized).not.toContain('cron-super-secret-token');
    expect(serialized).not.toContain('tvly-secret-key');

    const res = await healthRoute(new Request('http://127.0.0.1/api/v1/health'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('supports deep readiness probe: 200 when database ping succeeds and 503 degraded when database is unreachable', async () => {
    const okReport = await buildHealthReadinessReport({
      deep: true,
      env: { MONGODB_URI: 'mongodb+srv://ok', AUTH_SECRET: '0123456789abcdef0123456789abcdef' },
      pingDatabase: async () => 14,
    });
    expect(okReport.status).toBe('ok');
    expect(okReport.checks.database).toEqual({
      configured: true,
      status: 'connected',
      latencyMs: 14,
    });

    const degradedReport = await buildHealthReadinessReport({
      deep: true,
      env: { MONGODB_URI: 'mongodb+srv://down' },
      pingDatabase: async () => {
        throw new Error('MongoServerSelectionError');
      },
    });
    expect(degradedReport.status).toBe('degraded');
    expect(degradedReport.checks.database).toEqual({
      configured: true,
      status: 'unreachable',
    });
  });

  it('documents all production env variables in .env.example without real secret values', () => {
    const envExample = readFileSync(join(process.cwd(), '.env.example'), 'utf8');
    const requiredKeys = [
      'MONGODB_URI',
      'AUTH_SECRET',
      'OPENROUTER_API_KEY',
      'BLOB_READ_WRITE_TOKEN',
      'CRON_SECRET',
      'AI_EMBEDDING_PROVIDER',
      'AI_EMBEDDING_MODEL',
      'AI_EMBEDDING_API_KEY',
      'ATLAS_VECTOR_INDEX_NAME',
      'TAVILY_API_KEY',
      'BRAVE_SEARCH_API_KEY',
    ];
    for (const key of requiredKeys) {
      expect(envExample).toContain(`${key}=`);
    }
    expect(envExample).not.toMatch(/sk-or-v1-[a-zA-Z0-9]{10,}/);
  });
});
