# LearnMate AI — API Specification

## 1. API Conventions

- **Base Path**: `/api/v1`
- **Runtime**: Node.js (`export const runtime = 'nodejs'`)
- **Authentication**: Signed HTTP-only cookie (`learnmate_session`) or `Authorization: Bearer <token>` resolved via `resolveActorFromHeaders()`. Cron worker calls authenticate via timing-safe `Bearer $CRON_SECRET`.
- **Validation**: Every request body, query, and parameter is validated with Zod before service execution.

## 2. Standardized Response Envelopes

### Success Response (`200 OK`, `201 Created`)
```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "totalPages": 5
  }
}
```

### Error Response (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`, `503`)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | CONFLICT | RATE_LIMITED | AI_QUOTA_EXCEEDED | AI_PROVIDER_UNAVAILABLE | DATABASE_UNAVAILABLE | INTERNAL_ERROR",
    "message": "Sanitized human-readable summary",
    "details": []
  }
}
```

## 3. Implemented Endpoints (Complete Platform Inventory)

| Method & Route | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/v1/health` | Public | Service status, registered collection count (`30`), and AI task count (`9`). |
| `POST /api/v1/auth/register` | Public (Rate-limited) | Registers a student (`role: 'student'` enforced), sets `learnmate_session` cookie. |
| `POST /api/v1/auth/login` | Public (Rate-limited) | Authenticates email/password with `scrypt` timing-safe check, sets `learnmate_session`. |
| `POST /api/v1/auth/logout` | Public / Auth | Clears `learnmate_session` cookie. |
| `GET /api/v1/auth/me` | Authenticated | Returns current user profile (`passwordHash` omitted). |
| `POST /api/v1/auth/verify-email` | Public | Verifies email address using signed token. |
| `POST /api/v1/auth/forgot-password` | Public (Rate-limited) | Initiates password recovery without leaking account existence. |
| `POST /api/v1/auth/reset-password` | Public (Rate-limited) | Resets password with signed token. |
| `GET/PATCH/DELETE /api/v1/users/profile` | Authenticated | Reads/updates profile & preferences, or deletes account + all owned collections. |
| `GET/POST /api/v1/onboarding` | Authenticated | Reads/saves student onboarding profile and marks `onboardingCompleted = true`. |
| `GET/PATCH /api/v1/education/workspace` | Authenticated | Loads merged global + personal curriculum workspace and switches active education system. |
| `GET/PUT/DELETE /api/v1/education/labels` | Authenticated | Manages custom academic hierarchy labels (`singular`, `plural`, `order`, `required`, `allowMultiple`). |
| `GET/POST /api/v1/education/systems`, `PATCH/DELETE /api/v1/education/systems/[systemId]` | Authenticated (Owner) | Creates, lists, updates, archives, or safely deletes custom education systems. |
| `GET/POST /api/v1/education/levels`, `PATCH/DELETE /api/v1/education/levels/[levelId]` | Authenticated (Owner) | CRUD for student-owned custom education levels. |
| `GET/POST /api/v1/education/examinations`, `PATCH/POST/DELETE /api/v1/education/examinations/[examId]` | Authenticated (Owner) | CRUD and duplication for custom examinations, dates, subjects, and topic priorities. |
| `GET/POST /api/v1/education/subjects`, `PATCH/DELETE /api/v1/education/subjects/[subjectId]` | Authenticated (Owner) | CRUD for student-owned custom subjects. |
| `GET/POST /api/v1/education/chapters`, `PATCH/DELETE /api/v1/education/chapters/[chapterId]` | Authenticated (Owner) | CRUD for student-owned custom chapters. |
| `GET/POST /api/v1/education/topics`, `PATCH/DELETE /api/v1/education/topics/[topicId]` | Authenticated (Owner) | CRUD for student-owned custom topics. |
| `GET /api/v1/curriculum`, `GET /api/v1/topics`, `GET /api/v1/topics/[topicId]`, `GET/POST /api/v1/topics/saved` | Authenticated | Browses merged hierarchy, paginated topics, prerequisites, and saved topic bookmarks. |
| `GET/PUT/DELETE /api/v1/ai/harness-settings` | Authenticated | Reads, updates, or resets student `userHarnessSettings` (mode, model, web search, RAG, tools). |
| `GET/POST /api/v1/jobs`, `GET/PATCH /api/v1/jobs/[jobId]` | Authenticated (Owner) | Enqueues, inspects, cancels, or retries user-scoped durable `aiJobs`. |
| `GET/POST /api/v1/jobs/process` | Auth or `CRON_SECRET` | Processes due durable background jobs with lease locking and retry backoff. |
| `GET/POST /api/v1/tutor/conversations`, `GET/PATCH/DELETE /api/v1/tutor/conversations/[conversationId]` | Authenticated (Owner) | Contextual Tutor conversation CRUD (topic, chapter, subject, documents, `customSystemPrompt`). |
| `POST /api/v1/tutor/conversations/[conversationId]/messages` | Authenticated (Owner, Rate-limited) | Streams SSE (`phase`, `tool`, `sources`, `delta`, `done`) or JSON with web search & RAG citations (`regenerate` supported). |
| `POST /api/v1/tutor/messages/[messageId]/feedback` | Authenticated (Owner) | Records message ratings and moderation feedback reports. |
| `GET /api/v1/materials/templates` | Authenticated | Returns curated `MATERIAL_TEMPLATES_CATALOG` presets. |
| `GET/POST /api/v1/materials` | Authenticated (Rate-limited) | Lists filtered/sorted materials or synthesizes structured notes from topics, custom topics, docs, and templates. |
| `GET/PATCH/DELETE /api/v1/materials/[materialId]` | Authenticated (Owner) | Reads, edits, favorites, flags, or deletes personal study materials. |
| `POST /api/v1/materials/[materialId]/duplicate`, `POST /api/v1/materials/[materialId]/regenerate-section` | Authenticated (Owner, Rate-limited) | Duplicates saved notes or AI-refreshes a specific Markdown section. |
| `GET/POST /api/v1/quizzes`, `GET /api/v1/quizzes/[quizId]` | Authenticated (Owner) | Lists/generates quizzes & timed mock exams; delivers questions without answer keys prior to submission. |
| `POST /api/v1/attempts`, `GET/POST /api/v1/attempts/[attemptId]` | Authenticated (Owner) | Starts attempts, scores objective + AI rubric short answers (with deterministic fallback), and returns weak-topic analysis. |
| `GET/POST /api/v1/flashcards`, `GET/POST/PATCH/DELETE /api/v1/flashcards/[id]` | Authenticated (Owner) | Deck/card CRUD, duplication, collections, and AI deck generation. |
| `GET/POST /api/v1/reviews` | Authenticated (Owner) | Due/mastered/difficult review queue and SM-2 rating submission with `durationMs`. |
| `GET/POST /api/v1/documents` | Authenticated (Rate-limited) | Lists documents + `retrievalMode` (`keyword` / `vector_hybrid`), finalizes Blob uploads, or accepts binary multipart `FormData` upload. |
| `POST /api/v1/documents/upload-token` | Authenticated | Issues `@vercel/blob/client` direct upload tokens scoped strictly to `users/<userId>/docs/`. |
| `GET/POST/DELETE /api/v1/documents/[documentId]` | Authenticated (Owner) | Inspects ingestion status, retries ingestion, executes multi-doc RAG Q&A / derivative generation, or deletes blob + chunks. |
| `GET/POST /api/v1/study-plans`, `GET/PATCH/POST/DELETE /api/v1/study-plans/[planId]`, `PATCH/DELETE /api/v1/study-tasks/[taskId]` | Authenticated (Owner) | Creates commitment-aware roadmaps, recalculates schedules, reschedules missed tasks, and updates task status. |
| `GET/POST /api/v1/analytics` | Authenticated | Syncs `progressRecords` from verified activity and returns mastery, weak topics, streaks, and explainable advice. |
| `GET/PATCH/DELETE /api/v1/notifications` | Authenticated (Owner) | Lists filtered/paginated persistent notifications, marks read/unread/dismiss/clear-read, and updates notification preferences. |
| `/api/v1/admin/*` | Admin / Content Mgr | Role-gated backend endpoints for curriculum CMS (`curriculum`, `import-export`), `users`, `content`, and `ai/{config,prompts,usage}`. |
