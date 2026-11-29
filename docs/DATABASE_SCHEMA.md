# LearnMate AI — Database Schema Specification

## 1. Authoritative Schema Registry

All **30 MongoDB collections** (`27` baseline SRS collections plus `educationLabelConfigs`, `userHarnessSettings`, and `aiJobs` added during remediation Phases `01`–`08`) are codified in [`src/lib/database/schema-registry.ts`](../src/lib/database/schema-registry.ts) and compiled through [`src/models/index.ts`](../src/models/index.ts).

## 2. Entity Relationship Overview

```mermaid
erDiagram
  educationSystems ||--o{ educationLevels : has
  educationSystems ||--o{ educationLabelConfigs : labels
  educationLevels ||--o{ examinations : has
  educationLevels ||--o{ subjects : has
  subjects ||--o{ chapters : has
  chapters ||--o{ topics : has

  users ||--o{ educationSystems : creates_custom
  users ||--|| userHarnessSettings : configures
  users ||--o{ aiJobs : enqueues
  users ||--o{ conversations : owns
  conversations ||--o{ messages : contains
  users ||--o{ generatedContents : owns
  users ||--o{ quizzes : owns
  quizzes ||--o{ questions : contains
  quizzes ||--o{ quizAttempts : tracks
  users ||--o{ flashcardDecks : owns
  flashcardDecks ||--o{ flashcards : contains
  flashcards ||--o{ reviewLogs : records
  users ||--o{ studyPlans : owns
  studyPlans ||--o{ studyTasks : schedules
  users ||--o{ uploadedMaterials : uploads
  uploadedMaterials ||--o{ documentChunks : splits_into
  users ||--o{ progressRecords : tracks
  users ||--o{ notifications : receives
```

## 3. Collection Specifications, Ownership & Indexes (30 Collections)

| # | Collection | Ownership Scope | Key Phase 01–08 Extensions & Sensitive Fields | Primary Indexes |
| :- | :--- | :--- | :--- | :--- |
| 1 | `users` | `user` (`_id`) | Excludes `passwordHash` (`sensitive`) | `email (unique)`, `(role, status, createdAt)`, `(educationSystemId, educationLevelId)` |
| 2 | `educationSystems` | `curriculum_cms` / `user` | `scope` (`global`/`custom`), `ownerUserId`, `hierarchyLevels`, `isArchived` | `(code, ownerUserId) (unique)`, `(ownerUserId, scope, isArchived)`, `(country, isActive)` |
| 3 | `educationLevels` | `curriculum_cms` / `user` | `scope`, `ownerUserId`, `isArchived` | `(educationSystemId, code, ownerUserId) (unique)`, `(ownerUserId, scope, isArchived)` |
| 4 | `examinations` | `curriculum_cms` / `user` | Optional `educationLevelId`, `educationSystemId`, `subjectIds`, `topicPriorities`, `scope`, `ownerUserId` | `(educationSystemId, code, ownerUserId) (unique)`, `(educationLevelId, isActive, examDate)`, `(ownerUserId, scope, isArchived)` |
| 5 | `subjects` | `curriculum_cms` / `user` | Optional `educationLevelId`, `educationSystemId`, `scope`, `ownerUserId` | `(educationSystemId, code, ownerUserId) (unique)`, `(ownerUserId, scope, isArchived)` |
| 6 | `chapters` | `curriculum_cms` / `user` | `scope`, `ownerUserId`, `isArchived` | `(subjectId, chapterNumber, ownerUserId) (unique)`, `(subjectId, isActive, order)` |
| 7 | `topics` | `curriculum_cms` / `user` | `scope`, `ownerUserId`, `isArchived` | `(chapterId, code, ownerUserId) (unique)`, `(chapterId, isActive, order)`, `text(title, description)` |
| 8 | `educationLabelConfigs` | `user` (`userId`) | Custom terminology labels (`singular`, `plural`, `order`, `required`, `allowMultiple`, `isVisible`) | `(userId, educationSystemId) (unique, sparse)` |
| 9 | `conversations` | `user` (`userId`) | Bound subject/chapter/topic/doc + `customSystemPrompt` | `(userId, isArchived, updatedAt)`, `(userId, topicId, updatedAt)` |
| 10 | `messages` | `user` (`userId`) | `sourceReferences` (curriculum/doc/web URLs), `toolActivitySummary` | `(conversationId, createdAt)`, `(userId, createdAt)` |
| 11 | `generatedContents` | `user` (`userId`) | `isFavorite`, `templateId`, `customTopicTitle`, `sourceRefs`, `generationOptions` | `(userId, isFavorite, createdAt)`, `(userId, isSavedToLibrary, materialType, createdAt)`, `cacheKey (sparse)` |
| 12 | `quizzes` | `user` (`userId`) | Timed mock & practice quiz configs | `(userId, mode, createdAt)`, `(userId, subjectId, createdAt)` |
| 13 | `questions` | `parent_quiz` (`userId`) | Excludes `correctOptionIds`, `expectedShortAnswerRubric`, `explanation` (`sensitive`) | `(quizId, order) (unique)`, `(userId, topicId)` |
| 14 | `quizAttempts` | `user` (`userId`) | `responses`, `weakTopicIds`, `recommendedMaterialIds`, `durationSeconds` | `(userId, quizId, createdAt)`, `(userId, status, submittedAt)` |
| 15 | `flashcardDecks` | `user` (`userId`) | `collectionName`, `isArchived` | `(userId, collectionName, updatedAt)`, `(userId, updatedAt)`, `(userId, subjectId, topicId)` |
| 16 | `flashcards` | `user` (`userId`) | SM-2 state (`intervalDays`, `easeFactor`, `repetitions`, `nextReviewAt`) | `(userId, nextReviewAt)`, `(deckId, userId, createdAt)`, `(userId, masteryState, nextReviewAt)` |
| 17 | `reviewLogs` | `user` (`userId`) | `rating`, `durationMs`, `previousIntervalDays`, `newIntervalDays` | `(userId, reviewedAt)`, `(flashcardId, reviewedAt)` |
| 18 | `studyPlans` | `user` (`userId`) | `goalType`, `revisionPreference`, `dailySessionCount`, `commitments`, `chapterIds` | `(userId, status, targetDate)` |
| 19 | `studyTasks` | `user` (`userId`) | `scheduledDate`, `priorityRank`, `estimatedMinutes`, `status` | `(userId, studyPlanId, scheduledDate, priorityRank)`, `(userId, status, scheduledDate)` |
| 20 | `uploadedMaterials` | `user` (`userId`) | `blobUrl`, `contentSha256`, `ingestionJobId`, stage statuses | `(userId, contentSha256) (sparse)`, `(userId, processingStatus, createdAt)`, `(processingStatus, updatedAt)` |
| 21 | `documentChunks` | `user` (`userId`) | `chunkIndex`, `pageNumber`, `headingContext`, `embedding` (`NumberArray`) | `(userId, materialId, chunkIndex) (unique)`, `text(content)` |
| 22 | `progressRecords` | `user` (`userId`) | `estimatedMasteryScore`, `quizAttemptsCount`, `flashcardReviewsCount` | `(userId, topicId) (unique)`, `(userId, subjectId, estimatedMasteryScore)` |
| 23 | `notifications` | `user` (`userId`) | Category-mapped persistent notifications + `dedupeKey` | `(userId, isRead, createdAt)`, `(userId, dedupeKey) (sparse)` |
| 24 | `aiUsageLogs` | `admin_system` (`userId`) | `toolsInvoked`, `jobId`, `totalTokens`, `latencyMs` | `(userId, createdAt)`, `(taskType, modelId, status, createdAt)` |
| 25 | `userHarnessSettings` | `user` (`userId`) | `mode`, `customInstructions`, `preferredModelId`, `webSearchEnabled`, `ragEnabled`, `toolPermissions` | `userId (unique)` |
| 26 | `aiJobs` | `user` (`userId`) | Durable async job state machine (`pending -> running -> completed | failed | cancelled`) | `(userId, status, createdAt)`, `(status, nextRetryAt, workerLockUntil)`, `(userId, idempotencyKey) (unique, sparse)` |
| 27 | `promptTemplates` | `admin_system` | Versioned per-task prompts | `(taskType, version) (unique)`, `(taskType, isActive)` |
| 28 | `appSettings` | `admin_system` | Dynamic OpenRouter config, allowlist & quotas | `key (unique)` |
| 29 | `feedbackReports` | `user` (`userId`) | Flagged tutor/material feedback | `(status, createdAt)`, `(userId, createdAt)` |
| 30 | `auditLogs` | `admin_system` | Immutable admin mutation audit trail | `(actorId, createdAt)`, `(action, createdAt)` |

## 4. Data Integrity & Security Rules

1. **Ownership Isolation**: Every student-owned record requires `userId` (or `ownerUserId` for custom curriculum) and is checked via `assertResourceOwnership()` / `{ userId: actor.userId }` filters.
2. **Assessment Security**: `questions.correctOptionIds`, `questions.expectedShortAnswerRubric`, and `questions.explanation` are `select: false` (`sensitive: true`), stripped before submission and explicitly selected only during server-side attempt grading (`MongooseQuizRepository.listQuestionsByQuiz`).
3. **No Binary Storage in MongoDB**: Uploaded binaries live in Vercel Blob / `StorageAdapter` under validated `users/<userId>/docs/...` paths; MongoDB stores metadata, SHA-256 `contentSha256` fingerprints, and chunk text/embeddings in `documentChunks`.
