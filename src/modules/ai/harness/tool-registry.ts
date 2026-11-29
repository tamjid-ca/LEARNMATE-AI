/**
 * LearnMate AI — Typed, Scoped & Sanitized Agent Tool Registry
 * All tools validate arguments with Zod, strictly scope queries to `ctx.userId`,
 * wrap untrusted document data in delimiters, and emit sanitized human-readable activity logs.
 */

import { z } from 'zod';
import { sanitizeProviderError, type OpenRouterToolDefinition } from '../../../lib/ai/openrouter-client.ts';
import { AppError } from '../../../lib/api/errors.ts';
import type { AIToolName, UserRole } from '../../../types/domain.ts';
import {
  getActiveCurriculumRepository,
  type CurriculumRepository,
} from '../../curriculum/curriculum-repository.ts';
import {
  getActiveDocumentRepository,
  type DocumentRepository,
} from '../../documents/document-repository.ts';
import {
  formatSandboxedDocumentContext,
  rankAndRetrieveChunks,
} from '../../documents/rag-engine.ts';
import {
  getDefaultStudyPlanRepository,
  type StudyPlanRepository,
} from '../../planner/planner-repository.ts';

export interface ToolActivityEvent {
  toolName: AIToolName;
  phaseLabel: string;
  status: 'completed' | 'skipped' | 'error';
  summary: string;
  durationMs: number;
  sourcesCount?: number;
}

export interface ToolExecutionContext {
  userId?: string;
  actorRole?: UserRole;
  curriculumRepo?: CurriculumRepository;
  docRepo?: DocumentRepository;
  plannerRepo?: StudyPlanRepository;
}

export type ExternalToolHandler = (
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
) => Promise<{ output: unknown; summary: string; sourcesCount?: number }>;

const externalToolHandlers = new Map<'web_search' | 'fetch_webpage', ExternalToolHandler>();

/**
 * Registers external Web Search / Webpage Fetch handlers (implemented in Phase 04)
 * cleanly without introducing circular imports into the core AI harness.
 */
export function registerExternalToolHandler(
  toolName: 'web_search' | 'fetch_webpage',
  handler: ExternalToolHandler | null,
): void {
  if (!handler) {
    externalToolHandlers.delete(toolName);
  } else {
    externalToolHandlers.set(toolName, handler);
  }
}

interface RegisteredToolSpec<TInput extends z.ZodTypeAny> {
  name: AIToolName;
  phaseLabel: string;
  description: string;
  schema: TInput;
  parametersJsonSchema: Record<string, unknown>;
  run: (
    args: z.infer<TInput>,
    ctx: ToolExecutionContext,
  ) => Promise<{ output: unknown; summary: string; sourcesCount?: number }>;
}

const lookupCurriculumSchema = z.object({
  query: z.string().trim().max(160).optional(),
  subjectId: z.string().trim().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(12).default(6),
});

const lookupTopicDetailSchema = z.object({
  topicId: z.string().trim().min(1).max(64),
});

const searchUploadedDocsSchema = z.object({
  query: z.string().trim().min(1).max(300),
  materialId: z.string().trim().max(64).optional(),
  topK: z.coerce.number().int().min(1).max(8).default(4),
});

const studyPlanContextSchema = z.object({
  includeTasksLimit: z.coerce.number().int().min(1).max(15).default(6),
});

const webSearchSchema = z.object({
  query: z.string().trim().min(2).max(240),
  limit: z.coerce.number().int().min(1).max(8).default(4),
});

const fetchWebpageSchema = z.object({
  url: z.string().trim().url().max(600),
});

function isCurriculumReadableByActor(
  record: { scope?: 'global' | 'custom'; ownerUserId?: string } | null,
  ctx: ToolExecutionContext,
): boolean {
  if (!record) return false;
  if ((record.scope ?? 'global') === 'global') return true;
  if (ctx.actorRole === 'admin') return true;
  return Boolean(ctx.userId && record.ownerUserId === ctx.userId);
}

export function createDefaultToolRegistry() {
  const specs: Record<AIToolName, RegisteredToolSpec<z.ZodTypeAny>> = {
    lookup_curriculum: {
      name: 'lookup_curriculum',
      phaseLabel: 'Searching curriculum syllabus',
      description:
        'Look up subjects and syllabus topics visible to the authenticated student (including their custom systems).',
      schema: lookupCurriculumSchema,
      parametersJsonSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional keyword search across topic titles and concepts' },
          subjectId: { type: 'string', description: 'Optional subject ID filter' },
          limit: { type: 'number', description: 'Maximum results (1-12)' },
        },
      },
      run: async (rawArgs, ctx) => {
        const args = rawArgs as z.infer<typeof lookupCurriculumSchema>;
        const curriculumRepo = ctx.curriculumRepo ?? getActiveCurriculumRepository();
        const visibility = { viewerUserId: ctx.userId, scopeFilter: 'all' as const };
        const [subjects, topicsResult] = await Promise.all([
          curriculumRepo.listSubjects(visibility),
          curriculumRepo.listTopics({
            search: args.query,
            subjectId: args.subjectId,
            page: 1,
            limit: args.limit,
            ...visibility,
          }),
        ]);
        const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
        const items = topicsResult.items.map((topic) => ({
          id: topic.id,
          code: topic.code,
          title: topic.title,
          subjectName: subjectMap.get(topic.subjectId) ?? 'Unknown Subject',
          difficulty: topic.difficulty,
          keyConcepts: topic.keyConcepts.slice(0, 6),
        }));
        return {
          output: { subjectsCount: subjects.length, topics: items },
          summary: `Found ${items.length} syllabus topic(s) across ${subjects.length} accessible subject(s).`,
          sourcesCount: items.length,
        };
      },
    },

    lookup_topic_detail: {
      name: 'lookup_topic_detail',
      phaseLabel: 'Loading topic objectives',
      description: 'Inspect learning objectives, concepts, and chapter hierarchy for a specific topicId.',
      schema: lookupTopicDetailSchema,
      parametersJsonSchema: {
        type: 'object',
        required: ['topicId'],
        properties: {
          topicId: { type: 'string', description: 'Target topic ID' },
        },
      },
      run: async (rawArgs, ctx) => {
        const args = rawArgs as z.infer<typeof lookupTopicDetailSchema>;
        const curriculumRepo = ctx.curriculumRepo ?? getActiveCurriculumRepository();
        const topic = await curriculumRepo.findTopicById(args.topicId);
        if (!topic) {
          throw AppError.notFound('Topic');
        }
        if (!isCurriculumReadableByActor(topic, ctx)) {
          throw AppError.forbidden('You do not have access to this custom topic');
        }
        const [subject, chapter] = await Promise.all([
          curriculumRepo.findSubjectById(topic.subjectId),
          curriculumRepo.findChapterById(topic.chapterId),
        ]);
        return {
          output: {
            id: topic.id,
            title: topic.title,
            description: topic.description,
            learningObjectives: topic.learningObjectives,
            keyConcepts: topic.keyConcepts,
            subjectName: subject?.name,
            chapterTitle: chapter?.title,
          },
          summary: `Loaded objectives and concepts for "${topic.title}".`,
          sourcesCount: 1,
        };
      },
    },

    search_uploaded_documents: {
      name: 'search_uploaded_documents',
      phaseLabel: 'Searching uploaded study notes',
      description:
        'Retrieve sandboxed text excerpts from uploaded study documents owned by the authenticated student.',
      schema: searchUploadedDocsSchema,
      parametersJsonSchema: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', description: 'Question or concept to match inside uploaded documents' },
          materialId: { type: 'string', description: 'Optional specific uploaded document ID' },
          topK: { type: 'number', description: 'Number of chunks to retrieve (1-8)' },
        },
      },
      run: async (rawArgs, ctx) => {
        const args = rawArgs as z.infer<typeof searchUploadedDocsSchema>;
        if (!ctx.userId) {
          throw AppError.unauthorized('Authenticated student userId is required for document retrieval.');
        }
        const docRepo = ctx.docRepo ?? getActiveDocumentRepository();
        const allMaterials = await docRepo.listMaterialsByUser(ctx.userId);
        const readyMaterials = allMaterials.filter(
          (doc) =>
            doc.processingStatus === 'ready' &&
            (!args.materialId || doc.id === args.materialId),
        );

        if (args.materialId) {
          const requestedDoc = await docRepo.findMaterialById(args.materialId);
          if (requestedDoc && requestedDoc.userId !== ctx.userId && ctx.actorRole !== 'admin') {
            throw AppError.forbidden('You do not have access to this document');
          }
        }

        const chunkLists = await Promise.all(
          readyMaterials.slice(0, 6).map((mat) => docRepo.listChunksByMaterial(mat.id, ctx.userId!)),
        );
        const allChunks = chunkLists.flat();
        if (allChunks.length === 0) {
          return {
            output: { contextXml: '', citations: [] },
            summary: 'No processed personal study documents matched this query.',
            sourcesCount: 0,
          };
        }

        const ranked = rankAndRetrieveChunks(allChunks, args.query, args.topK);
        const { contextXml, citations } = formatSandboxedDocumentContext(ranked);
        return {
          output: { contextXml, citations },
          summary: `Retrieved ${citations.length} sandboxed excerpt(s) from your uploaded materials.`,
          sourcesCount: citations.length,
        };
      },
    },

    study_plan_context: {
      name: 'study_plan_context',
      phaseLabel: 'Checking active study plan',
      description:
        'Inspect the authenticated student active study plans and upcoming scheduled tasks.',
      schema: studyPlanContextSchema,
      parametersJsonSchema: {
        type: 'object',
        properties: {
          includeTasksLimit: { type: 'number', description: 'Max tasks to include (1-15)' },
        },
      },
      run: async (rawArgs, ctx) => {
        const args = rawArgs as z.infer<typeof studyPlanContextSchema>;
        if (!ctx.userId) {
          return {
            output: { activePlans: [], upcomingTasks: [] },
            summary: 'Skipped study plan lookup for unauthenticated context.',
            sourcesCount: 0,
          };
        }
        const plannerRepo = ctx.plannerRepo ?? getDefaultStudyPlanRepository();
        const [plans, tasks] = await Promise.all([
          plannerRepo.listPlansByUser(ctx.userId),
          plannerRepo.listTasksByUser(ctx.userId),
        ]);
        const activePlans = plans
          .filter((p) => p.status === 'active')
          .map((p) => ({
            id: p.id,
            title: p.title,
            targetDate: p.targetDate,
            dailyStudyMinutes: p.dailyStudyMinutes,
            completionPercent: p.completionPercent,
          }));
        const upcomingTasks = tasks
          .filter((t) => t.status === 'pending' || t.status === 'rescheduled')
          .slice(0, args.includeTasksLimit)
          .map((t) => ({
            id: t.id,
            title: t.title,
            taskType: t.taskType,
            scheduledDateKey: t.scheduledDateKey,
            durationMinutes: t.durationMinutes,
          }));
        return {
          output: { activePlans, upcomingTasks },
          summary: `Loaded ${activePlans.length} active study plan(s) and ${upcomingTasks.length} upcoming task(s).`,
          sourcesCount: activePlans.length + upcomingTasks.length,
        };
      },
    },

    web_search: {
      name: 'web_search',
      phaseLabel: 'Searching external web sources',
      description: 'Search verifiable external educational websites when live information is needed.',
      schema: webSearchSchema,
      parametersJsonSchema: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', description: 'Web search query' },
          limit: { type: 'number', description: 'Max results (1-8)' },
        },
      },
      run: async (rawArgs, ctx) => {
        const handler = externalToolHandlers.get('web_search');
        if (!handler) {
          return {
            output: {
              available: false,
              reason: 'Web search adapter is not configured in this phase/environment.',
            },
            summary: 'Web search unavailable (adapter not registered).',
            sourcesCount: 0,
          };
        }
        return handler(rawArgs as Record<string, unknown>, ctx);
      },
    },

    fetch_webpage: {
      name: 'fetch_webpage',
      phaseLabel: 'Reading cited webpage',
      description: 'Fetch readable text from a verified public webpage URL.',
      schema: fetchWebpageSchema,
      parametersJsonSchema: {
        type: 'object',
        required: ['url'],
        properties: {
          url: { type: 'string', description: 'HTTP/HTTPS URL returned by web_search' },
        },
      },
      run: async (rawArgs, ctx) => {
        const handler = externalToolHandlers.get('fetch_webpage');
        if (!handler) {
          return {
            output: {
              available: false,
              reason: 'Webpage fetcher adapter is not configured in this phase/environment.',
            },
            summary: 'Webpage inspection unavailable (adapter not registered).',
            sourcesCount: 0,
          };
        }
        return handler(rawArgs as Record<string, unknown>, ctx);
      },
    },
  };

  return {
    getOpenRouterToolDeclarations(allowedTools: readonly AIToolName[]): OpenRouterToolDefinition[] {
      return allowedTools.map((toolName) => {
        const spec = specs[toolName];
        return {
          type: 'function',
          function: {
            name: spec.name,
            description: spec.description,
            parameters: spec.parametersJsonSchema,
          },
        };
      });
    },

    async executeToolCall(
      toolName: string,
      rawArguments: unknown,
      ctx: ToolExecutionContext,
      allowedTools: readonly AIToolName[],
    ): Promise<{ ok: true; output: unknown; activity: ToolActivityEvent } | { ok: false; error: string; activity: ToolActivityEvent }> {
      const startedAt = Date.now();
      const matchedName = (Object.keys(specs) as AIToolName[]).find((n) => n === toolName);
      if (!matchedName || !allowedTools.includes(matchedName)) {
        const durationMs = Math.max(1, Date.now() - startedAt);
        return {
          ok: false,
          error: `Tool "${toolName}" is not permitted for this task.`,
          activity: {
            toolName: matchedName ?? 'lookup_curriculum',
            phaseLabel: 'Tool access check',
            status: 'skipped',
            summary: `Blocked tool "${toolName}" outside task allowlist.`,
            durationMs,
          },
        };
      }

      const spec = specs[matchedName];
      const parsed = spec.schema.safeParse(rawArguments ?? {});
      if (!parsed.success) {
        const durationMs = Math.max(1, Date.now() - startedAt);
        return {
          ok: false,
          error: 'Invalid tool arguments.',
          activity: {
            toolName: spec.name,
            phaseLabel: spec.phaseLabel,
            status: 'error',
            summary: `Invalid parameters passed to ${spec.name}.`,
            durationMs,
          },
        };
      }

      try {
        const result = await spec.run(parsed.data, ctx);
        const durationMs = Math.max(1, Date.now() - startedAt);
        return {
          ok: true,
          output: result.output,
          activity: {
            toolName: spec.name,
            phaseLabel: spec.phaseLabel,
            status: 'completed',
            summary: result.summary,
            durationMs,
            sourcesCount: result.sourcesCount,
          },
        };
      } catch (err) {
        if (err instanceof AppError && (err.statusCode === 401 || err.statusCode === 403)) {
          throw err;
        }
        const durationMs = Math.max(1, Date.now() - startedAt);
        const safeReason = sanitizeProviderError(err);
        return {
          ok: false,
          error: safeReason,
          activity: {
            toolName: spec.name,
            phaseLabel: spec.phaseLabel,
            status: 'error',
            summary: `${spec.name} could not complete (${safeReason}).`,
            durationMs,
          },
        };
      }
    },
  };
}
