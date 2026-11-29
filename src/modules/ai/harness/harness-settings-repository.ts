/**
 * LearnMate AI — Per-User AI Harness Customization Settings Repository
 * Persists user-level AI tutor/workspace preferences cleanly separated from Admin platform governance.
 */

import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { connectToDatabase } from '../../../lib/database/mongoose.ts';
import { getMongooseModel } from '../../../models/index.ts';
import type {
  AICitationStyle,
  AIHarnessMode,
  AIResponseFormat,
  ExplanationDepth,
  SupportedLanguage,
} from '../../../types/domain.ts';

export interface UserHarnessSettingsRecord {
  id: string;
  userId: string;
  mode: AIHarnessMode;
  customInstructions?: string;
  preferredLanguage: SupportedLanguage;
  explanationDepth: ExplanationDepth;
  responseFormat: AIResponseFormat;
  preferredModelId?: string;
  enableWebSearch: boolean;
  useUploadedDocs: boolean;
  citationStyle: AICitationStyle;
  defaultSubjectId?: string;
  learningObjectives: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type UpsertUserHarnessSettingsInput = Partial<
  Omit<
    UserHarnessSettingsRecord,
    'id' | 'userId' | 'preferredModelId' | 'defaultSubjectId' | 'createdAt' | 'updatedAt'
  >
> & {
  preferredModelId?: string | null;
  defaultSubjectId?: string | null;
};

export function buildDefaultUserHarnessSettings(userId: string): UserHarnessSettingsRecord {
  const now = new Date();
  return {
    id: `default:${userId}`,
    userId,
    mode: 'general_tutor',
    preferredLanguage: 'en',
    explanationDepth: 'intermediate',
    responseFormat: 'structured',
    enableWebSearch: false,
    useUploadedDocs: true,
    citationStyle: 'inline',
    learningObjectives: [],
    createdAt: now,
    updatedAt: now,
  };
}

export interface HarnessSettingsRepository {
  findByUserId(userId: string): Promise<UserHarnessSettingsRecord | null>;
  upsertByUserId(
    userId: string,
    patch: UpsertUserHarnessSettingsInput,
  ): Promise<UserHarnessSettingsRecord>;
  deleteByUserId(userId: string): Promise<boolean>;
}

function mapDocToHarnessSettings(doc: Record<string, unknown>): UserHarnessSettingsRecord {
  return {
    id: String(doc._id),
    userId: String(doc.userId ?? ''),
    mode: (doc.mode as AIHarnessMode) ?? 'general_tutor',
    customInstructions: doc.customInstructions ? String(doc.customInstructions) : undefined,
    preferredLanguage: (doc.preferredLanguage as SupportedLanguage) ?? 'en',
    explanationDepth: (doc.explanationDepth as ExplanationDepth) ?? 'intermediate',
    responseFormat: (doc.responseFormat as AIResponseFormat) ?? 'structured',
    preferredModelId: doc.preferredModelId ? String(doc.preferredModelId) : undefined,
    enableWebSearch: Boolean(doc.enableWebSearch),
    useUploadedDocs: doc.useUploadedDocs !== false,
    citationStyle: (doc.citationStyle as AICitationStyle) ?? 'inline',
    defaultSubjectId: doc.defaultSubjectId ? String(doc.defaultSubjectId) : undefined,
    learningObjectives: Array.isArray(doc.learningObjectives)
      ? doc.learningObjectives.map((item) => String(item))
      : [],
    createdAt: doc.createdAt ? new Date(String(doc.createdAt)) : new Date(),
    updatedAt: doc.updatedAt ? new Date(String(doc.updatedAt)) : new Date(),
  };
}

export class MongooseHarnessSettingsRepository implements HarnessSettingsRepository {
  async findByUserId(userId: string): Promise<UserHarnessSettingsRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return null;
    }
    await connectToDatabase();
    const Model = getMongooseModel('userHarnessSettings');
    const doc = await Model.findOne({ userId: new mongoose.Types.ObjectId(userId) }).lean();
    return doc ? mapDocToHarnessSettings(doc) : null;
  }

  async upsertByUserId(
    userId: string,
    patch: UpsertUserHarnessSettingsInput,
  ): Promise<UserHarnessSettingsRecord> {
    await connectToDatabase();
    const Model = getMongooseModel('userHarnessSettings');
    const existing = await this.findByUserId(userId);
    const defaults = existing ?? buildDefaultUserHarnessSettings(userId);

    const setPayload: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(userId),
      mode: patch.mode ?? defaults.mode,
      preferredLanguage: patch.preferredLanguage ?? defaults.preferredLanguage,
      explanationDepth: patch.explanationDepth ?? defaults.explanationDepth,
      responseFormat: patch.responseFormat ?? defaults.responseFormat,
      enableWebSearch:
        patch.enableWebSearch !== undefined ? patch.enableWebSearch : defaults.enableWebSearch,
      useUploadedDocs:
        patch.useUploadedDocs !== undefined ? patch.useUploadedDocs : defaults.useUploadedDocs,
      citationStyle: patch.citationStyle ?? defaults.citationStyle,
      learningObjectives: patch.learningObjectives ?? defaults.learningObjectives,
    };

    if (patch.customInstructions !== undefined) {
      setPayload.customInstructions = patch.customInstructions || undefined;
    } else if (defaults.customInstructions !== undefined) {
      setPayload.customInstructions = defaults.customInstructions;
    }

    const unsetPayload: Record<string, 1> = {};
    if (patch.preferredModelId === null) {
      unsetPayload.preferredModelId = 1;
    } else if (patch.preferredModelId !== undefined) {
      setPayload.preferredModelId = patch.preferredModelId;
    } else if (defaults.preferredModelId) {
      setPayload.preferredModelId = defaults.preferredModelId;
    }

    if (patch.defaultSubjectId === null || patch.defaultSubjectId === '') {
      unsetPayload.defaultSubjectId = 1;
    } else if (patch.defaultSubjectId && mongoose.Types.ObjectId.isValid(patch.defaultSubjectId)) {
      setPayload.defaultSubjectId = new mongoose.Types.ObjectId(patch.defaultSubjectId);
    } else if (defaults.defaultSubjectId && mongoose.Types.ObjectId.isValid(defaults.defaultSubjectId)) {
      setPayload.defaultSubjectId = new mongoose.Types.ObjectId(defaults.defaultSubjectId);
    }

    const updated = await Model.findOneAndUpdate(
      { userId: new mongoose.Types.ObjectId(userId) },
      {
        $set: setPayload,
        ...(Object.keys(unsetPayload).length > 0 ? { $unset: unsetPayload } : {}),
      },
      { upsert: true, new: true },
    ).lean();

    return mapDocToHarnessSettings(updated as unknown as Record<string, unknown>);
  }

  async deleteByUserId(userId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return false;
    }
    await connectToDatabase();
    const Model = getMongooseModel('userHarnessSettings');
    const res = await Model.deleteOne({ userId: new mongoose.Types.ObjectId(userId) });
    return res.deletedCount > 0;
  }
}

export class InMemoryHarnessSettingsRepository implements HarnessSettingsRepository {
  private readonly store = new Map<string, UserHarnessSettingsRecord>();

  async findByUserId(userId: string): Promise<UserHarnessSettingsRecord | null> {
    const existing = this.store.get(userId);
    return existing ? { ...existing, learningObjectives: [...existing.learningObjectives] } : null;
  }

  async upsertByUserId(
    userId: string,
    patch: UpsertUserHarnessSettingsInput,
  ): Promise<UserHarnessSettingsRecord> {
    const existing = this.store.get(userId) ?? buildDefaultUserHarnessSettings(userId);
    const now = new Date();
    const record: UserHarnessSettingsRecord = {
      id: existing.id.startsWith('default:') ? randomBytes(12).toString('hex') : existing.id,
      userId,
      mode: patch.mode ?? existing.mode,
      customInstructions:
        patch.customInstructions !== undefined
          ? patch.customInstructions || undefined
          : existing.customInstructions,
      preferredLanguage: patch.preferredLanguage ?? existing.preferredLanguage,
      explanationDepth: patch.explanationDepth ?? existing.explanationDepth,
      responseFormat: patch.responseFormat ?? existing.responseFormat,
      preferredModelId:
        patch.preferredModelId === null
          ? undefined
          : (patch.preferredModelId ?? existing.preferredModelId),
      enableWebSearch:
        patch.enableWebSearch !== undefined ? patch.enableWebSearch : existing.enableWebSearch,
      useUploadedDocs:
        patch.useUploadedDocs !== undefined ? patch.useUploadedDocs : existing.useUploadedDocs,
      citationStyle: patch.citationStyle ?? existing.citationStyle,
      defaultSubjectId:
        patch.defaultSubjectId === null || patch.defaultSubjectId === ''
          ? undefined
          : (patch.defaultSubjectId ?? existing.defaultSubjectId),
      learningObjectives: patch.learningObjectives
        ? [...patch.learningObjectives]
        : [...existing.learningObjectives],
      createdAt: existing.createdAt,
      updatedAt: now,
    };
    this.store.set(userId, record);
    return { ...record, learningObjectives: [...record.learningObjectives] };
  }

  async deleteByUserId(userId: string): Promise<boolean> {
    return this.store.delete(userId);
  }
}

let fallbackRepo: InMemoryHarnessSettingsRepository | null = null;
let overrideRepo: HarnessSettingsRepository | null = null;

export function setActiveHarnessSettingsRepository(repo: HarnessSettingsRepository | null): void {
  overrideRepo = repo;
}

export function getActiveHarnessSettingsRepository(): HarnessSettingsRepository {
  if (overrideRepo) {
    return overrideRepo;
  }
  if (process.env.MONGODB_URI?.trim()) {
    return new MongooseHarnessSettingsRepository();
  }
  if (!fallbackRepo) {
    fallbackRepo = new InMemoryHarnessSettingsRepository();
  }
  return fallbackRepo;
}
