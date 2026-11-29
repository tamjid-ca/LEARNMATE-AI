/**
 * LearnMate AI — Agentic AI Harness & Durable Job Queue Zod Validators
 */

import { z } from 'zod';
import {
  AI_CITATION_STYLES,
  AI_HARNESS_MODES,
  AI_JOB_STATUSES,
  AI_JOB_TYPES,
  AI_RESPONSE_FORMATS,
  EXPLANATION_DEPTHS,
  LANGUAGES,
} from '../../types/domain.ts';

export const updateHarnessSettingsSchema = z
  .object({
    mode: z.enum(AI_HARNESS_MODES).optional(),
    customInstructions: z.string().trim().max(2000).optional(),
    preferredLanguage: z.enum(LANGUAGES).optional(),
    explanationDepth: z.enum(EXPLANATION_DEPTHS).optional(),
    responseFormat: z.enum(AI_RESPONSE_FORMATS).optional(),
    preferredModelId: z.string().trim().min(2).max(120).nullable().optional(),
    enableWebSearch: z.boolean().optional(),
    useUploadedDocs: z.boolean().optional(),
    citationStyle: z.enum(AI_CITATION_STYLES).optional(),
    defaultSubjectId: z.string().trim().max(64).nullable().optional(),
    learningObjectives: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  })
  .strict();

export type UpdateHarnessSettingsInput = z.infer<typeof updateHarnessSettingsSchema>;

export const enqueueAiJobSchema = z
  .object({
    jobType: z.enum(AI_JOB_TYPES),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
    maxAttempts: z.coerce.number().int().min(1).max(5).default(3),
    processImmediately: z.boolean().default(false),
    inputPayload: z.record(z.unknown()).default({}),
  })
  .strict();

export type EnqueueAiJobInput = z.infer<typeof enqueueAiJobSchema>;

export const listAiJobsQuerySchema = z.object({
  status: z.enum(AI_JOB_STATUSES).optional(),
  jobType: z.enum(AI_JOB_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListAiJobsQueryInput = z.infer<typeof listAiJobsQuerySchema>;

export const patchAiJobSchema = z
  .object({
    action: z.enum(['cancel', 'retry']),
  })
  .strict();

export const processJobsSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(10).default(5),
    jobId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();
