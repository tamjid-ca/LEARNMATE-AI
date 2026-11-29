# LearnMate AI — Remediation Context

## Current Status
CURRENT_PHASE: 03
STATUS: COMPLETE

> **Baseline Note:** Original SRS States 00–12 are COMPLETE at commit `d83eee5`. Original **State 13 (Deployment and Production Readiness)** will execute immediately after Remediation Phases `01`–`09` complete.

## Permanent Specification
- Requirements: [docs/PROJECT_SRS.md](docs/PROJECT_SRS.md)
- Architecture & ADRs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DECISIONS.md](docs/DECISIONS.md)

## Remediation Audit
[docs/REMEDIATION_AUDIT.md](docs/REMEDIATION_AUDIT.md)

## Remediation Plan
[docs/REMEDIATION_PLAN.md](docs/REMEDIATION_PLAN.md)

## Current Issues
1. **AI Tutor Lacks Web Research & AI Elements**: Lacks external web search adapter, SSRF-safe webpage fetcher, verifiable external citations, `Sources`/`InlineCitation`/`Tool` AI Elements, and stop/regenerate controls (scheduled for **Phase 04**).
2. **Workflow Polish Gaps**: Study Materials (`/materials`), Flashcards (`/flashcards`), and Study Planner (`/planner`) need guided wizards, 3D card flip/real review timer, and harness integration (scheduled for **Phases 05–07**).
3. **Vercel-Incompatible RAG Pipeline**: Client `file.text()` + JSON upload, missing `@vercel/blob` storage adapter, regex extraction, inline sync processing, and embedding env mismatch (scheduled for **Phase 08**).

## Completed Phases
- **Original SRS States 00–12 (COMPLETE — `d83eee5`)**: Next.js 15 App Router baseline, Auth/RBAC, Global Curriculum CMS, OpenRouter gateway, Tutor/Materials, Quizzes, SM-2 Flashcards, Documents/RAG baseline, Deterministic Planner, Analytics/Notifications, Error hardening.
- **Phase 00 — Existing Project Audit and Remediation Planning (COMPLETE — `9f57417`)**: Full codebase & official docs audit (`docs/REMEDIATION_AUDIT.md`, `docs/REMEDIATION_PLAN.md`).
- **Phase 01 — Custom Education System and Data Architecture (COMPLETE — `56b6349`)**:
  - Extended schemas in `src/types/domain.ts`, `src/lib/database/schema-registry.ts`, and `src/modules/curriculum/seed-data.ts` across all 6 curriculum collections (`scope: 'global' | 'custom'`, `ownerUserId`, `isArchived`, flexible optional `educationLevelId`, custom system/exam/subject/chapter fields) plus 28th collection `educationLabelConfigs`.
  - Created client-safe terminology/hierarchy presets (`src/config/education-presets.ts`) decoupling UI labels from entity records.
  - Built idempotent migration helper & CLI script (`src/lib/database/migrations/custom-education-migration.ts`, `scripts/migrate-custom-education.ts`) and executed against live MongoDB Atlas.
  - Implemented `src/lib/validators/custom-education.ts`, `src/modules/curriculum/custom-education-service.ts`, and 14 API endpoints (`/api/v1/education/*`) with strict ownership isolation & safe cascade/unlink rules.
  - Integrated custom systems, exams, and subjects across Curriculum Browse, Onboarding (`Option A: Standard` / `Option B: Custom`), AI Tutor, Materials, Quizzes, Flashcards, Study Planner, Documents, Analytics, Settings (`/settings/education` studio), `useEducationLabels` hook, and `/my-learning`.
- **Phase 02 — Academic Navigation, Notifications and Global UI (COMPLETE — `fd5ba83`)**:
  - Installed missing shadcn/ui primitives (now 23 components under `src/components/ui/`), added Tailwind v4 `@theme inline` tokens in `src/app/globals.css`, created `src/lib/ui/toast.ts` (`notify` + `sanitizeToastError`), mounted global `<Toaster position="bottom-right" richColors closeButton />` in `AppProviders`, built reusable `ConfirmDialog` (`src/components/shared/confirm-dialog.tsx`) & `InlineAlert` (`src/components/shared/page-states.tsx`), and wired them into Settings (`/settings`), Onboarding (`/onboarding`), and Custom Education Studio.
  - Extended Notifications backend (`src/types/domain.ts`, `src/config/notifications-catalog.ts`, `src/modules/auth/user-repository.ts`, `src/lib/validators/analytics-notifications.ts`, `src/modules/analytics/analytics-repository.ts`, `src/modules/analytics/analytics-service.ts`, `src/app/api/v1/notifications/route.ts`) with categories (`study`, `quiz_exam`, `flashcards`, `ai_documents`, `system`), `all|unread|read` status filtering, `mark_unread`, `dismiss`, `clear_read`, pagination (`hasMore`), `DELETE` endpoint, and 7 notification preference toggles.
  - Redesigned `/notifications` with `NotificationCenter` (`src/components/notifications/notification-center.tsx`) and added live header `HeaderNotificationBell` (`src/components/notifications/header-notification-bell.tsx`) in `AppShell`, keeping MongoDB notifications strictly separated from transient Sonner UI toasts.
  - Redesigned `/my-learning` with `AcademicWorkspace` (`src/components/learning/academic-workspace.tsx`, `<Suspense>` wrapper, and pure helpers in `src/lib/learning/navigation-helpers.ts`): replaced permanent 6-dropdown filter bar with compact Breadcrumb + Switch Context `Dialog`, Subject overview cards with completion `Progress`, desktop `Collapsible` chapter sidebar + mobile `Sheet` drawer, `Previous` / `Next` chapter controls, topic completion toggles (`POST /api/v1/analytics`), bookmarking (`POST /api/v1/topics/saved`), 1-click learning tool links, and dynamic custom education labels.
  - Added verification tests in `tests/phase-02-notifications-nav.test.ts` (5 passing tests).
- **Phase 03 — Centralized Agentic AI Harness and Durable Worker Infrastructure (COMPLETE)**:
  - Registered collections `userHarnessSettings` and `aiJobs` (now 30 collections total) plus extended `aiUsageLogs` (`toolsInvoked`, `jobId`) in `src/types/domain.ts`, `src/lib/database/schema-registry.ts`, and `src/modules/auth/user-repository.ts` account purge.
  - Extended `src/lib/ai/openrouter-client.ts`, `src/modules/ai/ai-repository.ts`, and `src/lib/validators/ai.ts` with OpenRouter tool-calling (`tools`, `toolChoice`, `toolCalls`), `AbortSignal` support, and admin governance controls (`allowedUserModels`, `allowUserModelOverride`, `maxToolsPerTurn`, `disabledTools`); created `src/lib/validators/ai-harness.ts`.
  - Built core agentic harness modules under `src/modules/ai/harness/`: `model-router.ts` (capability-aware fallback & admin allowlist enforcement), `task-router.ts` (per-task tool policies & user flag gating), `tool-registry.ts` (Zod-validated scoped tools `lookup_curriculum`, `lookup_topic_detail`, `search_uploaded_documents`, `study_plan_context`, plus external hooks `web_search` / `fetch_webpage`), `harness-settings-repository.ts`, `harness-manager.ts`, `job-repository.ts`, and `job-worker.ts` (idempotent deduplication, atomic claiming/locking, exponential retry backoff, cancel/retry, and persistent notifications).
  - Delegated `src/modules/ai/ai-service.ts` through `AIHarnessManager` and migrated all domain AI callers (`tutor-materials-service.ts`, `quiz-service.ts`, `flashcard-service.ts`, `planner-service.ts`, `document-service.ts`, `analytics-service.ts`).
  - Exposed `/api/v1/ai/harness-settings` (`GET`, `PUT`, `DELETE`), `/api/v1/jobs` (`GET`, `POST`), `/api/v1/jobs/[jobId]` (`GET`, `PATCH`), and `/api/v1/jobs/process` (`POST`, `GET` with auth/`CRON_SECRET` enforcement); added `tests/phase-03-ai-harness.test.ts` (6 passing tests).

## Current Phase
- **Objective**: Phase 03 implemented and verified with 64/64 passing tests and clean production build.
- **Files Created/Updated**: `src/types/domain.ts`, `src/lib/database/schema-registry.ts`, `src/modules/auth/user-repository.ts`, `src/lib/ai/openrouter-client.ts`, `src/lib/validators/ai.ts`, `src/lib/validators/ai-harness.ts`, `src/modules/ai/ai-repository.ts`, `src/modules/ai/ai-service.ts`, `src/modules/ai/harness/{model-router,task-router,tool-registry,harness-settings-repository,harness-manager,job-repository,job-worker}.ts`, migrated services (`tutor-materials-service.ts`, `quiz-service.ts`, `flashcard-service.ts`, `planner-service.ts`, `document-service.ts`, `analytics-service.ts`), API routes `/api/v1/ai/harness-settings` and `/api/v1/jobs/**`, and `tests/phase-03-ai-harness.test.ts`.

## Education Architecture
- **Current Schemas**: 30 compiled collections (`27` SRS collections + `educationLabelConfigs` + `userHarnessSettings` + `aiJobs`) with owner-partitioned unique indexes on `educationSystems`, `educationLevels`, `examinations`, `subjects`, `userHarnessSettings`, and `aiJobs`.
- **Custom Education Support**: ACTIVE — Standard global catalog preserved; students can create/edit/duplicate/archive/delete personal education systems, custom labels/hierarchies, custom examinations, custom subjects, chapters, and topics.
- **Migration Status**: COMPLETE & VERIFIED IDEMPOTENT against live MongoDB Atlas in Phase 01 (`0` pending updates on `--dry-run`).

## AI Harness
- **Orchestrator / Worker / Tools**: Centralized `AIHarnessManager`, capability-aware `ModelRouter`, `TaskRouter`, Zod-validated & `userId`-scoped `ToolRegistry` (with `registerExternalToolHandler` hooks ready for Phase 04 `web_search` / `fetch_webpage`), persisted `userHarnessSettings` (`/api/v1/ai/harness-settings`), and durable MongoDB `aiJobs` worker (`/api/v1/jobs`, `/api/v1/jobs/[jobId]`, `/api/v1/jobs/process`).
- **Model Configuration**: `OPENROUTER_API_KEY` active in `.env.local`, default `openrouter/free`, capability profiles configured across free and standard OpenRouter models with strict admin allowlist enforcement.
- **Search Provider Status**: External tool hooks registered cleanly (`web_search`, `fetch_webpage`); real Tavily/Brave adapter + SSRF-safe fetcher scheduled next in **Phase 04**.

## RAG
- **Storage / Extraction / Embeddings / Worker**: Keyword RAG + document Q&A integrated into `AIHarnessManager` & `search_uploaded_documents` tool with strict `userId` isolation & `<untrusted_document_chunk>` wrapping; Vercel Blob + binary extractors + `aiJobs` ingestion wiring scheduled for **Phase 08**.

## UI/UX
- **Installed shadcn/ui Primitives (23)**: `alert`, `alert-dialog`, `badge`, `button`, `card`, `checkbox`, `collapsible`, `dialog`, `dropdown-menu`, `hover-card`, `input`, `label`, `progress`, `scroll-area`, `select`, `separator`, `sheet`, `skeleton`, `sonner`, `switch`, `tabs`, `textarea`, `tooltip`.
- **Phase 02 Additions**: Global `<Toaster />` (`AppProviders`), `src/lib/ui/toast.ts`, `ConfirmDialog`, `InlineAlert`, `HeaderNotificationBell` (`AppShell`), SaaS `NotificationCenter` (`/notifications`), progressive `AcademicWorkspace` (`/my-learning`).

## Testing
- **Commands Executed (Phase 03 Verification)**: `npm run typecheck && npm run lint && npm test && npm run build`
- **Passed**: TypeScript `0` errors; Lint `0` violations across `191` source files; Vitest `64/64` passing across `15` suites (`state-01`..`12` + `phase-01-custom-education.test.ts` + `phase-02-notifications-nav.test.ts` + `phase-03-ai-harness.test.ts`); `next build` production bundle compiled with 0 errors.
- **Failed**: None.
- **Outstanding Tests**: `phase-04`..`phase-09` test suites and Playwright E2E + Vercel Preview RAG verification.

## Blockers
- External Web Search API key (`TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY`) recommended for live web-search testing in **Phase 04** (adapter must also degrade cleanly with `WebSearchUnavailableError` when unconfigured).
- `BLOB_READ_WRITE_TOKEN` & Vercel preview needed ahead of **Phase 08**.

## User Feedback
- Keep `.gitignore` accurate, commit and push changes to GitHub (`origin main`) after every completed phase.
- Complete **one phase per user invocation** (`Continue from Context.md`) and stop after outputting the report.

## Next Action
- **Exact Next Phase**: **Phase 04 — AI Tutor with Web Search, Citations & shadcn AI Elements**.
- **First Tasks**:
  1. Build provider-independent `WebSearchAdapter` (`src/modules/ai/web-search/search-adapter.ts`) supporting Tavily/Brave + `WebSearchUnavailableError`, and SSRF-safe `safe-fetcher.ts` (private/loopback/metadata IP blocking, hop-by-hop redirect validation, 8s timeout, 1.5 MB limit, `<untrusted_web_source>` HTML stripping), and wire both into Phase 03 `registerExternalToolHandler`.
  2. Extend `messages.sourceReferences` & `toolActivitySummary` and upgrade `/api/v1/tutor/conversations/[conversationId]/messages` SSE streaming (`phase` -> `tool` -> `sources` -> `delta` -> `done`) with verifiable citation integrity.
  3. Build modular **shadcn AI Elements** (`src/components/ai-elements/*`: `chat`, `message`, `message-scroller`, `prompt-input`, `tool`, `sources`, `inline-citation`, `model-selector`, `confirmation`) and refactor `/tutor` with Customize AI Harness `Sheet`, stop/regenerate controls, and `tests/phase-04-tutor-web-search.test.ts`.
- **Key Files to Inspect First**: `Context.md`, `docs/REMEDIATION_PLAN.md`, `src/modules/ai/harness/tool-registry.ts`, `src/modules/ai/harness/harness-manager.ts`, `src/modules/tutor/tutor-materials-service.ts`, `src/app/api/v1/tutor/conversations/[conversationId]/messages/route.ts`, `src/app/(student)/tutor/page.tsx`.
