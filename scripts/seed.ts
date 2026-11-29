/**
 * Idempotent CLI seed runner for Global Curriculum (6 tiers) and Default AI Prompt Templates.
 * Safe to run repeatedly in staging/production: uses `$setOnInsert` and never drops user data.
 * Usage: node --experimental-strip-types scripts/seed.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { DEFAULT_PROMPT_TEMPLATES } from '../src/lib/ai/prompt-templates.ts';
import { connectToDatabase } from '../src/lib/database/mongoose.ts';
import { getMongooseModel } from '../src/models/index.ts';
import {
  INITIAL_CHAPTERS,
  INITIAL_EDUCATION_LEVELS,
  INITIAL_EDUCATION_SYSTEMS,
  INITIAL_EXAMINATIONS,
  INITIAL_SUBJECTS,
  INITIAL_TOPICS,
} from '../src/modules/curriculum/seed-data.ts';

function loadEnvLocal(): void {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: number }).code === 11000,
  );
}

async function upsertByIdIfMissing(
  model: ReturnType<typeof getMongooseModel>,
  id: string,
  payload: Record<string, unknown>,
  filter?: Record<string, unknown>,
): Promise<boolean> {
  try {
    const res = await model.updateOne(
      filter ?? { _id: new mongoose.Types.ObjectId(id) },
      { $setOnInsert: { ...payload, _id: new mongoose.Types.ObjectId(id) } },
      { upsert: true },
    );
    return (res.upsertedCount ?? 0) > 0;
  } catch (err) {
    if (isDuplicateKeyError(err)) return false;
    throw err;
  }
}

async function main() {
  loadEnvLocal();
  await connectToDatabase();

  const SystemModel = getMongooseModel('educationSystems');
  const LevelModel = getMongooseModel('educationLevels');
  const ExamModel = getMongooseModel('examinations');
  const SubjectModel = getMongooseModel('subjects');
  const ChapterModel = getMongooseModel('chapters');
  const TopicModel = getMongooseModel('topics');
  const PromptModel = getMongooseModel('promptTemplates');

  const inserted = {
    educationSystems: 0,
    educationLevels: 0,
    examinations: 0,
    subjects: 0,
    chapters: 0,
    topics: 0,
    promptTemplates: 0,
  };

  for (const item of INITIAL_EDUCATION_SYSTEMS) {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
    void _c;
    void _u;
    if (await upsertByIdIfMissing(SystemModel, id, rest)) inserted.educationSystems += 1;
  }

  for (const item of INITIAL_EDUCATION_LEVELS) {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
    void _c;
    void _u;
    if (
      await upsertByIdIfMissing(LevelModel, id, {
        ...rest,
        educationSystemId: new mongoose.Types.ObjectId(item.educationSystemId),
      })
    ) {
      inserted.educationLevels += 1;
    }
  }

  for (const item of INITIAL_EXAMINATIONS) {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
    void _c;
    void _u;
    if (
      await upsertByIdIfMissing(ExamModel, id, {
        ...rest,
        educationSystemId: new mongoose.Types.ObjectId(item.educationSystemId),
        ...(item.educationLevelId
          ? { educationLevelId: new mongoose.Types.ObjectId(item.educationLevelId) }
          : {}),
      })
    ) {
      inserted.examinations += 1;
    }
  }

  for (const item of INITIAL_SUBJECTS) {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
    void _c;
    void _u;
    if (
      await upsertByIdIfMissing(SubjectModel, id, {
        ...rest,
        educationSystemId: new mongoose.Types.ObjectId(item.educationSystemId),
        ...(item.educationLevelId
          ? { educationLevelId: new mongoose.Types.ObjectId(item.educationLevelId) }
          : {}),
        examinationIds: item.examinationIds.map((eid) => new mongoose.Types.ObjectId(eid)),
      })
    ) {
      inserted.subjects += 1;
    }
  }

  for (const item of INITIAL_CHAPTERS) {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
    void _c;
    void _u;
    if (
      await upsertByIdIfMissing(ChapterModel, id, {
        ...rest,
        subjectId: new mongoose.Types.ObjectId(item.subjectId),
      })
    ) {
      inserted.chapters += 1;
    }
  }

  for (const item of INITIAL_TOPICS) {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
    void _c;
    void _u;
    if (
      await upsertByIdIfMissing(TopicModel, id, {
        ...rest,
        subjectId: new mongoose.Types.ObjectId(item.subjectId),
        chapterId: new mongoose.Types.ObjectId(item.chapterId),
        prerequisiteTopicIds: item.prerequisiteTopicIds.map(
          (pid) => new mongoose.Types.ObjectId(pid),
        ),
      })
    ) {
      inserted.topics += 1;
    }
  }

  for (const seed of Object.values(DEFAULT_PROMPT_TEMPLATES)) {
    const { id, ...rest } = seed;
    if (
      await upsertByIdIfMissing(
        PromptModel,
        id,
        rest,
        { taskType: seed.taskType, version: seed.version },
      )
    ) {
      inserted.promptTemplates += 1;
    }
  }

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        inserted,
        totals: {
          educationSystems: await SystemModel.countDocuments({}),
          educationLevels: await LevelModel.countDocuments({}),
          examinations: await ExamModel.countDocuments({}),
          subjects: await SubjectModel.countDocuments({}),
          chapters: await ChapterModel.countDocuments({}),
          topics: await TopicModel.countDocuments({}),
          promptTemplates: await PromptModel.countDocuments({}),
        },
      },
      null,
      2,
    ),
  );
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Database seed failed:', err);
  process.exit(1);
});
