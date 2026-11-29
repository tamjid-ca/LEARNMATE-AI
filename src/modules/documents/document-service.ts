/**
 * LearnMate AI — Document Management & Grounded RAG Service
 * Implements SRS Section 4.9 (FR-DOC-001..011), Section 4.13 (FR-AI-008), and ADR-005/007.
 */

import {
  getOpenRouterTransport,
  type OpenRouterTransport,
} from '../../lib/ai/openrouter-client.ts';
import { AppError } from '../../lib/api/errors.ts';
import {
  assertResourceOwnership,
  requireAuth,
  type AuthenticatedActor,
} from '../../lib/auth/rbac.ts';
import { canTransitionDocumentStatus } from '../../lib/jobs/processor.ts';
import {
  assertSafeUserStoragePath,
  assertTrustedVercelBlobUrl,
  getActiveStorageAdapter,
  isVercelBlobConfigured,
  validateUploadDescriptor,
  VercelBlobStorageAdapter,
  type StorageAdapter,
} from '../../lib/storage/adapter.ts';
import {
  structuredFlashcardOutputSchema,
  structuredMaterialOutputSchema,
  structuredQuizOutputSchema,
} from '../../lib/validators/ai.ts';
import {
  blobCompleteUploadSchema,
  documentDerivativeSchema,
  documentQaSchema,
  uploadDocumentPayloadSchema,
} from '../../lib/validators/documents.ts';
import {
  getActiveAIRepository,
  type AIRepository,
} from '../ai/ai-repository.ts';
import { createAIHarnessManager } from '../ai/harness/harness-manager.ts';
import {
  getActiveAIJobRepository,
  type AIJobRepository,
} from '../ai/harness/job-repository.ts';
import {
  enqueueAIJobForUser,
  registerAIJobHandler,
} from '../ai/harness/job-worker.ts';
import {
  getActiveFlashcardRepository,
  type FlashcardDeckRecord,
  type FlashcardRecord,
  type FlashcardRepository,
} from '../flashcards/flashcard-repository.ts';
import {
  getActiveQuizRepository,
  type QuestionRecord,
  type QuizRecord,
  type QuizRepository,
} from '../quizzes/quiz-repository.ts';
import {
  getActiveTutorMaterialsRepository,
  type GeneratedContentRecord,
  type TutorMaterialsRepository,
} from '../tutor/tutor-materials-repository.ts';
import {
  getActiveCurriculumRepository,
  type CurriculumRepository,
} from '../curriculum/curriculum-repository.ts';
import { assertCurriculumRecordReadable } from '../curriculum/custom-education-service.ts';
import {
  getActiveDocumentRepository,
  type DocumentChunkRecord,
  type DocumentRepository,
  type UploadedMaterialRecord,
} from './document-repository.ts';
import {
  computeBufferSha256,
  extractReadableTextFromBuffer,
  extractReadableTextFromDocument,
  formatSandboxedDocumentContext,
  generateEmbeddingsForTexts,
  getActiveRetrievalMode,
  rankAndRetrieveChunks,
  splitDocumentIntoChunks,
  type RankedChunkCitation,
} from './rag-engine.ts';

function assertDocumentTransition(
  from: UploadedMaterialRecord['processingStatus'],
  to: UploadedMaterialRecord['processingStatus'],
) {
  if (!canTransitionDocumentStatus(from, to)) {
    throw AppError.conflict(`Invalid document ingestion transition (${from} -> ${to})`);
  }
}

export interface DocumentIngestionDeps {
  docRepo?: DocumentRepository;
  curriculumRepo?: CurriculumRepository;
  storageAdapter?: StorageAdapter;
  jobRepo?: AIJobRepository;
  bytesOverride?: Uint8Array;
}

/**
 * Executes end-to-end idempotent binary document ingestion (`extracting -> chunking -> indexing -> ready | failed`),
 * cleaning up partial chunks on retry and generating semantic embeddings when configured.
 */
export async function runDocumentIngestionPipeline(
  materialId: string,
  userId: string,
  deps: DocumentIngestionDeps = {},
): Promise<{
  document: UploadedMaterialRecord;
  chunks: DocumentChunkRecord[];
  retrievalMode: 'keyword' | 'vector_hybrid';
}> {
  const docRepo = deps.docRepo ?? getActiveDocumentRepository();
  const storageAdapter = deps.storageAdapter ?? getActiveStorageAdapter();

  let material = await docRepo.findMaterialById(materialId);
  if (!material || material.processingStatus === 'deleted') {
    throw AppError.notFound('Uploaded document');
  }
  if (material.userId !== userId) {
    throw AppError.forbidden('You do not have permission to process this document');
  }

  const docId = material.id;
  try {
    assertDocumentTransition(material.processingStatus, 'extracting');
    material =
      (await docRepo.updateMaterial(docId, {
        processingStatus: 'extracting',
        extractionStatus: 'pending',
        chunkingStatus: 'pending',
        errorMessage: undefined,
      })) ?? material;

    const bytes =
      deps.bytesOverride ??
      (await storageAdapter.getObjectBytes(material.blobUrl || material.storageKey));

    const contentSha256 = computeBufferSha256(bytes);
    const extracted = await extractReadableTextFromBuffer(material.format, bytes);

    assertDocumentTransition('extracting', 'chunking');
    material =
      (await docRepo.updateMaterial(docId, {
        processingStatus: 'chunking',
        extractionStatus: 'completed',
        pageCount: extracted.pageCount,
        contentSha256,
      })) ?? material;

    const chunkDrafts = splitDocumentIntoChunks(extracted.text);
    if (chunkDrafts.length === 0) {
      throw AppError.validation('No readable text chunks could be created from this document.');
    }

    assertDocumentTransition('chunking', 'indexing');
    material =
      (await docRepo.updateMaterial(docId, {
        processingStatus: 'indexing',
        chunkingStatus: 'completed',
      })) ?? material;

    const embeddingResult = await generateEmbeddingsForTexts(
      chunkDrafts.map((c) => c.content),
    );

    await docRepo.deleteChunksByMaterial(docId, userId);
    const createdChunks = await docRepo.createChunksBulk(
      chunkDrafts.map((draft, idx) => ({
        materialId: docId,
        userId,
        chunkIndex: draft.chunkIndex,
        pageNumber: draft.pageNumber,
        sectionHeading: draft.sectionHeading,
        content: draft.content,
        tokenEstimate: draft.tokenEstimate,
        keywords: draft.keywords,
        embedding: embeddingResult?.vectors[idx],
        embeddingModel: embeddingResult?.model,
      })),
    );

    assertDocumentTransition('indexing', 'ready');
    material =
      (await docRepo.updateMaterial(docId, {
        processingStatus: 'ready',
        chunkCount: createdChunks.length,
        errorMessage: undefined,
      })) ?? material;

    return {
      document: material,
      chunks: createdChunks,
      retrievalMode: getActiveRetrievalMode(),
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Document ingestion failed';
    await docRepo.updateMaterial(material.id, {
      processingStatus: 'failed',
      extractionStatus: material.extractionStatus === 'completed' ? 'completed' : 'failed',
      chunkingStatus: 'failed',
      errorMessage: errMsg,
      retryCount: material.retryCount + 1,
    });
    throw err;
  }
}

let handlerRegistered = false;
export function ensureDocumentIngestionJobHandler(): void {
  if (handlerRegistered) return;
  handlerRegistered = true;
  registerAIJobHandler('document_ingestion', async (job, helpers) => {
    const materialId = String(job.inputPayload.materialId ?? '');
    if (!materialId) {
      throw AppError.validation('Missing materialId for document ingestion job');
    }
    await helpers.reportProgress(35, 'Extracting and chunking document bytes');
    const result = await runDocumentIngestionPipeline(materialId, job.userId);
    await helpers.reportProgress(95, 'Indexed document chunks');
    return {
      materialId: result.document.id,
      chunkCount: result.chunks.length,
      pageCount: result.document.pageCount ?? 1,
      retrievalMode: result.retrievalMode,
    };
  });
}

export async function listDocumentsForStudent(
  actor: AuthenticatedActor | null | undefined,
  docRepo: DocumentRepository = getActiveDocumentRepository(),
): Promise<{
  documents: UploadedMaterialRecord[];
  retrievalMode: 'keyword' | 'vector_hybrid';
  blobUploadEnabled: boolean;
}> {
  const verified = requireAuth(actor);
  const documents = await docRepo.listMaterialsByUser(verified.userId);
  return {
    documents,
    retrievalMode: getActiveRetrievalMode(),
    blobUploadEnabled: isVercelBlobConfigured(),
  };
}

/**
 * Persists uploaded binary document bytes, detects duplicate SHA-256 fingerprints,
 * enqueues a durable `aiJobs` `document_ingestion` task, and runs ingestion cleanly.
 */
export async function uploadBinaryDocumentForStudent(
  actor: AuthenticatedActor | null | undefined,
  metaInput: {
    title: string;
    originalFilename: string;
    mimeType: string;
    byteSize: number;
    subjectId?: string;
    chapterId?: string;
    topicId?: string;
  },
  bytes: Uint8Array,
  deps: DocumentIngestionDeps = {},
): Promise<{
  document: UploadedMaterialRecord;
  chunks: DocumentChunkRecord[];
  retrievalMode: 'keyword' | 'vector_hybrid';
  jobId?: string;
  isDuplicate: boolean;
  duplicateOfDocumentId?: string;
}> {
  const verified = requireAuth(actor);
  ensureDocumentIngestionJobHandler();

  const docRepo = deps.docRepo ?? getActiveDocumentRepository();
  const curriculumRepo = deps.curriculumRepo ?? getActiveCurriculumRepository();
  const storageAdapter = deps.storageAdapter ?? getActiveStorageAdapter();
  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();

  if (metaInput.subjectId) {
    const subj = await curriculumRepo.findSubjectById(metaInput.subjectId);
    if (subj) assertCurriculumRecordReadable(subj, verified, 'Subject');
  }
  if (metaInput.chapterId) {
    const chap = await curriculumRepo.findChapterById(metaInput.chapterId);
    if (chap) assertCurriculumRecordReadable(chap, verified, 'Chapter');
  }
  if (metaInput.topicId) {
    const top = await curriculumRepo.findTopicById(metaInput.topicId);
    if (top) assertCurriculumRecordReadable(top, verified, 'Topic');
  }

  const format = validateUploadDescriptor({
    originalFilename: metaInput.originalFilename,
    mimeType: metaInput.mimeType,
    byteSize: bytes.byteLength || metaInput.byteSize,
    ownerUserId: verified.userId,
  });

  const contentSha256 = computeBufferSha256(bytes);
  const existingDuplicate = await docRepo.findMaterialBySha256?.(
    verified.userId,
    contentSha256,
  );

  const stored = await storageAdapter.putObject(
    {
      originalFilename: metaInput.originalFilename,
      mimeType: metaInput.mimeType,
      byteSize: bytes.byteLength,
      ownerUserId: verified.userId,
    },
    bytes,
  );

  const created = await docRepo.createMaterial({
    userId: verified.userId,
    subjectId: metaInput.subjectId,
    chapterId: metaInput.chapterId,
    topicId: metaInput.topicId,
    title: metaInput.title,
    originalFilename: metaInput.originalFilename,
    format,
    mimeType: metaInput.mimeType,
    byteSize: stored.byteSize,
    storageProvider: stored.provider,
    storageKey: stored.storageKey,
    blobUrl: stored.blobUrl,
    contentSha256,
    processingStatus: 'uploaded',
    extractionStatus: 'pending',
    chunkingStatus: 'pending',
    chunkCount: 0,
    retryCount: 0,
  });

  const { job } = await enqueueAIJobForUser(
    verified,
    {
      jobType: 'document_ingestion',
      idempotencyKey: `doc-ingest:${created.id}:0`,
      maxAttempts: 3,
      processImmediately: false,
      inputPayload: { materialId: created.id },
    },
    { jobRepo },
  );

  await docRepo.updateMaterial(created.id, { ingestionJobId: job.id });

  const workerLock = `doc-inline:${created.id}`;
  await jobRepo.claimNextDueJob(workerLock, 60_000, {
    userId: verified.userId,
    jobId: job.id,
  });

  try {
    const ingested = await runDocumentIngestionPipeline(created.id, verified.userId, {
      docRepo,
      storageAdapter,
      bytesOverride: bytes,
    });
    await jobRepo.completeJob(job.id, workerLock, {
      materialId: ingested.document.id,
      chunkCount: ingested.chunks.length,
    });
    return {
      ...ingested,
      jobId: job.id,
      isDuplicate: Boolean(existingDuplicate),
      duplicateOfDocumentId: existingDuplicate?.id,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Document ingestion failed';
    await jobRepo.failOrScheduleRetry(job.id, workerLock, errMsg, 5_000, new Date());
    throw err;
  }
}

export async function finalizeBlobUploadForStudent(
  actor: AuthenticatedActor | null | undefined,
  rawInput: unknown,
  deps: DocumentIngestionDeps = {},
): Promise<{
  document: UploadedMaterialRecord;
  chunks: DocumentChunkRecord[];
  retrievalMode: 'keyword' | 'vector_hybrid';
  jobId?: string;
  isDuplicate: boolean;
  duplicateOfDocumentId?: string;
}> {
  const verified = requireAuth(actor);
  const parsed = blobCompleteUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw AppError.validation('Invalid blob upload completion payload', parsed.error.flatten());
  }

  const data = parsed.data;
  assertSafeUserStoragePath(data.storageKey, verified.userId);

  const storageAdapter = deps.storageAdapter ?? getActiveStorageAdapter();
  if (isVercelBlobConfigured() || storageAdapter instanceof VercelBlobStorageAdapter) {
    assertTrustedVercelBlobUrl(data.blobUrl);
  }
  const docRepo = deps.docRepo ?? getActiveDocumentRepository();
  const curriculumRepo = deps.curriculumRepo ?? getActiveCurriculumRepository();
  const jobRepo = deps.jobRepo ?? getActiveAIJobRepository();

  if (data.subjectId) {
    const subj = await curriculumRepo.findSubjectById(data.subjectId);
    if (subj) assertCurriculumRecordReadable(subj, verified, 'Subject');
  }
  if (data.chapterId) {
    const chap = await curriculumRepo.findChapterById(data.chapterId);
    if (chap) assertCurriculumRecordReadable(chap, verified, 'Chapter');
  }
  if (data.topicId) {
    const top = await curriculumRepo.findTopicById(data.topicId);
    if (top) assertCurriculumRecordReadable(top, verified, 'Topic');
  }

  const format = validateUploadDescriptor({
    originalFilename: data.originalFilename,
    mimeType: data.mimeType,
    byteSize: data.byteSize,
    ownerUserId: verified.userId,
  });

  const bytes = await storageAdapter.getObjectBytes(data.blobUrl);
  const contentSha256 = computeBufferSha256(bytes);
  const existingDuplicate = await docRepo.findMaterialBySha256?.(
    verified.userId,
    contentSha256,
  );

  const created = await docRepo.createMaterial({
    userId: verified.userId,
    subjectId: data.subjectId,
    chapterId: data.chapterId,
    topicId: data.topicId,
    title: data.title,
    originalFilename: data.originalFilename,
    format,
    mimeType: data.mimeType,
    byteSize: data.byteSize,
    storageProvider: 'vercel_blob',
    storageKey: data.storageKey,
    blobUrl: data.blobUrl,
    contentSha256,
    processingStatus: 'uploaded',
    extractionStatus: 'pending',
    chunkingStatus: 'pending',
    chunkCount: 0,
    retryCount: 0,
  });

  const { job } = await enqueueAIJobForUser(
    verified,
    {
      jobType: 'document_ingestion',
      idempotencyKey: `doc-ingest:${created.id}:0`,
      maxAttempts: 3,
      processImmediately: false,
      inputPayload: { materialId: created.id },
    },
    { jobRepo },
  );

  await docRepo.updateMaterial(created.id, { ingestionJobId: job.id });

  const workerLock = `blob-inline:${created.id}`;
  await jobRepo.claimNextDueJob(workerLock, 60_000, {
    userId: verified.userId,
    jobId: job.id,
  });

  try {
    const ingested = await runDocumentIngestionPipeline(created.id, verified.userId, {
      docRepo,
      storageAdapter,
      bytesOverride: bytes,
    });
    await jobRepo.completeJob(job.id, workerLock, {
      materialId: ingested.document.id,
      chunkCount: ingested.chunks.length,
    });
    return {
      ...ingested,
      jobId: job.id,
      isDuplicate: Boolean(existingDuplicate),
      duplicateOfDocumentId: existingDuplicate?.id,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Document ingestion failed';
    await jobRepo.failOrScheduleRetry(job.id, workerLock, errMsg, 5_000, new Date());
    throw err;
  }
}

export async function retryDocumentIngestionForStudent(
  actor: AuthenticatedActor | null | undefined,
  documentId: string,
  deps: DocumentIngestionDeps = {},
): Promise<{
  document: UploadedMaterialRecord;
  chunks: DocumentChunkRecord[];
  retrievalMode: 'keyword' | 'vector_hybrid';
}> {
  const verified = requireAuth(actor);
  const docRepo = deps.docRepo ?? getActiveDocumentRepository();
  const existing = await docRepo.findMaterialById(documentId);
  if (!existing || existing.processingStatus === 'deleted') {
    throw AppError.notFound('Uploaded document');
  }
  assertResourceOwnership(verified, existing.userId);
  if (existing.processingStatus !== 'failed') {
    throw AppError.conflict('Only failed document uploads can be retried.');
  }

  return runDocumentIngestionPipeline(existing.id, verified.userId, deps);
}

export async function uploadAndProcessDocumentForStudent(
  actor: AuthenticatedActor | null | undefined,
  rawInput: unknown,
  docRepo: DocumentRepository = getActiveDocumentRepository(),
  curriculumRepo: CurriculumRepository = getActiveCurriculumRepository(),
): Promise<{
  document: UploadedMaterialRecord;
  chunks: DocumentChunkRecord[];
  retrievalMode: 'keyword' | 'vector_hybrid';
}> {
  const verified = requireAuth(actor);
  const parsed = uploadDocumentPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw AppError.validation('Invalid document upload payload', parsed.error.flatten());
  }

  const data = parsed.data;
  if (data.subjectId) {
    const subj = await curriculumRepo.findSubjectById(data.subjectId);
    if (subj) assertCurriculumRecordReadable(subj, verified, 'Subject');
  }
  if (data.chapterId) {
    const chap = await curriculumRepo.findChapterById(data.chapterId);
    if (chap) assertCurriculumRecordReadable(chap, verified, 'Chapter');
  }
  if (data.topicId) {
    const top = await curriculumRepo.findTopicById(data.topicId);
    if (top) assertCurriculumRecordReadable(top, verified, 'Topic');
  }
  const format = validateUploadDescriptor({
    originalFilename: data.originalFilename,
    mimeType: data.mimeType,
    byteSize: data.byteSize,
    ownerUserId: verified.userId,
  });

  const storageProvider = process.env.BLOB_READ_WRITE_TOKEN?.trim()
    ? 'vercel_blob'
    : 'local_disk';
  const storageKey = `users/${verified.userId}/docs/${Date.now()}-${data.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

  let material = await docRepo.createMaterial({
    userId: verified.userId,
    subjectId: data.subjectId,
    chapterId: data.chapterId,
    topicId: data.topicId,
    title: data.title,
    originalFilename: data.originalFilename,
    format,
    mimeType: data.mimeType,
    byteSize: data.byteSize,
    storageProvider,
    storageKey,
    processingStatus: 'uploaded',
    extractionStatus: 'pending',
    chunkingStatus: 'pending',
    chunkCount: 0,
    retryCount: 0,
  });

  try {
    // Transition uploaded -> extracting
    if (canTransitionDocumentStatus(material.processingStatus, 'extracting')) {
      material =
        (await docRepo.updateMaterial(material.id, {
          processingStatus: 'extracting',
        })) ?? material;
    }

    const extracted = extractReadableTextFromDocument(format, data.rawContent);
    if (!extracted.text || extracted.text.length < 3) {
      throw AppError.validation('Could not extract readable text from uploaded document');
    }

    // Transition extracting -> chunking
    if (canTransitionDocumentStatus(material.processingStatus, 'chunking')) {
      material =
        (await docRepo.updateMaterial(material.id, {
          processingStatus: 'chunking',
          extractionStatus: 'completed',
          pageCount: extracted.pageCount,
        })) ?? material;
    }

    const drafts = splitDocumentIntoChunks(extracted.text);
    if (drafts.length === 0) {
      throw AppError.validation('Document produced zero searchable chunks');
    }

    // Transition chunking -> indexing
    if (canTransitionDocumentStatus(material.processingStatus, 'indexing')) {
      material =
        (await docRepo.updateMaterial(material.id, {
          processingStatus: 'indexing',
          chunkingStatus: 'completed',
        })) ?? material;
    }

    const createdChunks = await docRepo.createChunksBulk(
      drafts.map((d) => ({
        materialId: material.id,
        userId: verified.userId,
        chunkIndex: d.chunkIndex,
        pageNumber: d.pageNumber,
        sectionHeading: d.sectionHeading,
        content: d.content,
        tokenEstimate: d.tokenEstimate,
        keywords: d.keywords,
      })),
    );

    // Transition indexing -> ready
    if (canTransitionDocumentStatus(material.processingStatus, 'ready')) {
      material =
        (await docRepo.updateMaterial(material.id, {
          processingStatus: 'ready',
          chunkCount: createdChunks.length,
        })) ?? material;
    }

    return {
      document: material,
      chunks: createdChunks,
      retrievalMode: getActiveRetrievalMode(),
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Document ingestion failed';
    await docRepo.updateMaterial(material.id, {
      processingStatus: 'failed',
      extractionStatus: 'failed',
      chunkingStatus: 'failed',
      errorMessage: errMsg,
      retryCount: material.retryCount + 1,
    });
    throw err;
  }
}

export async function getDocumentDetailForStudent(
  actor: AuthenticatedActor | null | undefined,
  documentId: string,
  docRepo: DocumentRepository = getActiveDocumentRepository(),
): Promise<{
  document: UploadedMaterialRecord;
  chunks: DocumentChunkRecord[];
  retrievalMode: 'keyword' | 'vector_hybrid';
}> {
  const verified = requireAuth(actor);
  const document = await docRepo.findMaterialById(documentId);
  if (!document || document.processingStatus === 'deleted') {
    throw AppError.notFound('Uploaded document');
  }
  assertResourceOwnership(verified, document.userId);

  const chunks = await docRepo.listChunksByMaterial(document.id, verified.userId);
  return {
    document,
    chunks,
    retrievalMode: getActiveRetrievalMode(),
  };
}

export async function deleteDocumentForStudent(
  actor: AuthenticatedActor | null | undefined,
  documentId: string,
  docRepo: DocumentRepository = getActiveDocumentRepository(),
  storageAdapter: StorageAdapter = getActiveStorageAdapter(),
): Promise<{
  deleted: true;
  documentId: string;
  purgedChunkCount: number;
}> {
  const verified = requireAuth(actor);
  const existing = await docRepo.findMaterialById(documentId);
  if (!existing || existing.processingStatus === 'deleted') {
    throw AppError.notFound('Uploaded document');
  }
  assertResourceOwnership(verified, existing.userId);

  const purgedChunkCount = await docRepo.deleteChunksByMaterial(
    existing.id,
    verified.userId,
  );
  await storageAdapter.deleteObject(existing.blobUrl || existing.storageKey).catch(() => undefined);
  await docRepo.updateMaterial(existing.id, {
    processingStatus: 'deleted',
    chunkCount: 0,
    deletedAt: new Date(),
  });

  return {
    deleted: true,
    documentId: existing.id,
    purgedChunkCount,
  };
}

export async function answerQuestionFromDocumentForStudent(
  actor: AuthenticatedActor | null | undefined,
  documentId: string,
  rawInput: unknown,
  docRepo: DocumentRepository = getActiveDocumentRepository(),
  aiRepo: AIRepository = getActiveAIRepository(),
  transport: OpenRouterTransport = getOpenRouterTransport(),
): Promise<{
  answer: string;
  citations: RankedChunkCitation[];
  retrievalMode: 'keyword' | 'vector_hybrid';
  modelId: string;
}> {
  const verified = requireAuth(actor);
  const parsed = documentQaSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw AppError.validation('Invalid document Q&A payload', parsed.error.flatten());
  }

  const targetDocIds = Array.from(
    new Set([documentId, ...(parsed.data.documentIds ?? [])].map((id) => id.trim()).filter(Boolean)),
  );

  const verifiedDocIds: string[] = [];
  for (const tid of targetDocIds) {
    const doc = await docRepo.findMaterialById(tid);
    if (!doc || doc.processingStatus === 'deleted') {
      throw AppError.notFound('Uploaded document');
    }
    assertResourceOwnership(verified, doc.userId);
    if (doc.processingStatus !== 'ready') {
      throw AppError.validation(
        `Document "${doc.title}" is not ready for Q&A (status: ${doc.processingStatus})`,
      );
    }
    verifiedDocIds.push(doc.id);
  }

  const chunks = docRepo.listChunksByMaterials
    ? await docRepo.listChunksByMaterials(verifiedDocIds, verified.userId)
    : (
        await Promise.all(
          verifiedDocIds.map((id) => docRepo.listChunksByMaterial(id, verified.userId)),
        )
      ).flat();

  if (chunks.length === 0) {
    throw AppError.validation('No indexed chunks available for selected document(s)');
  }

  let ranked: Array<{ chunk: DocumentChunkRecord; score: number }> | null = null;
  let queryEmbedding: number[] | undefined;

  if (getActiveRetrievalMode() === 'vector_hybrid') {
    const embeddedQuery = await generateEmbeddingsForTexts([parsed.data.question]);
    queryEmbedding = embeddedQuery?.vectors[0];
    if (queryEmbedding && docRepo.searchChunksByVector) {
      ranked = await docRepo.searchChunksByVector(
        verified.userId,
        queryEmbedding,
        verifiedDocIds,
        parsed.data.topK,
      );
    }
  }

  const resolvedRanked =
    ranked && ranked.length > 0
      ? ranked
      : rankAndRetrieveChunks(
          chunks,
          parsed.data.question,
          parsed.data.topK,
          queryEmbedding,
        );
  const { contextXml, citations } = formatSandboxedDocumentContext(resolvedRanked);

  const aiResult = await createAIHarnessManager({
    aiRepo,
    docRepo,
    transport,
  }).executeText({
    userId: verified.userId,
    actorRole: verified.role,
    taskType: 'document_qa',
    variables: {
      documentContext: contextXml,
      language: parsed.data.language,
      userPrompt: parsed.data.question,
    },
    bypassCache: true,
  });

  return {
    answer: aiResult.content,
    citations,
    retrievalMode: getActiveRetrievalMode(),
    modelId: aiResult.modelId,
  };
}

export async function generateDerivativeFromDocumentForStudent(
  actor: AuthenticatedActor | null | undefined,
  documentId: string,
  rawInput: unknown,
  docRepo: DocumentRepository = getActiveDocumentRepository(),
  tutorMaterialsRepo: TutorMaterialsRepository = getActiveTutorMaterialsRepository(),
  quizRepo: QuizRepository = getActiveQuizRepository(),
  flashcardRepo: FlashcardRepository = getActiveFlashcardRepository(),
  aiRepo: AIRepository = getActiveAIRepository(),
  transport: OpenRouterTransport = getOpenRouterTransport(),
): Promise<{
  target: 'summary' | 'notes' | 'quiz' | 'flashcards';
  citations: RankedChunkCitation[];
  material?: GeneratedContentRecord;
  quiz?: QuizRecord;
  questions?: QuestionRecord[];
  deck?: FlashcardDeckRecord;
  cards?: FlashcardRecord[];
}> {
  const verified = requireAuth(actor);
  const document = await docRepo.findMaterialById(documentId);
  if (!document || document.processingStatus === 'deleted') {
    throw AppError.notFound('Uploaded document');
  }
  assertResourceOwnership(verified, document.userId);

  const parsed = documentDerivativeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw AppError.validation(
      'Invalid document derivative generation payload',
      parsed.error.flatten(),
    );
  }

  const data = parsed.data;
  const chunks = await docRepo.listChunksByMaterial(document.id, verified.userId);
  if (chunks.length === 0) {
    throw AppError.validation('No indexed chunks available for this document');
  }

  const ranked = rankAndRetrieveChunks(chunks, document.title, 6);
  const { contextXml, citations } = formatSandboxedDocumentContext(ranked);

  if (data.target === 'summary' || data.target === 'notes') {
    const materialType =
      data.materialType ??
      (data.target === 'summary' ? 'chapter_summary' : 'detailed_notes');

    const aiGenerated = await createAIHarnessManager({
      aiRepo,
      docRepo,
      transport,
    }).executeStructured({
      userId: verified.userId,
      actorRole: verified.role,
      taskType: data.target === 'summary' ? 'summarization' : 'explanation',
      schema: structuredMaterialOutputSchema,
      variables: {
        topicTitle: document.title,
        curriculumContext: `Uploaded Document: ${document.originalFilename}`,
        materialType,
        language: data.language,
        depth: data.explanationDepth,
        userPrompt: `Ground all notes strictly in these sandboxed document chunks:\n${contextXml}`,
      },
      bypassCache: true,
    });

    const createdMaterial = await tutorMaterialsRepo.createMaterial({
      userId: verified.userId,
      subjectId: document.subjectId,
      chapterId: document.chapterId,
      topicId: document.topicId,
      uploadedMaterialId: document.id,
      materialType,
      title: aiGenerated.data.title,
      contentMarkdown: `# ${aiGenerated.data.title}\n\n> ${aiGenerated.data.summary}\n\n${aiGenerated.data.contentMarkdown}`,
      structuredSections: {
        summary: aiGenerated.data.summary,
        keyTakeaways: aiGenerated.data.keyTakeaways,
        formulasOrDefinitions: aiGenerated.data.formulasOrDefinitions ?? [],
        practicePrompts: aiGenerated.data.practicePrompts ?? [],
      },
      language: data.language,
      explanationDepth: data.explanationDepth,
      modelId: aiGenerated.modelId,
      isSavedToLibrary: true,
      isPublishedByAdmin: false,
      isFlagged: false,
    });

    return {
      target: data.target,
      citations,
      material: createdMaterial,
    };
  }

  if (data.target === 'quiz') {
    const aiQuiz = await createAIHarnessManager({
      aiRepo,
      docRepo,
      transport,
    }).executeStructured({
      userId: verified.userId,
      actorRole: verified.role,
      taskType: 'quiz_generation',
      schema: structuredQuizOutputSchema,
      variables: {
        topicTitle: document.title,
        curriculumContext: `Uploaded Document: ${document.originalFilename}`,
        difficulty: data.difficulty,
        questionCount: data.itemCount,
        language: data.language,
        userPrompt: `Ground all quiz questions strictly in these sandboxed document chunks:\n${contextXml}`,
      },
      bypassCache: true,
    });

    const createdQuiz = await quizRepo.createQuiz({
      userId: verified.userId,
      title: aiQuiz.data.title,
      mode: 'practice',
      subjectId: document.subjectId,
      chapterId: document.chapterId,
      topicIds: document.topicId ? [document.topicId] : [],
      uploadedMaterialId: document.id,
      difficulty: data.difficulty,
      questionTypes: ['single_mcq'],
      questionCount: aiQuiz.data.questions.length,
      negativeMarkingFactor: 0,
      feedbackTiming: 'after_submission',
      language: data.language,
      modelId: aiQuiz.modelId,
    });

    const createdQuestions = await quizRepo.createQuestionsBulk(
      aiQuiz.data.questions.map((q, idx) => ({
        quizId: createdQuiz.id,
        userId: verified.userId,
        topicId: document.topicId,
        order: idx + 1,
        questionType: q.questionType,
        difficulty: q.difficulty,
        promptText: q.promptText,
        options: q.options ?? [],
        correctOptionIds: q.correctOptionIds ?? [],
        expectedShortAnswerRubric: q.expectedShortAnswerRubric,
        explanation: q.explanation,
        points: q.points ?? 1,
      })),
    );

    return {
      target: 'quiz',
      citations,
      quiz: createdQuiz,
      questions: createdQuestions,
    };
  }

  // target === 'flashcards'
  const aiCards = await createAIHarnessManager({
    aiRepo,
    docRepo,
    transport,
  }).executeStructured({
    userId: verified.userId,
    actorRole: verified.role,
    taskType: 'flashcards',
    schema: structuredFlashcardOutputSchema,
    variables: {
      topicTitle: document.title,
      curriculumContext: `Uploaded Document: ${document.originalFilename}`,
      language: data.language,
      userPrompt: `Generate ${data.itemCount} flashcards grounded strictly in these sandboxed document chunks:\n${contextXml}`,
    },
    bypassCache: true,
  });

  const createdDeck = await flashcardRepo.createDeck({
    userId: verified.userId,
    title: aiCards.data.title,
    description: `Generated from uploaded document: ${document.originalFilename}`,
    subjectId: document.subjectId,
    chapterId: document.chapterId,
    topicId: document.topicId,
    uploadedMaterialId: document.id,
    cardCount: aiCards.data.cards.length,
    language: data.language,
  });

  const now = new Date();
  const createdCards = await flashcardRepo.createCardsBulk(
    aiCards.data.cards.map((c) => ({
      deckId: createdDeck.id,
      userId: verified.userId,
      topicId: document.topicId,
      front: c.front,
      back: c.back,
      hint: c.hint,
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: now,
      masteryState: 'new',
    })),
  );

  return {
    target: 'flashcards',
    citations,
    deck: createdDeck,
    cards: createdCards,
  };
}
