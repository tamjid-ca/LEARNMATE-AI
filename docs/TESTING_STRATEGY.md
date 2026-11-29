# LearnMate AI — Testing Strategy

## 1. Testing Pyramid & Tools

- **Type Checking**: `npm run typecheck` (`tsc --noEmit`).
- **Architectural & Security Static Linter**: `npm run lint` (`node scripts/lint.mjs`) verifying zero `NEXT_PUBLIC_` secret leaks, zero client-side Mongoose/server-service imports, zero `eval`/`new Function`, and zero `dangerouslySetInnerHTML`.
- **Unit & Integration Testing (`Vitest`)**: `npm test` (`vitest run`) across **21 suites** (`tests/state-01-*.test.ts` through `tests/state-12-qa-security.test.ts` plus `tests/phase-01-*.test.ts` through `tests/phase-09-integration-security.test.ts`), covering schema/index audits, custom education CRUD & labels, persistent notifications, AI harness & SSRF guards, SSE Tutor, Study Materials wizard, Flashcard SM-2, Study Planner commitment scheduling, Quiz scoring/fallback, binary PDF/DOCX RAG, path traversal/Blob SSRF guards, timing-safe cron auth, and cross-tenant isolation.
- **End-to-End & Responsive Testing (`Playwright`)**: `npm run test:e2e` (`playwright.config.ts` & `tests/e2e/critical-journeys.spec.ts`) running against a production `next start` server across both:
  - `desktop-1280x800` (`1280x800`)
  - `mobile-375x812` (`375x812`)

## 2. E2E & Responsive Coverage (`tests/e2e/critical-journeys.spec.ts`)

1. Public landing page rendering and zero horizontal overflow check.
2. Unauthenticated redirects on protected routes (`/tutor`, `/settings/education`, `/notifications`, `/documents`) and `401` enforcement on `/api/v1/jobs` & `/api/v1/jobs/process`.
3. Student registration, `/admin` -> `/dashboard` cleanup verification, hidden `Sign In` header link when authenticated, responsive checks across `/settings/education`, `/my-learning`, `/notifications`, `/tutor`, `/materials`, `/quizzes`, `/flashcards`, `/planner`, `/documents` document upload, and clean account deletion teardown (`DELETE /api/v1/users/profile`).

## 3. Quality Gates

Every completed state/phase must pass:
```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```
