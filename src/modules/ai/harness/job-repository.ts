/**
 * LearnMate AI — Durable AI Jobs Repository (MongoDB/Mongoose + InMemory)
 * Supports atomic claim/locking, stale lock recovery, idempotent submission,
 * retry backoff scheduling, cancellation, and strict user ownership scoping.
 */

import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { connectToDatabase } from '../../../lib/database/mongoose.ts';
import { getMongooseModel } from '../../../models/index.ts';
import type { AIJobStatus, AIJobType } from '../../../types/domain.ts';

export interface AIJobRecord {
  id: string;
  userId: string;
  jobType: AIJobType;
  status: AIJobStatus;
  progressPercent: number;
  currentStageLabel: string;
  idempotencyKey?: string;
  inputPayload: Record<string, unknown>;
  resultPayload?: Record<string, unknown>;
  errorMessage?: string;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  workerLockUntil?: Date;
  workerLockId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface EnqueueAIJobInput {
  userId: string;
  jobType: AIJobType;
  idempotencyKey?: string;
  maxAttempts: number;
  inputPayload: Record<string, unknown>;
}

export interface ClaimJobOptions {
  userId?: string;
  jobId?: string;
  now?: Date;
}

export interface ListAIJobsFilter {
  userId: string;
  status?: AIJobStatus;
  jobType?: AIJobType;
  page: number;
  limit: number;
}

export interface AIJobRepository {
  enqueue(input: EnqueueAIJobInput): Promise<{ job: AIJobRecord; deduplicated: boolean }>;
  findById(jobId: string): Promise<AIJobRecord | null>;
  listByUser(filter: ListAIJobsFilter): Promise<{ items: AIJobRecord[]; total: number }>;
  claimNextDueJob(
    workerLockId: string,
    lockDurationMs: number,
    options?: ClaimJobOptions,
  ): Promise<AIJobRecord | null>;
  updateProgress(
    jobId: string,
    workerLockId: string,
    progressPercent: number,
    currentStageLabel: string,
  ): Promise<AIJobRecord | null>;
  completeJob(
    jobId: string,
    workerLockId: string,
    resultPayload: Record<string, unknown>,
  ): Promise<AIJobRecord | null>;
  failOrScheduleRetry(
    jobId: string,
    workerLockId: string,
    errorMessage: string,
    retryDelayMs: number,
    now?: Date,
  ): Promise<AIJobRecord | null>;
  cancelJob(jobId: string, userId: string): Promise<AIJobRecord | null>;
  retryJob(jobId: string, userId: string): Promise<AIJobRecord | null>;
}

function mapDocToAIJob(doc: Record<string, unknown>): AIJobRecord {
  return {
    id: String(doc._id),
    userId: String(doc.userId ?? ''),
    jobType: (doc.jobType as AIJobType) ?? 'material_generation',
    status: (doc.status as AIJobStatus) ?? 'pending',
    progressPercent: typeof doc.progressPercent === 'number' ? doc.progressPercent : 0,
    currentStageLabel: doc.currentStageLabel ? String(doc.currentStageLabel) : 'Queued',
    idempotencyKey: doc.idempotencyKey ? String(doc.idempotencyKey) : undefined,
    inputPayload:
      doc.inputPayload && typeof doc.inputPayload === 'object'
        ? (doc.inputPayload as Record<string, unknown>)
        : {},
    resultPayload:
      doc.resultPayload && typeof doc.resultPayload === 'object'
        ? (doc.resultPayload as Record<string, unknown>)
        : undefined,
    errorMessage: doc.errorMessage ? String(doc.errorMessage) : undefined,
    attemptCount: typeof doc.attemptCount === 'number' ? doc.attemptCount : 0,
    maxAttempts: typeof doc.maxAttempts === 'number' ? doc.maxAttempts : 3,
    nextRetryAt: doc.nextRetryAt ? new Date(String(doc.nextRetryAt)) : undefined,
    startedAt: doc.startedAt ? new Date(String(doc.startedAt)) : undefined,
    completedAt: doc.completedAt ? new Date(String(doc.completedAt)) : undefined,
    workerLockUntil: doc.workerLockUntil ? new Date(String(doc.workerLockUntil)) : undefined,
    workerLockId: doc.workerLockId ? String(doc.workerLockId) : undefined,
    createdAt: doc.createdAt ? new Date(String(doc.createdAt)) : new Date(),
    updatedAt: doc.updatedAt ? new Date(String(doc.updatedAt)) : new Date(),
  };
}

export class MongooseAIJobRepository implements AIJobRepository {
  async enqueue(input: EnqueueAIJobInput): Promise<{ job: AIJobRecord; deduplicated: boolean }> {
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const userObjId = new mongoose.Types.ObjectId(input.userId);

    if (input.idempotencyKey) {
      const existing = await Model.findOne({
        userId: userObjId,
        idempotencyKey: input.idempotencyKey,
      }).lean();
      if (existing) {
        return { job: mapDocToAIJob(existing), deduplicated: true };
      }
    }

    const now = new Date();
    const created = await Model.create({
      userId: userObjId,
      jobType: input.jobType,
      status: 'pending',
      progressPercent: 0,
      currentStageLabel: 'Queued',
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      inputPayload: input.inputPayload,
      attemptCount: 0,
      maxAttempts: input.maxAttempts,
      nextRetryAt: now,
    });

    return {
      job: mapDocToAIJob(created as unknown as Record<string, unknown>),
      deduplicated: false,
    };
  }

  async findById(jobId: string): Promise<AIJobRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(jobId)) return null;
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const doc = await Model.findById(jobId).lean();
    return doc ? mapDocToAIJob(doc) : null;
  }

  async listByUser(filter: ListAIJobsFilter): Promise<{ items: AIJobRecord[]; total: number }> {
    if (!mongoose.Types.ObjectId.isValid(filter.userId)) {
      return { items: [], total: 0 };
    }
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const query: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(filter.userId),
    };
    if (filter.status) query.status = filter.status;
    if (filter.jobType) query.jobType = filter.jobType;

    const skip = Math.max(0, (filter.page - 1) * filter.limit);
    const [docs, total] = await Promise.all([
      Model.find(query).sort({ createdAt: -1 }).skip(skip).limit(filter.limit).lean(),
      Model.countDocuments(query),
    ]);
    return {
      items: docs.map(mapDocToAIJob),
      total,
    };
  }

  async claimNextDueJob(
    workerLockId: string,
    lockDurationMs: number,
    options?: ClaimJobOptions,
  ): Promise<AIJobRecord | null> {
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const now = options?.now ?? new Date();
    const lockUntil = new Date(now.getTime() + lockDurationMs);

    const claimableCondition: Record<string, unknown> = {
      $or: [
        {
          status: { $in: ['pending', 'retry_scheduled'] },
          $and: [
            { $or: [{ nextRetryAt: { $lte: now } }, { nextRetryAt: { $exists: false } }, { nextRetryAt: null }] },
            { $or: [{ workerLockUntil: { $lte: now } }, { workerLockUntil: { $exists: false } }, { workerLockUntil: null }] },
          ],
        },
        {
          status: 'processing',
          workerLockUntil: { $lte: now },
        },
      ],
    };

    const filter: Record<string, unknown> = { ...claimableCondition };
    if (options?.userId && mongoose.Types.ObjectId.isValid(options.userId)) {
      filter.userId = new mongoose.Types.ObjectId(options.userId);
    }
    if (options?.jobId && mongoose.Types.ObjectId.isValid(options.jobId)) {
      filter._id = new mongoose.Types.ObjectId(options.jobId);
    }

    const claimed = await Model.findOneAndUpdate(
      filter,
      {
        $set: {
          status: 'processing',
          workerLockId,
          workerLockUntil: lockUntil,
          startedAt: now,
          currentStageLabel: 'Executing task',
        },
        $inc: { attemptCount: 1 },
      },
      { new: true },
    )
      .sort({ nextRetryAt: 1, createdAt: 1 })
      .lean();

    return claimed ? mapDocToAIJob(claimed) : null;
  }

  async updateProgress(
    jobId: string,
    workerLockId: string,
    progressPercent: number,
    currentStageLabel: string,
  ): Promise<AIJobRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(jobId)) return null;
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const updated = await Model.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(jobId), workerLockId, status: 'processing' },
      {
        $set: {
          progressPercent: Math.max(0, Math.min(100, Math.round(progressPercent))),
          currentStageLabel,
        },
      },
      { new: true },
    ).lean();
    return updated ? mapDocToAIJob(updated) : null;
  }

  async completeJob(
    jobId: string,
    workerLockId: string,
    resultPayload: Record<string, unknown>,
  ): Promise<AIJobRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(jobId)) return null;
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const updated = await Model.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(jobId), workerLockId },
      {
        $set: {
          status: 'completed',
          progressPercent: 100,
          currentStageLabel: 'Completed',
          resultPayload,
          completedAt: new Date(),
        },
        $unset: { workerLockId: 1, workerLockUntil: 1, errorMessage: 1 },
      },
      { new: true },
    ).lean();
    return updated ? mapDocToAIJob(updated) : null;
  }

  async failOrScheduleRetry(
    jobId: string,
    workerLockId: string,
    errorMessage: string,
    retryDelayMs: number,
    now: Date = new Date(),
  ): Promise<AIJobRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(jobId)) return null;
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const existing = await Model.findById(jobId).lean();
    if (!existing) return null;

    const currentAttempts = typeof existing.attemptCount === 'number' ? existing.attemptCount : 1;
    const maxAttempts = typeof existing.maxAttempts === 'number' ? existing.maxAttempts : 3;
    const shouldRetry = currentAttempts < maxAttempts;

    const updated = await Model.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(jobId), workerLockId },
      {
        $set: {
          status: shouldRetry ? 'retry_scheduled' : 'failed',
          currentStageLabel: shouldRetry ? 'Retry scheduled' : 'Failed',
          errorMessage,
          ...(shouldRetry
            ? { nextRetryAt: new Date(now.getTime() + retryDelayMs) }
            : { completedAt: now }),
        },
        $unset: { workerLockId: 1, workerLockUntil: 1 },
      },
      { new: true },
    ).lean();

    return updated ? mapDocToAIJob(updated) : null;
  }

  async cancelJob(jobId: string, userId: string): Promise<AIJobRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(jobId) || !mongoose.Types.ObjectId.isValid(userId)) {
      return null;
    }
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const updated = await Model.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(jobId),
        userId: new mongoose.Types.ObjectId(userId),
        status: { $in: ['pending', 'retry_scheduled', 'processing'] },
      },
      {
        $set: {
          status: 'cancelled',
          currentStageLabel: 'Cancelled',
          completedAt: new Date(),
        },
        $unset: { workerLockId: 1, workerLockUntil: 1 },
      },
      { new: true },
    ).lean();
    return updated ? mapDocToAIJob(updated) : null;
  }

  async retryJob(jobId: string, userId: string): Promise<AIJobRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(jobId) || !mongoose.Types.ObjectId.isValid(userId)) {
      return null;
    }
    await connectToDatabase();
    const Model = getMongooseModel('aiJobs');
    const now = new Date();
    const updated = await Model.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(jobId),
        userId: new mongoose.Types.ObjectId(userId),
        status: { $in: ['failed', 'cancelled'] },
      },
      {
        $set: {
          status: 'pending',
          progressPercent: 0,
          currentStageLabel: 'Queued for retry',
          attemptCount: 0,
          nextRetryAt: now,
        },
        $unset: { errorMessage: 1, completedAt: 1, workerLockId: 1, workerLockUntil: 1 },
      },
      { new: true },
    ).lean();
    return updated ? mapDocToAIJob(updated) : null;
  }
}

export class InMemoryAIJobRepository implements AIJobRepository {
  private readonly store = new Map<string, AIJobRecord>();

  async enqueue(input: EnqueueAIJobInput): Promise<{ job: AIJobRecord; deduplicated: boolean }> {
    if (input.idempotencyKey) {
      for (const existing of this.store.values()) {
        if (existing.userId === input.userId && existing.idempotencyKey === input.idempotencyKey) {
          return { job: { ...existing }, deduplicated: true };
        }
      }
    }

    const now = new Date();
    const record: AIJobRecord = {
      id: randomBytes(12).toString('hex'),
      userId: input.userId,
      jobType: input.jobType,
      status: 'pending',
      progressPercent: 0,
      currentStageLabel: 'Queued',
      idempotencyKey: input.idempotencyKey,
      inputPayload: { ...input.inputPayload },
      attemptCount: 0,
      maxAttempts: input.maxAttempts,
      nextRetryAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.store.set(record.id, record);
    return { job: { ...record }, deduplicated: false };
  }

  async findById(jobId: string): Promise<AIJobRecord | null> {
    const found = this.store.get(jobId);
    return found ? { ...found } : null;
  }

  async listByUser(filter: ListAIJobsFilter): Promise<{ items: AIJobRecord[]; total: number }> {
    let all = Array.from(this.store.values()).filter((j) => j.userId === filter.userId);
    if (filter.status) all = all.filter((j) => j.status === filter.status);
    if (filter.jobType) all = all.filter((j) => j.jobType === filter.jobType);
    all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const total = all.length;
    const skip = Math.max(0, (filter.page - 1) * filter.limit);
    return {
      items: all.slice(skip, skip + filter.limit).map((j) => ({ ...j })),
      total,
    };
  }

  async claimNextDueJob(
    workerLockId: string,
    lockDurationMs: number,
    options?: ClaimJobOptions,
  ): Promise<AIJobRecord | null> {
    const now = options?.now ?? new Date();
    const lockUntil = new Date(now.getTime() + lockDurationMs);

    const eligible = Array.from(this.store.values())
      .filter((job) => {
        if (options?.userId && job.userId !== options.userId) return false;
        if (options?.jobId && job.id !== options.jobId) return false;

        const lockExpired = !job.workerLockUntil || job.workerLockUntil.getTime() <= now.getTime();
        if (job.status === 'processing') {
          return lockExpired;
        }
        if (job.status === 'pending' || job.status === 'retry_scheduled') {
          const retryReady = !job.nextRetryAt || job.nextRetryAt.getTime() <= now.getTime();
          return retryReady && lockExpired;
        }
        return false;
      })
      .sort((a, b) => {
        const aTime = (a.nextRetryAt ?? a.createdAt).getTime();
        const bTime = (b.nextRetryAt ?? b.createdAt).getTime();
        return aTime - bTime;
      });

    const target = eligible[0];
    if (!target) return null;

    target.status = 'processing';
    target.workerLockId = workerLockId;
    target.workerLockUntil = lockUntil;
    target.startedAt = now;
    target.currentStageLabel = 'Executing task';
    target.attemptCount += 1;
    target.updatedAt = now;

    return { ...target };
  }

  async updateProgress(
    jobId: string,
    workerLockId: string,
    progressPercent: number,
    currentStageLabel: string,
  ): Promise<AIJobRecord | null> {
    const target = this.store.get(jobId);
    if (!target || target.workerLockId !== workerLockId || target.status !== 'processing') {
      return null;
    }
    target.progressPercent = Math.max(0, Math.min(100, Math.round(progressPercent)));
    target.currentStageLabel = currentStageLabel;
    target.updatedAt = new Date();
    return { ...target };
  }

  async completeJob(
    jobId: string,
    workerLockId: string,
    resultPayload: Record<string, unknown>,
  ): Promise<AIJobRecord | null> {
    const target = this.store.get(jobId);
    if (!target || target.workerLockId !== workerLockId) return null;
    const now = new Date();
    target.status = 'completed';
    target.progressPercent = 100;
    target.currentStageLabel = 'Completed';
    target.resultPayload = resultPayload;
    target.errorMessage = undefined;
    target.workerLockId = undefined;
    target.workerLockUntil = undefined;
    target.completedAt = now;
    target.updatedAt = now;
    return { ...target };
  }

  async failOrScheduleRetry(
    jobId: string,
    workerLockId: string,
    errorMessage: string,
    retryDelayMs: number,
    now: Date = new Date(),
  ): Promise<AIJobRecord | null> {
    const target = this.store.get(jobId);
    if (!target || target.workerLockId !== workerLockId) return null;

    const shouldRetry = target.attemptCount < target.maxAttempts;
    target.status = shouldRetry ? 'retry_scheduled' : 'failed';
    target.currentStageLabel = shouldRetry ? 'Retry scheduled' : 'Failed';
    target.errorMessage = errorMessage;
    target.workerLockId = undefined;
    target.workerLockUntil = undefined;
    if (shouldRetry) {
      target.nextRetryAt = new Date(now.getTime() + retryDelayMs);
    } else {
      target.completedAt = now;
    }
    target.updatedAt = now;
    return { ...target };
  }

  async cancelJob(jobId: string, userId: string): Promise<AIJobRecord | null> {
    const target = this.store.get(jobId);
    if (
      !target ||
      target.userId !== userId ||
      !['pending', 'retry_scheduled', 'processing'].includes(target.status)
    ) {
      return null;
    }
    const now = new Date();
    target.status = 'cancelled';
    target.currentStageLabel = 'Cancelled';
    target.workerLockId = undefined;
    target.workerLockUntil = undefined;
    target.completedAt = now;
    target.updatedAt = now;
    return { ...target };
  }

  async retryJob(jobId: string, userId: string): Promise<AIJobRecord | null> {
    const target = this.store.get(jobId);
    if (!target || target.userId !== userId || !['failed', 'cancelled'].includes(target.status)) {
      return null;
    }
    const now = new Date();
    target.status = 'pending';
    target.progressPercent = 0;
    target.currentStageLabel = 'Queued for retry';
    target.attemptCount = 0;
    target.errorMessage = undefined;
    target.completedAt = undefined;
    target.workerLockId = undefined;
    target.workerLockUntil = undefined;
    target.nextRetryAt = now;
    target.updatedAt = now;
    return { ...target };
  }
}

let fallbackJobRepo: InMemoryAIJobRepository | null = null;
let overrideJobRepo: AIJobRepository | null = null;

export function setActiveAIJobRepository(repo: AIJobRepository | null): void {
  overrideJobRepo = repo;
}

export function getActiveAIJobRepository(): AIJobRepository {
  if (overrideJobRepo) {
    return overrideJobRepo;
  }
  if (process.env.MONGODB_URI?.trim()) {
    return new MongooseAIJobRepository();
  }
  if (!fallbackJobRepo) {
    fallbackJobRepo = new InMemoryAIJobRepository();
  }
  return fallbackJobRepo;
}
