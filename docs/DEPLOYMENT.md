# LearnMate AI — Deployment & Operations Guide

## 1. Target Infrastructure

- **Hosting & Compute**: Vercel (Next.js 15 App Router on Node.js runtime, configured in [`vercel.json`](../vercel.json))
- **Database**: MongoDB Atlas (M0/M10+ replica set with pooled serverless connections in `src/lib/database/mongoose.ts`)
- **AI Gateway**: OpenRouter (`https://openrouter.ai/api/v1`) routed through centralized `AIHarnessManager`
- **Object Storage**: Vercel Blob (`@vercel/blob` / `@vercel/blob/client` direct upload under `users/<userId>/docs/`) with local memory fallback in dev/tests
- **Live Web Research (Optional)**: Tavily or Brave Search API with SSRF-safe page fetcher

## 2. Environment Variables

All required and optional environment variables are documented in [`.env.example`](../.env.example). Never expose server-only credentials with `NEXT_PUBLIC_`.

| Variable | Scope | Required | Purpose |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Server/Build | Yes | `development`, `test`, or `production` |
| `NEXT_PUBLIC_APP_URL` | Public | Yes | Canonical base URL of the deployment |
| `MONGODB_URI` | Server-only | Yes | MongoDB Atlas connection string |
| `AUTH_SECRET` | Server-only | Yes | Minimum 32-byte secret for HMAC session & action tokens |
| `OPENROUTER_API_KEY` | Server-only | Yes (for AI) | OpenRouter API authentication key |
| `OPENROUTER_BASE_URL` | Server-only | Yes | Defaults to `https://openrouter.ai/api/v1` |
| `OPENROUTER_DEFAULT_MODEL` | Server-only | Yes | Defaults to `openrouter/free` |
| `OPENROUTER_SITE_URL` | Server-only | No | HTTP-Referer header for OpenRouter analytics |
| `OPENROUTER_APP_NAME` | Server-only | No | X-Title header (`LearnMate AI`) |
| `AI_MODEL_*` | Server-only | No | Optional per-task OpenRouter model overrides |
| `BLOB_READ_WRITE_TOKEN` | Server-only | Prod RAG Upload | Vercel Blob token for `@vercel/blob/client` uploads (`LocalMemoryStorageAdapter` fallback locally) |
| `CRON_SECRET` | Server-only | Prod Jobs | Bearer secret authenticating Vercel Cron (`/api/v1/jobs/process`) |
| `AI_EMBEDDING_PROVIDER` | Server-only | Optional Vector RAG | Embedding provider (`openrouter`) |
| `AI_EMBEDDING_MODEL` | Server-only | Optional Vector RAG | Embedding model slug; when unset alongside index, RAG runs honestly in `keyword` mode |
| `AI_EMBEDDING_API_KEY` | Server-only | Optional Vector RAG | Dedicated embedding API key (falls back to `OPENROUTER_API_KEY`) |
| `ATLAS_VECTOR_INDEX_NAME` | Server-only | Optional Vector RAG | MongoDB Atlas Vector Search index name on `documentChunks` |
| `TAVILY_API_KEY` | Server-only | Optional Web Search | Enables live Tavily web search tool in AI Tutor |
| `BRAVE_SEARCH_API_KEY` | Server-only | Optional Web Search | Alternative web search provider when Tavily is unset |
| `LOG_LEVEL` | Server-only | No | `debug`, `info`, `warn`, or `error` |

## 3. Vercel Configuration (`vercel.json`) & Serverless Setup

- **Scheduled Cron Recovery**: `vercel.json` triggers `GET /api/v1/jobs/process?limit=10` daily (`0 0 * * *`, Vercel Hobby-compatible; can be shortened to `*/5 * * * *` on Vercel Pro) using Vercel's `Authorization: Bearer $CRON_SECRET` header (`timingSafeEqual`-verified).
- **Function Timeouts**: Long-running AI streaming, quiz/material/flashcard/planner generation, binary RAG ingestion/Q&A, and job processor routes are configured with `maxDuration: 60`.
- **Binary PDF Extraction (`next.config.mjs`)**: `serverExternalPackages: ['unpdf']` ensures PDF extraction works cleanly inside Vercel Node.js functions.
- **Security Headers**: `vercel.json` enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS, and `Cache-Control: no-store` on `/api/v1/*`.

## 4. Database Setup, Indexes & Optional Atlas Vector Search

Run these idempotent CLI commands against staging or production before opening traffic (never drops collections or overwrites student records):

```bash
npm run db:indexes              # Synchronizes all 30 Mongoose schema indexes
npm run db:seed                 # Upserts global 6-tier curriculum & default AI prompt templates
npm run db:migrate -- --dry-run # Verifies Phase 01 custom education migration state
npm run db:migrate              # Applies custom education backfill/indexes if pending
```

To enable semantic hybrid retrieval (`rag.retrievalMode: "vector_hybrid"`) instead of keyword fallback, create a Vector Search index on the `documentChunks` collection in MongoDB Atlas matching your embedding dimensions (e.g., `1536` for `text-embedding-3-small`):

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 1536,
      "similarity": "cosine"
    },
    { "type": "filter", "path": "userId" },
    { "type": "filter", "path": "materialId" }
  ]
}
```

Then set `AI_EMBEDDING_MODEL` and `ATLAS_VECTOR_INDEX_NAME` in Vercel Environment Variables.

## 5. Pre-Release Verification & Production Smoke Checklist

1. **Automated Pre-Flight Gate**:
   ```bash
   npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e
   ```
2. **Readiness Probes**:
   - `GET /api/v1/health` -> `200 OK`, `registeredCollections: 30`, `registeredAITasks: 9`, configuration booleans accurate, **zero secret leakage**.
   - `GET /api/v1/health?deep=1` -> `200 OK`, `checks.database.status: "connected"` (live MongoDB ping).
3. **Production Smoke Journey**:
   - Register student -> complete onboarding -> create a custom subject/label in `/settings/education` -> run Tutor question -> generate & submit Quiz (verify score + weak-topic analysis) -> upload PDF/TXT on `/documents` -> query `/api/v1/documents/[documentId]` Q&A citations -> verify Cron worker (`/api/v1/jobs/process`).
4. **Deployment Authorization Gate**: Obtain explicit user confirmation before running `vercel --prod` or promoting a production release.
