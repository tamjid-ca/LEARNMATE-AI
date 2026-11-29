/**
 * LearnMate AI — Production Readiness & Safe Dependency Probes
 * Reports subsystem readiness cleanly without ever exposing secrets or connection strings.
 */

import { connectToDatabase } from '../database/mongoose.ts';
import { getMongooseModel } from '../../models/index.ts';
import { AI_TASK_TYPES, COLLECTION_NAMES } from '../../types/domain.ts';

export interface HealthReadinessReport {
  service: string;
  state: string;
  status: 'ok' | 'degraded';
  registeredCollections: number;
  registeredAITasks: number;
  timestamp: string;
  checks: {
    database: {
      configured: boolean;
      status: 'connected' | 'configured' | 'not_configured' | 'unreachable';
      latencyMs?: number;
    };
    aiGateway: {
      openrouterConfigured: boolean;
      defaultModel: string;
    };
    storage: {
      provider: 'vercel_blob' | 'local_fallback';
      blobConfigured: boolean;
    };
    rag: {
      retrievalMode: 'vector_hybrid' | 'keyword';
      embeddingsConfigured: boolean;
      vectorIndexConfigured: boolean;
    };
    webSearch: {
      configured: boolean;
      provider: 'tavily' | 'brave' | 'none';
    };
    security: {
      authSecretConfigured: boolean;
      cronSecretConfigured: boolean;
    };
  };
}

export interface BuildHealthReadinessOptions {
  deep?: boolean;
  env?: Record<string, string | undefined>;
  pingDatabase?: () => Promise<number>;
}

async function defaultPingDatabase(): Promise<number> {
  const startedAt = Date.now();
  await connectToDatabase();
  const AppSettingsModel = getMongooseModel('appSettings');
  await AppSettingsModel.countDocuments({});
  return Date.now() - startedAt;
}

export async function buildHealthReadinessReport(
  options: BuildHealthReadinessOptions = {},
): Promise<HealthReadinessReport> {
  const env = options.env ?? process.env;
  const mongoConfigured = Boolean(env.MONGODB_URI?.trim());
  const openrouterConfigured = Boolean(env.OPENROUTER_API_KEY?.trim());
  const defaultModel = env.OPENROUTER_DEFAULT_MODEL?.trim() || 'openrouter/free';
  const blobConfigured = Boolean(env.BLOB_READ_WRITE_TOKEN?.trim());

  const embeddingsConfigured = Boolean(
    env.AI_EMBEDDING_MODEL?.trim() || env.OPENROUTER_EMBEDDING_MODEL?.trim(),
  );
  const vectorIndexConfigured = Boolean(env.ATLAS_VECTOR_INDEX_NAME?.trim());
  const retrievalMode: 'vector_hybrid' | 'keyword' =
    embeddingsConfigured && vectorIndexConfigured ? 'vector_hybrid' : 'keyword';

  const tavilyConfigured = Boolean(env.TAVILY_API_KEY?.trim());
  const braveConfigured = Boolean(env.BRAVE_SEARCH_API_KEY?.trim());
  const webSearchProvider: 'tavily' | 'brave' | 'none' = tavilyConfigured
    ? 'tavily'
    : braveConfigured
      ? 'brave'
      : 'none';

  const authSecretConfigured = (env.AUTH_SECRET?.trim().length ?? 0) >= 16;
  const cronSecretConfigured = Boolean(env.CRON_SECRET?.trim());

  let dbStatus: 'connected' | 'configured' | 'not_configured' | 'unreachable' = mongoConfigured
    ? 'configured'
    : 'not_configured';
  let dbLatencyMs: number | undefined;
  let overallStatus: 'ok' | 'degraded' = 'ok';

  if (options.deep) {
    if (!mongoConfigured) {
      dbStatus = 'not_configured';
      overallStatus = 'degraded';
    } else {
      try {
        const pingFn = options.pingDatabase ?? defaultPingDatabase;
        dbLatencyMs = await pingFn();
        dbStatus = 'connected';
      } catch {
        dbStatus = 'unreachable';
        overallStatus = 'degraded';
      }
    }
  }

  return {
    service: 'LearnMate AI',
    state: '13',
    status: overallStatus,
    registeredCollections: COLLECTION_NAMES.length,
    registeredAITasks: AI_TASK_TYPES.length,
    timestamp: new Date().toISOString(),
    checks: {
      database: {
        configured: mongoConfigured,
        status: dbStatus,
        ...(dbLatencyMs !== undefined ? { latencyMs: dbLatencyMs } : {}),
      },
      aiGateway: {
        openrouterConfigured,
        defaultModel,
      },
      storage: {
        provider: blobConfigured ? 'vercel_blob' : 'local_fallback',
        blobConfigured,
      },
      rag: {
        retrievalMode,
        embeddingsConfigured,
        vectorIndexConfigured,
      },
      webSearch: {
        configured: webSearchProvider !== 'none',
        provider: webSearchProvider,
      },
      security: {
        authSecretConfigured,
        cronSecretConfigured,
      },
    },
  };
}
