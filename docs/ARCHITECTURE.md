# LearnMate AI — System Architecture

## 1. High-Level Topology

LearnMate AI is a modular monolithic web application built on **Next.js 15 App Router** (Node.js runtime) and **TypeScript**, persisted in **MongoDB Atlas** via **Mongoose**, integrated with **OpenRouter** for AI capabilities, **Vercel Blob** for object storage, and **Tavily / Brave** for optional web research.

```mermaid
flowchart TD
  Client["Browser / Client UI (React 19, Tailwind CSS, 23 shadcn/ui Primitives, AI Elements)"]
  Routes["Next.js Route Handlers (/api/v1/*) & App Router"]
  Guard["Auth, RBAC, Rate-Limit & Path/SSRF Guards (src/lib/auth/rbac.ts, session.ts)"]
  Services["Domain Services (src/modules/*)"]
  Harness["Central AI Harness (AIHarnessManager, ModelRouter, TaskRouter, ToolRegistry)"]
  Repos["Repositories & Mongoose Registry (src/lib/database/schema-registry.ts, 30 Collections)"]
  Storage["Object Storage Adapter (VercelBlobStorageAdapter / LocalMemoryStorageAdapter)"]
  Jobs["Durable MongoDB Job Worker (aiJobs + /api/v1/jobs/*)"]
  Mongo[("MongoDB Atlas (30 Collections)")]
  OpenRouter["OpenRouter API (openrouter/free & Capability-Routed Models)"]
  WebSearch["Web Search & SSRF-Safe Fetcher (Tavily / Brave + Safe Fetcher)"]

  Client --> Routes
  Routes --> Guard
  Guard --> Services
  Services --> Repos
  Services --> Harness
  Services --> Storage
  Services --> Jobs
  Harness --> OpenRouter
  Harness --> WebSearch
  Repos --> Mongo
```

## 2. Finalized Module Boundaries

| Module (`src/modules/*`) | Owned Collections | Core Responsibilities |
| :--- | :--- | :--- |
| `auth` | `users` | Registration, sign-in/out, signed HTTP-only sessions, password recovery, email verification, RBAC |
| `onboarding` | `users` | Country, education system/level, target exam, subjects, language, daily study minutes, preferences |
| `curriculum` | `educationSystems`, `educationLevels`, `examinations`, `subjects`, `chapters`, `topics`, `educationLabelConfigs` | Global 6-tier catalog + full student-owned custom systems, custom academic labels, custom exams/subjects/chapters/topics |
| `ai` | `aiUsageLogs`, `promptTemplates`, `appSettings`, `userHarnessSettings`, `aiJobs` | `AIHarnessManager`, `ModelRouter`, `TaskRouter`, `ToolRegistry`, SSRF-safe web search tools, durable job queue/worker |
| `tutor` | `conversations`, `messages` | Contextual subject/chapter/topic/document + web-research SSE Tutor, citations (`sourceReferences`), `toolActivitySummary` |
| `materials` | `generatedContents` | 12 AI material types + 6 curated templates, multi-source synthesis wizard, favorites, duplication, section refresh |
| `quizzes` | `quizzes`, `questions`, `quizAttempts` | Practice & timed mock exam generation, objective scoring (with negative marking), short-answer AI + deterministic fallback grading, weak-topic diagnostics |
| `flashcards` | `flashcardDecks`, `flashcards`, `reviewLogs` | Deck/card CRUD, collections, AI generation, 3D flip stage, deterministic SM-2 spaced repetition & duration tracking |
| `planner` | `studyPlans`, `studyTasks` | 5-step roadmap wizard, commitment-aware net capacity scheduling, chapter/revision cadence, smart rescheduling |
| `documents` | `uploadedMaterials`, `documentChunks` | `@vercel/blob/client` + multipart uploads, SHA-256 dedup, `unpdf` & `jszip` binary extraction, durable `aiJobs` ingestion, Atlas `$vectorSearch` + keyword fallback RAG Q&A |
| `analytics` | `progressRecords` | Verified study time, quiz accuracy, topic mastery estimates, weak-topic detection, explainable recommendations |
| `notifications` | `notifications` | Dedicated Notification Center with categories, read/unread filters, dismissal, sync, preferences, and distinct transient Sonner toasts |
| `admin` | `feedbackReports`, `auditLogs`, `appSettings` | Backend governance, audit logs, AI model allowlist/quotas, prompt templates, and curriculum import/export |

## 3. Core Architectural & Security Contracts

- **Domain Types & Enums**: [`src/types/domain.ts`](../src/types/domain.ts)
- **Standardized Error Hierarchy**: [`src/lib/api/errors.ts`](../src/lib/api/errors.ts)
- **Standardized Response & Pagination Envelopes**: [`src/lib/api/response.ts`](../src/lib/api/response.ts)
- **Authentication, RBAC & Ownership Isolation**: [`src/lib/auth/rbac.ts`](../src/lib/auth/rbac.ts) & [`src/lib/auth/session.ts`](../src/lib/auth/session.ts)
- **Central AI Harness & Web Search Security**: [`src/modules/ai/harness/harness-manager.ts`](../src/modules/ai/harness/harness-manager.ts) & [`src/modules/ai/web-search/safe-fetcher.ts`](../src/modules/ai/web-search/safe-fetcher.ts)
- **Pluggable Storage & Traversal/SSRF Guards**: [`src/lib/storage/adapter.ts`](../src/lib/storage/adapter.ts)
- **Durable Document Ingestion State Machine**: [`src/lib/jobs/processor.ts`](../src/lib/jobs/processor.ts) & [`src/modules/ai/harness/job-worker.ts`](../src/modules/ai/harness/job-worker.ts)
- **30-Collection Schema & Index Registry**: [`src/lib/database/schema-registry.ts`](../src/lib/database/schema-registry.ts) & [`src/models/index.ts`](../src/models/index.ts)
