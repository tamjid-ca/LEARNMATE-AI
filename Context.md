# LearnMate AI — Remediation Context

## Current Status
CURRENT_PHASE: 04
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
1. **Workflow Polish Gaps**: Study Materials (`/materials`), Flashcards (`/flashcards`), and Study Planner (`/planner`) need guided wizards, 3D card flip/real review timer, and harness integration (scheduled for **Phases 05–07**).
2. **Vercel-Incompatible RAG Pipeline**: Client `file.text()` + JSON upload, missing `@vercel/blob` storage adapter, regex extraction, inline sync processing, and embedding env mismatch (scheduled for **Phase 08**).

## Completed Phases
- **Original SRS States 00–12 (COMPLETE — `d83eee5`)**: Next.js 15 App Router baseline, Auth/RBAC, Global Curriculum CMS, OpenRouter gateway, Tutor/Materials, Quizzes, SM-2 Flashcards, Documents/RAG baseline, Deterministic Planner, Analytics/Notifications, Error hardening.
- **Phase 00 — Existing Project Audit and Remediation Planning (COMPLETE — `9f57417`)**: Full codebase & official docs audit (`docs/REMEDIATION_AUDIT.md`, `docs/REMEDIATION_PLAN.md`).
- **Phase 01 — Custom Education System and Data Architecture (COMPLETE — `56b6349`)**:
  - Extended schemas across all 6 curriculum collections (`scope: 'global' | 'custom'`, `ownerUserId`, `isArchived`, flexible optional `educationLevelId`) + `educationLabelConfigs`; executed idempotent Atlas migration (`scripts/migrate-custom-education.ts`); built `/api/v1/education/*` endpoints and `CustomEducationStudio` (`/settings/education`).
- **Phase 02 — Academic Navigation, Notifications and Global UI (COMPLETE — `fd5ba83`)**:
  - Installed shadcn/ui primitives (23 total), mounted `<Toaster />` + `src/lib/ui/toast.ts`, added `ConfirmDialog` & `InlineAlert`, redesigned `/notifications` (`NotificationCenter`) + header `HeaderNotificationBell`, and replaced 6-dropdown bar on `/my-learning` with `AcademicWorkspace`.
- **Phase 03 — Centralized Agentic AI Harness and Durable Worker Infrastructure (COMPLETE — `925a5db`)**:
  - Registered `userHarnessSettings` & `aiJobs` (30 total collections), extended `aiUsageLogs` (`toolsInvoked`, `jobId`), built `AIHarnessManager`, `ModelRouter`, `TaskRouter`, `ToolRegistry`, `JobRepository`, & `JobWorker`, migrated all 6 AI services onto `AIHarnessManager`, and exposed `/api/v1/ai/harness-settings` and `/api/v1/jobs/**`.
- **Phase 04 — AI Tutor with Web Search, Citations & shadcn AI Elements (COMPLETE)**:
  - Fixed desktop sidebar scrolling bug in `src/components/shared/app-shell.tsx` (`md:sticky md:top-0 md:h-screen md:shrink-0 md:overflow-hidden` so left navigation stays pinned independently of middle content scrolling).
  - Implemented external `WebSearchAdapter` (`TavilyWebSearchAdapter` / `BraveWebSearchAdapter`, `WebSearchUnavailableError`, `shouldTriggerAutoWebSearch`) & SSRF-safe `fetchSafeWebpage` (`src/modules/ai/web-search/search-adapter.ts`, `safe-fetcher.ts`, `register-web-tools.ts`) blocking loopback, RFC1918, cloud metadata, DNS rebinding, unsafe schemes, unsafe redirects, oversized payloads, and sanitizing HTML with `<untrusted_web_source>` delimiters.
  - Extended `messages.sourceReferences` + `toolActivitySummary` (`src/lib/database/schema-registry.ts`, `src/modules/tutor/tutor-materials-repository.ts`, `src/lib/validators/tutor-materials.ts`) and upgraded `sendTutorMessageForStudent` + `/api/v1/tutor/conversations/[conversationId]/messages` (`AbortSignal` forwarding, document RAG + web search citation grounding, `sanitizeAndVerifyCitations`, structured `phase` -> `tool` -> `sources` -> `delta` -> `done` SSE events, non-duplicating `regenerate`).
  - Built modular **shadcn AI Elements** (`src/components/ai-elements/{types,chat,message,message-scroller,prompt-input,tool,sources,inline-citation,model-selector,confirmation}.tsx`), upgraded `MarkdownRenderer` inline `[n]` citation hovercards, added `HarnessSettingsSheet` (`src/components/tutor/harness-settings-sheet.tsx`), and refactored `/tutor` (`src/components/tutor/tutor-workspace.tsx` + `<Suspense>` page shell).
  - Added verification tests in `tests/phase-04-tutor-web-search.test.ts` (4 passing tests).

## Current Phase
- **Objective**: Phase 04 + sticky sidebar bugfix implemented and verified with 68/68 passing tests and clean production build.
- **Files Created/Updated**: `src/components/shared/app-shell.tsx`, `src/modules/ai/web-search/{search-adapter,safe-fetcher,register-web-tools}.ts`, `src/lib/database/schema-registry.ts`, `src/lib/validators/tutor-materials.ts`, `src/modules/tutor/tutor-materials-{repository,service}.ts`, `src/app/api/v1/tutor/conversations/[conversationId]/messages/route.ts`, `src/components/shared/markdown-renderer.tsx`, `src/components/ai-elements/**`, `src/components/tutor/{harness-settings-sheet,tutor-workspace}.tsx`, `src/app/(student)/tutor/page.tsx`, and `tests/phase-04-tutor-web-search.test.ts`.

## Education Architecture
- **Current Schemas**: 30 compiled collections (`27` SRS collections + `educationLabelConfigs` + `userHarnessSettings` + `aiJobs`) with owner-partitioned unique indexes on `educationSystems`, `educationLevels`, `examinations`, `subjects`, `userHarnessSettings`, and `aiJobs`.
- **Custom Education Support**: ACTIVE — Standard global catalog preserved; students can create/edit/duplicate/archive/delete personal education systems, custom labels/hierarchies, custom examinations, custom subjects, chapters, and topics.
- **Migration Status**: COMPLETE & VERIFIED IDEMPOTENT against live MongoDB Atlas in Phase 01 (`0` pending updates on `--dry-run`).

## AI Harness
- **Orchestrator / Worker / Tools**: Centralized `AIHarnessManager`, capability-aware `ModelRouter`, `TaskRouter`, Zod-validated & `userId`-scoped `ToolRegistry` (including wired `web_search` & `fetch_webpage`), persisted `userHarnessSettings` (`/api/v1/ai/harness-settings` + UI `HarnessSettingsSheet`), and durable MongoDB `aiJobs` worker (`/api/v1/jobs/**`).
- **Model Configuration**: `OPENROUTER_API_KEY` active in `.env.local`, default `openrouter/free`, capability profiles configured across free and standard OpenRouter models with strict admin allowlist enforcement.
- **Search Provider Status**: `TavilyWebSearchAdapter` (`TAVILY_API_KEY`) & `BraveWebSearchAdapter` (`BRAVE_SEARCH_API_KEY`) + SSRF-safe `fetchSafeWebpage` wired and active (degrading cleanly with `WebSearchUnavailableError` when keys are unset).

## RAG
- **Storage / Extraction / Embeddings / Worker**: Keyword RAG + document Q&A integrated into `AIHarnessManager`, Tutor document grounding, & `search_uploaded_documents` tool with strict `userId` isolation & `<untrusted_document_chunk>` wrapping; Vercel Blob + binary extractors + `aiJobs` ingestion wiring scheduled for **Phase 08**.

## UI/UX
- **Installed shadcn/ui Primitives (23)**: `alert`, `alert-dialog`, `badge`, `button`, `card`, `checkbox`, `collapsible`, `dialog`, `dropdown-menu`, `hover-card`, `input`, `label`, `progress`, `scroll-area`, `select`, `separator`, `sheet`, `skeleton`, `sonner`, `switch`, `tabs`, `textarea`, `tooltip`.
- **Phase 04 Additions**: Sticky desktop sidebar in `AppShell`; modular `src/components/ai-elements/*` suite (`AIChatContainer`, `AIMessageItem`, `AIMessageScroller`, `AIPromptInput`, `ToolActivityList`, `SourcesPanel`, `InlineCitation`, `AIModelSelector`, `AIConfirmation`); inline citation hovercards in `MarkdownRenderer`; `HarnessSettingsSheet`; refactored research-capable `/tutor` workspace.

## Testing
- **Commands Executed (Phase 04 Verification)**: `npm run typecheck && npm run lint && npm test && npm run build`
- **Passed**: TypeScript `0` errors; Lint `0` violations across `206` source files; Vitest `68/68` passing across `16` suites (`state-01`..`12` + `phase-01`..`phase-04`); `next build` production bundle compiled with 0 errors.
- **Failed**: None.
- **Outstanding Tests**: `phase-05`..`phase-09` test suites and Playwright E2E + Vercel Preview RAG verification.

## Blockers
- `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY` optional for live web search calls (unconfigured environments handled gracefully with `WebSearchUnavailableError`).
- `BLOB_READ_WRITE_TOKEN` & Vercel preview needed ahead of **Phase 08**.

## User Feedback
- Keep `.gitignore` accurate, commit and push changes to GitHub (`origin main`) after every completed phase.
- Complete **one phase per user invocation** (`Continue from Context.md`) and stop after outputting the report.
- Fixed desktop sidebar scrolling behavior so sidebar navigation remains fixed while middle workspace scrolls independently.

## Next Action
- **Exact Next Phase**: **Phase 05 — Study Materials Redesign & Shared AI Harness Integration**.
- **First Tasks**:
  1. Extend `generatedContents` in `src/lib/database/schema-registry.ts` & repository with `isFavorite`, `templateId`, `sourceRefs`, `generationOptions`, and `customTopicTitle`.
  2. Add `/api/v1/materials/[materialId]/regenerate-section`, `/api/v1/materials/[materialId]/duplicate`, `isFavorite` toggle in `PATCH`, and `/api/v1/materials/templates`, routing generation and section regeneration cleanly through `AIHarnessManager`.
  3. Redesign `/materials` (`src/app/(student)/materials/page.tsx` + feature components) with multi-source selection, templates, favorites, guided creation wizard, interactive section regeneration/editing, Markdown export, Print, and add `tests/phase-05-materials.test.ts`.
- **Key Files to Inspect First**: `Context.md`, `docs/REMEDIATION_PLAN.md`, `src/app/(student)/materials/page.tsx`, `src/modules/tutor/tutor-materials-service.ts`, `src/modules/tutor/tutor-materials-repository.ts`, `src/app/api/v1/materials/route.ts`, `src/lib/validators/tutor-materials.ts`.
