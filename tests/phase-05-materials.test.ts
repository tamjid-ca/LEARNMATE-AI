import { beforeEach, describe, expect, it } from 'vitest';
import type {
  OpenRouterCompletionRequest,
  OpenRouterCompletionResponse,
} from '../src/lib/ai/openrouter-client.ts';
import {
  InMemoryAIRepository,
  setActiveAIRepository,
} from '../src/modules/ai/ai-repository.ts';
import {
  InMemoryHarnessSettingsRepository,
  setActiveHarnessSettingsRepository,
} from '../src/modules/ai/harness/harness-settings-repository.ts';
import {
  InMemoryCurriculumRepository,
  setActiveCurriculumRepository,
} from '../src/modules/curriculum/curriculum-repository.ts';
import { SEED_IDS } from '../src/modules/curriculum/seed-data.ts';
import {
  InMemoryDocumentRepository,
  setActiveDocumentRepository,
} from '../src/modules/documents/document-repository.ts';
import {
  InMemoryTutorMaterialsRepository,
  setActiveTutorMaterialsRepository,
} from '../src/modules/tutor/tutor-materials-repository.ts';
import {
  duplicateLearningMaterialForStudent,
  generateLearningMaterialForStudent,
  listLearningMaterialsForStudent,
  listMaterialTemplatesForStudent,
  regenerateMaterialSectionForStudent,
  updateLearningMaterialForStudent,
} from '../src/modules/tutor/tutor-materials-service.ts';

describe('Phase 05 — Study Materials Studio & Shared AI Harness', () => {
  let tutorRepo: InMemoryTutorMaterialsRepository;
  let curriculumRepo: InMemoryCurriculumRepository;
  let aiRepo: InMemoryAIRepository;
  let docRepo: InMemoryDocumentRepository;
  let harnessSettingsRepo: InMemoryHarnessSettingsRepository;

  const studentA = {
    userId: '66f000000000000000000501',
    email: 'student.a@phase05.test',
    role: 'student' as const,
  };

  const studentB = {
    userId: '66f000000000000000000502',
    email: 'student.b@phase05.test',
    role: 'student' as const,
  };

  beforeEach(() => {
    tutorRepo = new InMemoryTutorMaterialsRepository();
    curriculumRepo = new InMemoryCurriculumRepository();
    aiRepo = new InMemoryAIRepository();
    docRepo = new InMemoryDocumentRepository();
    harnessSettingsRepo = new InMemoryHarnessSettingsRepository();

    setActiveTutorMaterialsRepository(tutorRepo);
    setActiveCurriculumRepository(curriculumRepo);
    setActiveAIRepository(aiRepo);
    setActiveDocumentRepository(docRepo);
    setActiveHarnessSettingsRepository(harnessSettingsRepo);
  });

  it('lists 6 curated material templates and 12 study formats for authenticated learners', async () => {
    await expect(listMaterialTemplatesForStudent(null)).rejects.toMatchObject({
      statusCode: 401,
    });

    const catalog = await listMaterialTemplatesForStudent(studentA);
    expect(catalog.templates).toHaveLength(6);
    expect(catalog.materialTypes).toHaveLength(12);
    expect(catalog.templates.map((t) => t.id)).toContain('board_cq_mastery');
    expect(catalog.templates.map((t) => t.id)).toContain('document_synthesis_brief');
  });

  it('generates multi-source study materials grounded in topics, RAG docs, saved notes, and template options', async () => {
    const uploadedDoc = await docRepo.createMaterial({
      userId: studentA.userId,
      subjectId: SEED_IDS.subjects.hscPhysics,
      title: 'Mechanics Lecture Handout',
      originalFilename: 'mechanics-handout.txt',
      format: 'txt',
      mimeType: 'text/plain',
      byteSize: 420,
      storageProvider: 'local_disk',
      storageKey: 'users/a/docs/mechanics.txt',
      processingStatus: 'ready',
      extractionStatus: 'completed',
      chunkingStatus: 'completed',
      pageCount: 2,
      chunkCount: 1,
      retryCount: 0,
    });

    await docRepo.createChunksBulk([
      {
        materialId: uploadedDoc.id,
        userId: studentA.userId,
        chunkIndex: 0,
        pageNumber: 1,
        sectionHeading: 'Force & Inertia',
        content: 'Newton second law establishes F = ma when mass remains constant in inertial frames.',
        tokenEstimate: 22,
        keywords: ['newton', 'second', 'law', 'force', 'inertia', 'mass'],
      },
    ]);

    const seedNote = await tutorRepo.createMaterial({
      userId: studentA.userId,
      subjectId: SEED_IDS.subjects.hscPhysics,
      materialType: 'key_concepts',
      title: 'Alpha Mechanics Primer',
      contentMarkdown: '# Alpha Mechanics Primer\nNet force drives acceleration cleanly.',
      language: 'en',
      explanationDepth: 'beginner',
      modelId: 'openrouter/free',
      isSavedToLibrary: true,
      isFavorite: false,
      isPublishedByAdmin: false,
      isFlagged: false,
    });

    const capturedPrompts: string[] = [];
    const transport = async (req: OpenRouterCompletionRequest): Promise<OpenRouterCompletionResponse> => {
      capturedPrompts.push(req.messages.map((m) => m.content).join('\n'));
      return {
        content: JSON.stringify({
          title: 'Combined Dynamics & Inertia Pack',
          summary: 'Synthesized HSC-level study sheet merging syllabus law, lecture notes, and saved primer.',
          contentMarkdown: '## Core Principle\nNet force equals rate of change of momentum.',
          keyTakeaways: [
            'Inertia resists velocity changes.',
            'Net force is vector sum of all external forces.',
          ],
          formulasOrDefinitions: [
            { term: 'F = ma', detail: 'SI unit Newton (kg·m/s²) for constant mass systems.' },
          ],
          practicePrompts: [
            'Calculate acceleration of a 4 kg block pulled with 20 N net force.',
            'Distinguish mass from weight cleanly.',
          ],
        }),
        modelId: 'openrouter/free',
        promptTokens: 160,
        completionTokens: 140,
        totalTokens: 300,
      };
    };

    const result = await generateLearningMaterialForStudent(
      studentA,
      {
        subjectId: SEED_IDS.subjects.hscPhysics,
        topicIds: [SEED_IDS.topics.newtonsLaws],
        customTopicTitle: 'Force & Momentum Synthesis',
        uploadedMaterialIds: [uploadedDoc.id],
        savedMaterialIds: [seedNote.id],
        materialType: 'formula_sheet',
        templateId: 'formula_drill_pack',
        language: 'en',
        explanationDepth: 'intermediate',
        generationOptions: {
          detailLevel: 'comprehensive',
          length: 'long',
          formattingStyle: 'exam_focused',
          includeExamples: true,
          includePracticeQuestions: true,
          targetExamFocus: 'HSC Physics Paper 1',
        },
        saveToLibrary: true,
      },
      tutorRepo,
      curriculumRepo,
      aiRepo,
      transport,
      { docRepo, harnessSettingsRepo },
    );

    expect(result.material.title).toBe('Combined Dynamics & Inertia Pack');
    expect(result.material.templateId).toBe('formula_drill_pack');
    expect(result.material.sourceRefs?.topicIds).toEqual([SEED_IDS.topics.newtonsLaws]);
    expect(result.material.sourceRefs?.uploadedMaterialIds).toEqual([uploadedDoc.id]);
    expect(result.material.sourceRefs?.savedMaterialIds).toEqual([seedNote.id]);
    expect(result.material.generationOptions?.detailLevel).toBe('comprehensive');
    expect(result.material.generationOptions?.targetExamFocus).toBe('HSC Physics Paper 1');
    expect(capturedPrompts[0]).toContain('F = ma when mass remains constant');
    expect(capturedPrompts[0]).toContain('Alpha Mechanics Primer');
  });

  it('enforces ownership checks on private source docs/materials, duplication, and section regeneration', async () => {
    const privateDocA = await docRepo.createMaterial({
      userId: studentA.userId,
      title: 'Private Note A',
      originalFilename: 'private-a.txt',
      format: 'txt',
      mimeType: 'text/plain',
      byteSize: 100,
      storageProvider: 'local_disk',
      storageKey: 'users/a/docs/private.txt',
      processingStatus: 'ready',
      extractionStatus: 'completed',
      chunkingStatus: 'completed',
      chunkCount: 0,
      retryCount: 0,
    });

    const privateMaterialA = await tutorRepo.createMaterial({
      userId: studentA.userId,
      materialType: 'detailed_notes',
      title: 'Student A Exclusive Guide',
      contentMarkdown: '# Exclusive Guide\nOriginal body section.',
      language: 'en',
      explanationDepth: 'intermediate',
      modelId: 'openrouter/free',
      isSavedToLibrary: true,
      isFavorite: false,
      isPublishedByAdmin: false,
      isFlagged: false,
    });

    const dummyTransport = async (): Promise<OpenRouterCompletionResponse> => ({
      content: '{}',
      modelId: 'openrouter/free',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    });

    await expect(
      generateLearningMaterialForStudent(
        studentB,
        {
          uploadedMaterialIds: [privateDocA.id],
          materialType: 'topic_explanation',
        },
        tutorRepo,
        curriculumRepo,
        aiRepo,
        dummyTransport,
        { docRepo, harnessSettingsRepo },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      duplicateLearningMaterialForStudent(studentB, privateMaterialA.id, {}, tutorRepo),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      regenerateMaterialSectionForStudent(
        studentB,
        privateMaterialA.id,
        { sectionKey: 'keyTakeaways' },
        tutorRepo,
        curriculumRepo,
        aiRepo,
        dummyTransport,
        { harnessSettingsRepo },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('supports favorites, search/sort filtering, duplication, and single-section AI regeneration', async () => {
    const matBeta = await tutorRepo.createMaterial({
      userId: studentA.userId,
      subjectId: SEED_IDS.subjects.hscPhysics,
      materialType: 'topic_explanation',
      title: 'Beta Thermodynamics',
      contentMarkdown:
        '# Beta Thermodynamics\n> **Topic Explanation**: Initial summary line.\n\n## Core Narrative\nFirst law conserves internal energy.\n\n## Key Takeaways\n- Original takeaway 1\n\n## Formulas & Important Definitions\n- **dU = dQ - dW**: First law equation.\n\n## Self-Check Practice Questions\n1. Original practice prompt?',
      structuredSections: {
        summary: 'Initial summary line.',
        keyTakeaways: ['Original takeaway 1'],
        formulasOrDefinitions: [{ term: 'dU = dQ - dW', detail: 'First law equation.' }],
        practicePrompts: ['Original practice prompt?'],
      },
      language: 'en',
      explanationDepth: 'intermediate',
      modelId: 'openrouter/free',
      isSavedToLibrary: true,
      isFavorite: false,
      isPublishedByAdmin: false,
      isFlagged: false,
    });

    await tutorRepo.createMaterial({
      userId: studentA.userId,
      subjectId: SEED_IDS.subjects.hscPhysics,
      materialType: 'formula_sheet',
      title: 'Alpha Electrostatics Formulas',
      contentMarkdown: '# Alpha Electrostatics Formulas\nCoulomb force law.',
      language: 'en',
      explanationDepth: 'advanced',
      modelId: 'openrouter/free',
      isSavedToLibrary: true,
      isFavorite: true,
      isPublishedByAdmin: false,
      isFlagged: false,
    });

    // Toggle favorite on Beta Thermodynamics
    const favRes = await updateLearningMaterialForStudent(
      studentA,
      matBeta.id,
      { isFavorite: true },
      tutorRepo,
    );
    expect(favRes.material.isFavorite).toBe(true);

    // Search + Favorites + Title sort
    const filtered = await listLearningMaterialsForStudent(
      studentA,
      { favoritesOnly: 'true', search: 'Electrostatics', sortBy: 'title' },
      tutorRepo,
    );
    expect(filtered.materials).toHaveLength(1);
    expect(filtered.materials[0]?.title).toBe('Alpha Electrostatics Formulas');

    const titleSortedAll = await listLearningMaterialsForStudent(
      studentA,
      { sortBy: 'title' },
      tutorRepo,
    );
    expect(titleSortedAll.materials.map((m) => m.title)).toEqual([
      'Alpha Electrostatics Formulas',
      'Beta Thermodynamics',
    ]);

    // Duplicate Beta Thermodynamics
    const duplicated = await duplicateLearningMaterialForStudent(
      studentA,
      matBeta.id,
      {},
      tutorRepo,
    );
    expect(duplicated.material.id).not.toBe(matBeta.id);
    expect(duplicated.material.title).toBe('Beta Thermodynamics (Copy)');
    expect(duplicated.material.isFavorite).toBe(false);
    expect(duplicated.material.structuredSections?.keyTakeaways).toEqual(['Original takeaway 1']);

    // Regenerate ONLY keyTakeaways section on Beta Thermodynamics
    const sectionTransport = async (): Promise<OpenRouterCompletionResponse> => ({
      content: JSON.stringify({
        keyTakeaways: [
          'Updated takeaway: Heat and work are path functions.',
          'Updated takeaway: Internal energy is a state function.',
        ],
      }),
      modelId: 'openrouter/free',
      promptTokens: 90,
      completionTokens: 60,
      totalTokens: 150,
    });

    const regenRes = await regenerateMaterialSectionForStudent(
      studentA,
      matBeta.id,
      {
        sectionKey: 'keyTakeaways',
        customInstructions: 'Emphasize state vs path functions.',
      },
      tutorRepo,
      curriculumRepo,
      aiRepo,
      sectionTransport,
      { harnessSettingsRepo },
    );

    expect(regenRes.regeneratedSection).toBe('keyTakeaways');
    expect(regenRes.material.structuredSections?.keyTakeaways).toEqual([
      'Updated takeaway: Heat and work are path functions.',
      'Updated takeaway: Internal energy is a state function.',
    ]);
    // Untouched sections & core body remain intact!
    expect(regenRes.material.structuredSections?.summary).toBe('Initial summary line.');
    expect(regenRes.material.structuredSections?.formulasOrDefinitions).toEqual([
      { term: 'dU = dQ - dW', detail: 'First law equation.' },
    ]);
    expect(regenRes.material.structuredSections?.practicePrompts).toEqual([
      'Original practice prompt?',
    ]);
    expect(regenRes.material.contentMarkdown).toContain('First law conserves internal energy.');
    expect(regenRes.material.contentMarkdown).toContain('Updated takeaway: Heat and work are path functions.');
  });
});
