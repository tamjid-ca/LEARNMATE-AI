# LearnMate AI — AI Integration, Harness & RAG Architecture

## 1. Centralized Agentic AI Harness (`src/modules/ai/harness/`)

All AI workflows across Tutor, Study Materials, Quizzes, Flashcards, Study Planner, Documents, and Recommendations route exclusively through `AIHarnessManager` (`src/modules/ai/harness/harness-manager.ts`) backed by OpenRouter (`https://openrouter.ai/api/v1`, default `OPENROUTER_DEFAULT_MODEL=openrouter/free`).

- **`ModelRouter` (`model-router.ts`)**: Capability-aware model selection (`streaming`, `structuredJson`, `toolCalling`, `longContext`, `reasoning`) filtered against the admin-configured model allowlist and student `userHarnessSettings.preferredModelId`.
- **`TaskRouter` (`task-router.ts`)**: Enforces per-task policies, temperature/token caps, permitted tool sets, and fallback chains across all 9 task types (`tutor`, `explanation`, `summarization`, `quiz_generation`, `quiz_evaluation`, `flashcards`, `planner`, `document_qa`, `recommendations`).
- **`ToolRegistry` (`tool-registry.ts`)**: Typed Zod-validated tool invocation loop (bounded steps/iterations) scoping every user-owned tool (`search_uploaded_documents`, `lookup_curriculum_topic`, `get_student_study_context`, `web_search`, `fetch_webpage`) to the authenticated `userId`.
- **`WebSearchAdapter` & SSRF-Safe Fetcher (`src/modules/ai/web-search/`)**: Supports `TavilyWebSearchAdapter` (`TAVILY_API_KEY`) and `BraveWebSearchAdapter` (`BRAVE_SEARCH_API_KEY`) with `WebSearchUnavailableError` graceful degradation; `fetchSafeWebpage` blocks loopback, RFC1918 private networks, IPv6 unique-local/link-local ranges, cloud metadata hosts (`169.254.169.254`), DNS rebinding, unsafe schemes/redirects, and wraps retrieved page excerpts in `<untrusted_web_source>` tags.
- **Durable `aiJobs` Worker (`job-repository.ts`, `job-worker.ts`)**: Lease-locked MongoDB background queue (`/api/v1/jobs`, `/api/v1/jobs/[jobId]`, `/api/v1/jobs/process`) supporting exponential retry backoff, idempotency keys, and `CRON_SECRET` timing-safe bearer authentication.

## 2. Structured Output Validation & Resilience

1. **Schema Validation**: All structured tasks validate parsed JSON against task-specific Zod schemas before persisting.
2. **Bounded Repair / Retry**: Malformed JSON or free-model `response_format` rejections retry cleanly within bounded retry budgets and fallback model chains; Study Materials includes Markdown-to-structured fallback, and Quiz Short-Answer evaluation falls back deterministically when an external grader fails.
3. **Quotas, Caching & Telemetry**: Per-user daily quotas, harness cache keys, and sanitized `aiUsageLogs` (recording `toolsInvoked` and `jobId` without exposing secrets) protect availability.

## 3. Vercel-Compatible Binary RAG & Security Boundaries

1. **Direct Blob + Multipart Binary Upload (`src/lib/storage/adapter.ts`)**:
   - Production uses `@vercel/blob/client` direct browser upload via `/api/v1/documents/upload-token` scoped strictly under `users/<userId>/docs/` (`assertSafeUserStoragePath`) and verified against `.blob.vercel-storage.com` (`assertTrustedVercelBlobUrl`).
   - Local development / unconfigured Blob falls back seamlessly to multipart binary `FormData` upload via `LocalMemoryStorageAdapter`.
2. **Binary Extraction & Deduplication (`src/modules/documents/rag-engine.ts`)**:
   - `extractReadableTextFromBuffer` parses real binary PDFs (`unpdf` with `serverExternalPackages: ['unpdf']`), binary ZIP-compressed `.docx` XML (`jszip`), and normalized UTF-8 `.txt`, failing cleanly on encrypted, empty, or corrupted files.
   - SHA-256 `contentSha256` detects per-user duplicates and tracks durable `aiJobs` `document_ingestion` stages (`uploaded -> extracting -> chunking -> indexing -> ready | failed`).
3. **Vector Hybrid & Honest Keyword Fallback**:
   - Embeddings activate when `AI_EMBEDDING_PROVIDER`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_API_KEY`, and `ATLAS_VECTOR_INDEX_NAME` are configured for MongoDB Atlas `$vectorSearch`; otherwise retrieval runs transparently in `keyword` mode without faking vector status.
   - Retrieved chunks are filtered strictly by `userId` and wrapped inside `<untrusted_document_chunk>` delimiters with prompt-injection neutralization (`[neutralized_directive]`).
