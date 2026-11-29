import type {
  MaterialTemplateMetadata,
  MaterialSectionKey,
  MaterialDetailLevel,
  MaterialLength,
  MaterialFormattingStyle,
} from '@/config/learning-materials-catalog';
import type {
  ExplanationDepth,
  MaterialType,
  SupportedLanguage,
} from '@/types/domain';

export interface SubjectOption {
  id: string;
  code: string;
  name: string;
  nameBn?: string;
}

export interface ChapterOption {
  id: string;
  subjectId: string;
  code?: string;
  name: string;
  nameBn?: string;
}

export interface TopicOption {
  id: string;
  subjectId: string;
  chapterId: string;
  code: string;
  title: string;
  titleBn?: string;
  description?: string;
}

export interface UploadedDocOption {
  id: string;
  title: string;
  originalFilename: string;
  format?: string;
  processingStatus: string;
  chunkCount?: number;
}

export interface StructuredMaterialSectionsDTO {
  summary: string;
  keyTakeaways: string[];
  formulasOrDefinitions: Array<{ term: string; detail: string }>;
  practicePrompts: string[];
}

export interface MaterialGenerationOptionsDTO {
  detailLevel?: MaterialDetailLevel;
  length?: MaterialLength;
  formattingStyle?: MaterialFormattingStyle;
  includeExamples?: boolean;
  includePracticeQuestions?: boolean;
  includeSummary?: boolean;
  targetExamFocus?: string;
}

export interface GeneratedMaterialItem {
  id: string;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  uploadedMaterialId?: string;
  materialType: MaterialType;
  title: string;
  contentMarkdown: string;
  structuredSections?: StructuredMaterialSectionsDTO;
  language: SupportedLanguage;
  explanationDepth: ExplanationDepth;
  modelId: string;
  isSavedToLibrary: boolean;
  isFavorite?: boolean;
  isPublishedByAdmin?: boolean;
  isFlagged: boolean;
  templateId?: string;
  customTopicTitle?: string;
  sourceRefs?: {
    topicIds?: string[];
    uploadedMaterialIds?: string[];
    savedMaterialIds?: string[];
    customTopicTitle?: string;
  };
  generationOptions?: MaterialGenerationOptionsDTO;
  createdAt: string;
  updatedAt?: string;
}

export interface GenerateMaterialRequestPayload {
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  topicIds?: string[];
  customTopicTitle?: string;
  uploadedMaterialId?: string;
  uploadedMaterialIds?: string[];
  savedMaterialIds?: string[];
  materialType: MaterialType;
  templateId?: string;
  language: SupportedLanguage;
  explanationDepth: ExplanationDepth;
  customInstructions?: string;
  generationOptions?: MaterialGenerationOptionsDTO;
  overrideModelId?: string;
  saveToLibrary: boolean;
  regenerate: boolean;
}

export interface ApiBannerError {
  status: number;
  message: string;
}

export type {
  MaterialTemplateMetadata,
  MaterialSectionKey,
  MaterialDetailLevel,
  MaterialLength,
  MaterialFormattingStyle,
};

export async function parseApiErrorResponse(
  res: Response,
  fallbackMessage: string,
): Promise<ApiBannerError> {
  try {
    const json = (await res.json()) as {
      error?: { message?: string };
    };
    if (res.status === 401) {
      return {
        status: 401,
        message: 'Your session has expired or you are not signed in. Please sign in to continue.',
      };
    }
    return {
      status: res.status,
      message: json.error?.message || fallbackMessage,
    };
  } catch {
    return {
      status: res.status,
      message:
        res.status === 401
          ? 'Please sign in to generate and manage study materials.'
          : res.status === 503
            ? 'The AI or database service is temporarily unavailable. Please retry in a moment.'
            : fallbackMessage,
    };
  }
}
