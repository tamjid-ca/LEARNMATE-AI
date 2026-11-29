# LearnMate AI — Remediation Context

## Current Status
CURRENT_PHASE: 09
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
1. **Remediation Complete (Phases 00–09)**: All functional, architectural, AI harness, UX/responsive, security hardening, RAG, and Quiz scoring/results remediation phases are COMPLETE and verified across Vitest (`21` suites, `85/85` tests) and Playwright E2E (`6/6` across `desktop-1280x800` & `mobile-375x812`).
2. **Queued State 13 Deployment Readiness**: Final production config (`vercel.json` Cron schedule & headers, `/api/v1/health` readiness diagnostics, `scripts/seed.ts` + migration verification against Atlas, `docs/DEPLOYMENT.md` runbook, and live Vercel/Blob/Atlas Vector smoke verification).

## Completed Phases
- **Original SRS States 00–12 (COMPLETE — `d83eee5`)**: Next.js 15 App Router baseline, Auth/RBAC, Global Curriculum CMS, OpenRouter gateway, Tutor/Materials, Quizzes, SM-2 Flashcards, Documents/RAG baseline, Deterministic Planner, Analytics/Notifications, Error hardening.
- **Phase 00 — Existing Project Audit and Remediation Planning (COMPLETE — `9f57417`)**: Full codebase & official docs audit (`docs/REMEDIATION_AUDIT.md`, `docs/REMEDIATION_PLAN.md`).
- **Phase 01 — Custom Education System and Data Architecture (COMPLETE — `56b6349`)**:
  - Extended schemas across all 6 curriculum collections (`scope: 'global' | 'custom'`, `ownerUserId`, `isArchived`, flexible optional `educationLevelId`) + `educationLabelConfigs`; executed idempotent Atlas migration (`scripts/migrate-custom-education.ts`); built `/api/v1/education/*` endpoints and `CustomEducationStudio` (`/settings/education`).
- **Phase 02 — Academic Navigation, Notifications and Global UI (COMPLETE — `fd5ba83`)**:
  - Installed shadcn/ui primitives (23 total), mounted `<Toaster />` + `src/lib/ui/toast.ts`, added `ConfirmDialog` & `InlineAlert`, redesigned `/notifications` (`NotificationCenter`) + header `HeaderNotificationBell`, and replaced 6-dropdown bar on `/my-learning` with `AcademicWorkspace`.
- **Phase 03 — Centralized Agentic AI Harness and Durable Worker Infrastructure (COMPLETE — `925a5db`)**:
  - Registered `userHarnessSettings` & `aiJobs` (30 total collections), extended `aiUsageLogs` (`toolsInvoked`, `jobId`), built `AIHarnessManager`, `ModelRouter`, `TaskRouter`, `ToolRegistry`, `JobRepository`, & `JobWorker`, migrated all 6 AI services onto `AIHarnessManager`, and exposed `/api/v1/ai/harness-settings` and `/api/v1/jobs/**`.
- **Phase 04 — AI Tutor with Web Search, Citations & shadcn AI Elements (COMPLETE — `a204fa3`)**:
  - Fixed desktop sidebar scrolling bug in `src/components/shared/app-shell.tsx` (`md:sticky md:top-0 md:h-screen md:shrink-0 md:overflow-hidden` so left navigation stays pinned independently of middle content scrolling).
  - Implemented external `WebSearchAdapter` (`TavilyWebSearchAdapter` / `BraveWebSearchAdapter`, `WebSearchUnavailableError`, `shouldTriggerAutoWebSearch`) & SSRF-safe `fetchSafeWebpage` (`src/modules/ai/web-search/search-adapter.ts`, `safe-fetcher.ts`, `register-web-tools.ts`) blocking loopback, RFC1918, cloud metadata, DNS rebinding, unsafe schemes, unsafe redirects, oversized payloads, and sanitizing HTML with `<untrusted_web_source>` delimiters.
  - Extended `messages.sourceReferences` + `toolActivitySummary` (`src/lib/database/schema-registry.ts`, `src/modules/tutor/tutor-materials-repository.ts`, `src/lib/validators/tutor-materials.ts`) and upgraded `sendTutorMessageForStudent` + `/api/v1/tutor/conversations/[conversationId]/messages` (`AbortSignal` forwarding, document RAG + web search citation grounding, `sanitizeAndVerifyCitations`, structured `phase` -> `tool` -> `sources` -> `delta` -> `done` SSE events, non-duplicating `regenerate`).
  - Built modular **shadcn AI Elements** (`src/components/ai-elements/{types,chat,message,message-scroller,prompt-input,tool,sources,inline-citation,model-selector,confirmation}.tsx`), upgraded `MarkdownRenderer` inline `[n]` citation hovercards, added `HarnessSettingsSheet` (`src/components/tutor/harness-settings-sheet.tsx`), and refactored `/tutor` (`src/components/tutor/tutor-workspace.tsx` + `<Suspense>` page shell).
  - Added verification tests in `tests/phase-04-tutor-web-search.test.ts` (4 passing tests).
- **Phase 05 — Study Materials Redesign & Shared AI Harness Integration (COMPLETE — `8231deb`)**:
  - Extended `src/config/learning-materials-catalog.ts` (`MATERIAL_SECTION_KEYS`, `MATERIAL_DETAIL_LEVELS`, `MATERIAL_LENGTHS`, `MATERIAL_FORMATTING_STYLES`, 6 curated templates in `MATERIAL_TEMPLATES_CATALOG`, `findMaterialTemplateById`), `src/lib/database/schema-registry.ts` (`generatedContents`: `isFavorite`, `templateId`, `customTopicTitle`, `sourceRefs`, `generationOptions` + favorite index), and `src/modules/tutor/tutor-materials-repository.ts` (`favoritesOnly`, `search`, `sortBy` across Mongoose & InMemory stores).
  - Extended `src/lib/validators/tutor-materials.ts` & `src/modules/tutor/tutor-materials-service.ts` (`generateLearningMaterialForStudent` multi-source synthesis combining `topicIds`, `customTopicTitle`, user-owned `uploadedMaterialIds` via sandboxed RAG excerpts, and `savedMaterialIds`, curated `templateId` + `generationOptions` routed through `AIHarnessManager`; added `listMaterialTemplatesForStudent`, `duplicateLearningMaterialForStudent`, `regenerateMaterialSectionForStudent`).
  - Exposed `/api/v1/materials/templates` (`GET`), `/api/v1/materials/[materialId]/duplicate` (`POST`), and `/api/v1/materials/[materialId]/regenerate-section` (`POST`), plus `isFavorite` toggling via `PATCH /api/v1/materials/[materialId]`.
  - Built modular Study Materials UI (`src/components/materials/{types,material-wizard,material-reader,materials-workspace}.tsx` + `<Suspense>` wrapper in `src/app/(student)/materials/page.tsx`) with 4-step Guided Material Wizard, 6 workspace tabs (`All`, `Create Wizard`, `Saved`, `Recent`, `Favorites`, `Templates`), search/subject/format/sort filtering, inline editing, duplication, single-section AI refresh modal, `.md` download, Print, `ConfirmDialog` delete, and cross-module Tutor/Quiz/Flashcard links.
  - Added `NEXT_DIST_DIR` support in `next.config.mjs` (+ `.next-build/` in `.gitignore`) and added `tests/phase-05-materials.test.ts` (4 passing tests).
- **Phase 06 — Flashcards Redesign + Auth Session / Sidebar Profile & Admin-UI Cleanup (COMPLETE — `2c96813`)**:
  - Added global `AuthSessionContext` (`useAuthSession()`) inside `src/components/providers/app-providers.tsx` hydrating `/api/v1/auth/me` and exposing `signOut()` (`/api/v1/auth/logout`); wired `setSessionUser` in `src/app/(auth)/login/page.tsx` and `src/app/(auth)/register/page.tsx`.
  - Updated `src/components/shared/app-shell.tsx`, `src/app/(public)/page.tsx`, and `src/app/admin/layout.tsx`: hid `Sign In` button once authenticated, replaced top/bottom Admin Console entry points (and redirected `/admin/*` -> `/dashboard`), and placed the clickable **User Profile** dropdown (`Profile & Preferences`, `Education System & Labels`, and `Sign Out`) cleanly in the bottom sidebar footer (both desktop sticky sidebar & mobile drawer).
  - Extended `flashcardDecks` (`collectionName`, `isArchived`, collection index) across `src/lib/database/schema-registry.ts`, `src/modules/flashcards/flashcard-repository.ts`, and `src/lib/validators/flashcards.ts`.
  - Upgraded `src/modules/flashcards/flashcard-service.ts` (`lastReviewedAt` enrichment, `updateDeckForStudent`, `duplicateDeckForStudent`, `collectionName` & `isArchived` persistence) and `src/app/api/v1/flashcards/[id]/route.ts` (`action=duplicate` `POST`, `type=deck` `PATCH`).
  - Added `prefers-reduced-motion`-aware 3D flip styles in `src/app/globals.css`, built modular UI (`src/components/flashcards/{types,flip-review-stage,deck-dialogs,flashcards-workspace}.tsx` + `<Suspense>` page shell in `src/app/(student)/flashcards/page.tsx`) with Overview/Start Reviewing dashboard, collections grid, keyboard (`Space`, `1`–`4`, `H`) + swipe 3D flip stage, real measured card view duration (`Date.now() - cardShownAt`), SM-2 next-interval previews, and `tests/phase-06-flashcards.test.ts` (3 passing tests).
- **Phase 07 — Study Planner Redesign (COMPLETE, commit `ab31ca2`)**:
  - Extended `studyPlans` (`goalType`, `revisionPreference`, `dailySessionCount`, `commitments`, `chapterIds`) across `src/lib/database/schema-registry.ts`, `src/modules/planner/planner-repository.ts`, and `src/lib/validators/planner.ts` (including `enforceCapacityFeasibility`).
  - Upgraded `src/modules/planner/scheduler-engine.ts` (`computePerDayNetCapacities`, commitment-subtracted per-day allocation & rescheduling, `chapterIds` scope filtering, and `revisionPreference` cadence) & `src/modules/planner/planner-service.ts` (preserving completed tasks on recalculate/reschedule, custom exam/subject support, strict `FR-PLAN-011` honest weighting guard, and `AIHarnessManager` `planner` recommendations).
  - Built modular Study Planner UI (`src/components/planner/{types,planner-wizard,task-dialog,planner-workspace}.tsx` + `<Suspense>` page shell in `src/app/(student)/planner/page.tsx`) with 5-Step Guided Creation Wizard, missed-tasks Smart Reschedule alert, Today/Calendar/Roadmap/Timeline tabs, and task CRUD dialog; added `tests/phase-07-planner.test.ts` (3 passing tests).
- **Phase 08 — Vercel-Compatible Binary RAG Pipeline & Quiz Scoring/Results Fix (COMPLETE, commit `8e82d15`)**:
  - Installed `@vercel/blob`, `unpdf`, `jszip`, added `serverExternalPackages: ['unpdf']` in `next.config.mjs`, and documented `AI_EMBEDDING_PROVIDER`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_API_KEY`, and `ATLAS_VECTOR_INDEX_NAME` in `.env.example`.
  - Built `VercelBlobStorageAdapter` + `LocalMemoryStorageAdapter` (`src/lib/storage/adapter.ts`), `/api/v1/documents/upload-token`, multipart fallback in `/api/v1/documents`, SHA-256 `contentSha256` deduplication, real binary PDF (`unpdf`) & DOCX (`jszip`) extraction, durable `aiJobs` `document_ingestion` stages (`uploaded -> extracting -> chunking -> indexing -> ready | failed`) with retry support, Atlas `$vectorSearch` + keyword fallback, multi-doc Q&A (`documentIds`), storage cleanup on deletion, modular `src/components/documents/documents-workspace.tsx`, and `tests/phase-08-rag-vercel.test.ts` (3 passing tests).
  - Fixed Quiz Center (`/quizzes`) scoring, results & weak-topic analysis: `.select('+correctOptionIds +expectedShortAnswerRubric +explanation')` in `MongooseQuizRepository.listQuestionsByQuiz`, `normalizeCorrectOptionIds` + `evaluateShortAnswerFallback` in `quiz-service.ts`, and full results viewer/option text/summary metrics/review links in `src/app/(student)/quizzes/page.tsx`.
- **Phase 09 — Complete Integration, QA, Security Review, Playwright E2E & Responsive Verification (COMPLETE)**:
  - Hardened object storage & cron security: added `assertSafeUserStoragePath` and `assertTrustedVercelBlobUrl` in `src/lib/storage/adapter.ts` and enforced them in `VercelBlobStorageAdapter.getObjectBytes`, `/api/v1/documents/upload-token`, and `finalizeBlobUploadForStudent`; switched `/api/v1/jobs/process` `CRON_SECRET` verification to `timingSafeEqual`; expanded `FORBIDDEN_PUBLIC_SECRETS` in `scripts/lint.mjs`; updated `/api/v1/health` (`state: 'phase-09'`).
  - Added `tests/phase-09-integration-security.test.ts` (4 tests) auditing all 30 MongoDB collections, sensitive field exclusion, Phase 01–08 compound indexes, storage path traversal/Blob SSRF/timing-safe cron auth, cross-tenant isolation & RBAC, and full end-to-end service integration.
  - Installed `@playwright/test`, expanded `playwright.config.ts` (`desktop-1280x800` & `mobile-375x812`) & `tests/e2e/critical-journeys.spec.ts`, and fixed 3 live E2E-discovered bugs: `isHttpsRequest(request)` cookie `Secure` detection (`src/lib/auth/session.ts` + `register`/`login`/`onboarding` routes), `middleware.ts` request host preservation on redirects, `Tooltip` `hidden group-hover:block` + `AppShell` `overflow-x-clip` eliminating desktop overflow, and responsive `/onboarding` button wrapping + `window.location.assign('/dashboard')`.
  - Reconciled `docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_SPECIFICATION.md`, `docs/AI_INTEGRATION.md`, and `docs/TESTING_STRATEGY.md`.

## Current Phase
- **Objective**: Phase 09 implemented and verified cleanly across static checks, unit/integration suites, production build, and live Playwright responsive E2E (`desktop-1280x800` & `mobile-375x812`).
- **Files Created/Updated**: `src/lib/storage/adapter.ts`, `src/app/api/v1/documents/upload-token/route.ts`, `src/modules/documents/document-service.ts`, `src/app/api/v1/jobs/process/route.ts`, `src/app/api/v1/health/route.ts`, `scripts/lint.mjs`, `src/lib/auth/session.ts`, `src/app/api/v1/auth/{register,login}/route.ts`, `src/app/api/v1/onboarding/route.ts`, `src/middleware.ts`, `src/components/ui/tooltip.tsx`, `src/components/shared/app-shell.tsx`, `src/app/(student)/onboarding/page.tsx`, `package.json`, `package-lock.json`, `playwright.config.ts`, `tests/phase-09-integration-security.test.ts`, `tests/e2e/critical-journeys.spec.ts`, `docs/{ARCHITECTURE,DATABASE_SCHEMA,API_SPECIFICATION,AI_INTEGRATION,TESTING_STRATEGY}.md`, and `Context.md`.

## Education Architecture
- **Current Schemas**: 30 compiled collections (`27` SRS collections + `educationLabelConfigs` + `userHarnessSettings` + `aiJobs`) with owner-partitioned unique indexes on `educationSystems`, `educationLevels`, `examinations`, `subjects`, `userHarnessSettings`, and `aiJobs`.
- **Custom Education Support**: ACTIVE — Standard global catalog preserved; students can create/edit/duplicate/archive/delete personal education systems, custom labels/hierarchies, custom examinations, custom subjects, chapters, and topics.
- **Migration Status**: COMPLETE & VERIFIED IDEMPOTENT against live MongoDB Atlas in Phase 01 (`0` pending updates on `--dry-run`).

## AI Harness
- **Orchestrator / Worker / Tools**: Centralized `AIHarnessManager`, capability-aware `ModelRouter`, `TaskRouter`, Zod-validated & `userId`-scoped `ToolRegistry` (including wired `web_search` & `fetch_webpage`), persisted `userHarnessSettings` (`/api/v1/ai/harness-settings` + UI `HarnessSettingsSheet`), and durable MongoDB `aiJobs` worker (`/api/v1/jobs/**`).
- **Model Configuration**: `OPENROUTER_API_KEY` active in `.env.local`, default `openrouter/free`, capability profiles configured across free and standard OpenRouter models with strict admin allowlist enforcement.
- **Search Provider Status**: `TavilyWebSearchAdapter` (`TAVILY_API_KEY`) & `BraveWebSearchAdapter` (`BRAVE_SEARCH_API_KEY`) + SSRF-safe `fetchSafeWebpage` wired and active (degrading cleanly with `WebSearchUnavailableError` when keys are unset).

## RAG
- **Storage / Extraction / Embeddings / Worker**: `VercelBlobStorageAdapter` + `LocalMemoryStorageAdapter` (`@vercel/blob/client` direct token upload + multipart fallback), binary PDF (`unpdf`) & DOCX (`jszip`) extraction, SHA-256 `contentSha256` deduplication, durable `aiJobs` ingestion (`uploaded -> extracting -> chunking -> indexing -> ready | failed`), optional embeddings (`AI_EMBEDDING_PROVIDER`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_API_KEY`, `ATLAS_VECTOR_INDEX_NAME`) + Atlas `$vectorSearch` with honest `'keyword'` fallback, multi-doc Q&A (`documentIds`), and strict `userId` isolation + `<untrusted_document_chunk>` wrapping.

## UI/UX
- **Installed shadcn/ui Primitives (23)**: `alert`, `alert-dialog`, `badge`, `button`, `card`, `checkbox`, `collapsible`, `dialog`, `dropdown-menu`, `hover-card`, `input`, `label`, `progress`, `scroll-area`, `select`, `separator`, `sheet`, `skeleton`, `sonner`, `switch`, `tabs`, `textarea`, `tooltip`.
- **Phase 04 Additions**: Sticky desktop sidebar in `AppShell`; modular `src/components/ai-elements/*` suite (`AIChatContainer`, `AIMessageItem`, `AIMessageScroller`, `AIPromptInput`, `ToolActivityList`, `SourcesPanel`, `InlineCitation`, `AIModelSelector`, `AIConfirmation`); inline citation hovercards in `MarkdownRenderer`; `HarnessSettingsSheet`; refactored research-capable `/tutor` workspace.
- **Phase 05 Additions**: Guided 4-step `MaterialWizard` (`src/components/materials/material-wizard.tsx`), rich `MaterialReader` with section-level AI refresh modal & `ConfirmDialog` delete (`src/components/materials/material-reader.tsx`), and multi-tab `MaterialsWorkspace` (`src/components/materials/materials-workspace.tsx`) integrating `useEducationLabels` and `sonner` toasts.
- **Phase 06 + Navigation Polish Additions**: `useAuthSession()` provider hiding `Sign In` when signed in, bottom sidebar clickable Profile + `Sign Out` menu replacing Admin Console (`AppShell` & landing header), 3D card flip animations (`globals.css` w/ `prefers-reduced-motion`), `FlipReviewStage` (`Space`, `1`–`4`, `H`, real durationMs), `DeckFormDialog`/`AIDeckGenerateDialog`/`DeckCardsDialog`, and `FlashcardsWorkspace`.
- **Phase 07 Additions**: 5-step `PlannerWizard` (Goal/Custom Exam/Personal Goal -> Subjects/Proficiency/Chapter Scope -> Availability/Commitments -> Revision Cadence -> Live Feasibility Preview), `StudyTaskDialog` + `ConfirmDialog`, and tabbed `PlannerWorkspace` (`Today & Tasks`, `Weekly Calendar`, `Subject Roadmap`, `Timeline`).
- **Phase 08 Additions**: Modular `DocumentsWorkspace` (`src/components/documents/documents-workspace.tsx` inside `<Suspense>`) supporting Vercel Blob direct upload + multipart binary FormData upload, ingestion retry, multi-document grounded Q&A with retrieval-mode badges & citations, plus `/quizzes` attempt Results viewer, summary tiles, readable option text, and clickable Tutor/Materials weak-topic review links.
- **Phase 09 Additions**: `Tooltip` off-edge overflow fix (`hidden group-hover:block`), `AppShell` `overflow-x-clip`, responsive `/onboarding` button wrapping & `window.location.assign('/dashboard')` post-completion transition, HTTP/HTTPS-aware session cookie `Secure` flag, and `middleware.ts` request host preservation on redirects.

## Testing
- **Commands Executed (Phase 09 Verification)**: `npm run typecheck && npm run lint && npm test && npm run build` and `npm run test:e2e`
- **Passed**: TypeScript `0` errors; Lint `0` violations across `223` source files; Vitest `85/85` passing across `21` suites (`state-01`..`12` + `phase-01`..`09`); `next build` production bundle compiled cleanly (`76/76` static/dynamic pages); Playwright E2E `6/6` passing across `desktop-1280x800` & `mobile-375x812` with zero horizontal overflow.
- **Failed**: None.
- **Outstanding Tests**: Live Vercel deployment & live Vercel Blob / Atlas `$vectorSearch` smoke check in State 13.

## Blockers
- `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY` optional for live web search calls (unconfigured environments handled gracefully with `WebSearchUnavailableError`).
- `BLOB_READ_WRITE_TOKEN` & `ATLAS_VECTOR_INDEX_NAME` optional locally (multipart local storage + keyword fallback active without them; required for live Vercel Blob & Atlas `$vectorSearch` smoke verification).

## User Feedback
- Keep `.gitignore` accurate, commit and push changes to GitHub (`origin main`) after every completed phase.
- Complete **one phase per user invocation** (`Continue from Context.md`) and stop after outputting the report.
- Fixed desktop sidebar scrolling behavior so sidebar navigation remains fixed while middle workspace scrolls independently.
- Removed separate Admin Console UI entry points (users manage their own education systems/content directly), hid top `Sign In` once signed in, and moved the clickable User Profile & `Sign Out` menu to the bottom sidebar footer.

## Next Action
- **Exact Next State**: **State 13 — Deployment and Production Readiness** (all Remediation Phases `00`–`09` complete).
- **First Tasks**:
  1. Finalize `vercel.json` (Cron schedule for `/api/v1/jobs/process` recovery, security headers, function `maxDuration`/memory config) and review `next.config.mjs`.
  2. Enhance `/api/v1/health` readiness diagnostics (MongoDB + OpenRouter + Blob + Web Search configuration status without leaking secrets) and verify `scripts/seed.ts` + `scripts/migrate-custom-education.ts` idempotency against Atlas.
  3. Finalize `docs/DEPLOYMENT.md` production deployment & Atlas Vector index runbook and run full final verification gate (`typecheck`, `lint`, `test`, `build`, `test:e2e`).
- **Key Files to Inspect First**: `Context.md`, `docs/REMEDIATION_PLAN.md`, `docs/DEPLOYMENT.md`, `src/app/api/v1/health/route.ts`, `scripts/seed.ts`, `next.config.mjs`.
