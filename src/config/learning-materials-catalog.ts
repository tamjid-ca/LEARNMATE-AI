/**
 * LearnMate AI — Learning Material Types & Tutor Response Modes Catalog
 * Safe for both server services and client components.
 */

import type { ExplanationDepth, MaterialType, SupportedLanguage } from '../types/domain.ts';

export interface MaterialTypeMetadata {
  type: MaterialType;
  labelEn: string;
  labelBn: string;
  descriptionEn: string;
  descriptionBn: string;
}

export const LEARNING_MATERIAL_CATALOG: readonly MaterialTypeMetadata[] = [
  {
    type: 'topic_explanation',
    labelEn: 'Topic Explanation',
    labelBn: 'টপিক ব্যাখ্যা',
    descriptionEn: 'Intuitive step-by-step conceptual breakdown with derivations.',
    descriptionBn: 'সহজবোধ্য ধাপে ধাপে তাত্ত্বিক ও গাণিতিক ব্যাখ্যা।',
  },
  {
    type: 'chapter_summary',
    labelEn: 'Chapter Summary',
    labelBn: 'অধ্যায় সারাংশ',
    descriptionEn: 'High-yield executive summary of the entire chapter.',
    descriptionBn: 'সম্পূর্ণ অধ্যায়ের মূল অংশের সংক্ষিপ্ত সারসংক্ষেপ।',
  },
  {
    type: 'detailed_notes',
    labelEn: 'Detailed Study Notes',
    labelBn: 'বিস্তারিত হ্যান্ডনোট',
    descriptionEn: 'Comprehensive board-exam and admission-ready lecture notes.',
    descriptionBn: 'বোর্ড ও ভর্তি পরীক্ষার উপযোগী পূর্ণাঙ্গ লেকচার নোট।',
  },
  {
    type: 'quick_revision_notes',
    labelEn: 'Quick Revision Notes',
    labelBn: 'দ্রুত রিভিশন নোট',
    descriptionEn: 'Last-minute bullet points for pre-exam revision.',
    descriptionBn: 'পরীক্ষার আগের রাতে দ্রুত রিভিশনের জন্য বুলেট পয়েন্ট।',
  },
  {
    type: 'important_definitions',
    labelEn: 'Important Definitions',
    labelBn: 'গুরুত্বপূর্ণ সংজ্ঞা (ক-নম্বর)',
    descriptionEn: 'Exact textbook definitions for 1-mark and 2-mark board questions.',
    descriptionBn: 'সৃজনশীল ক ও খ নম্বরের জন্য নির্ভুল সংজ্ঞা সংকলন।',
  },
  {
    type: 'formula_sheet',
    labelEn: 'Formula & Equation Sheet',
    labelBn: 'সূত্র ও সমীকরণ তালিকা',
    descriptionEn: 'All mathematical formulas, units, constants, and conditions.',
    descriptionBn: 'সকল গাণিতিক সূত্র, একক, ধ্রুবক ও প্রয়োগের শর্তাবলি।',
  },
  {
    type: 'key_concepts',
    labelEn: 'Key Concepts Map',
    labelBn: 'মূল ধারণা মানচিত্র',
    descriptionEn: 'Core mental models and relationships between concepts.',
    descriptionBn: 'টপিকের মূল ধারণা ও পারস্পরিক সম্পর্ক বিশ্লেষণ।',
  },
  {
    type: 'examples',
    labelEn: 'Worked Examples & Solutions',
    labelBn: 'সমাধানসহ গাণিতিক উদাহরণ',
    descriptionEn: 'Step-by-step solved numerical and conceptual problems.',
    descriptionBn: 'ধাপে ধাপে সমাধানকৃত গাণিতিক ও সৃজনশীল সমস্যা।',
  },
  {
    type: 'learning_guidelines',
    labelEn: 'Learning Guidelines',
    labelBn: 'অধ্যয়ন নির্দেশিকা',
    descriptionEn: 'How to master this topic in sequence and what prerequisites to review.',
    descriptionBn: 'টপিকটি কীভাবে ধাপে ধাপে আয়ত্ত করতে হবে তার নির্দেশিকা।',
  },
  {
    type: 'exam_preparation_guidelines',
    labelEn: 'Exam Preparation Guidelines',
    labelBn: 'পরীক্ষা প্রস্তুতি নির্দেশিকা',
    descriptionEn: 'High-frequency question patterns for HSC, SSC, Admission, and BCS.',
    descriptionBn: 'বোর্ড, ভর্তি ও বিসিএস পরীক্ষায় আসার মতো গুরুত্বপূর্ণ প্রশ্নের ধরন।',
  },
  {
    type: 'common_mistakes',
    labelEn: 'Common Mistakes & Pitfalls',
    labelBn: 'সাধারণ ভুল ও সতর্কতা',
    descriptionEn: 'Frequent sign errors, unit traps, and conceptual misconceptions.',
    descriptionBn: 'পরীক্ষায় শিক্ষার্থীদের সচরাচর হওয়া ভুল ও তা এড়ানোর উপায়।',
  },
  {
    type: 'conceptual_faq',
    labelEn: 'Conceptual FAQ',
    labelBn: 'অনুধাবনমূলক প্রশ্নোত্তর (FAQ)',
    descriptionEn: 'Frequently asked "Why" and "How" conceptual questions with answers.',
    descriptionBn: 'গুরুত্বপূর্ণ অনুধাবনমূলক প্রশ্ন ও টু-দ্য-পয়েন্ট উত্তর।',
  },
] as const;

export const TUTOR_STYLE_OPTIONS = [
  { value: 'explanation', labelEn: 'Concept Explanation', labelBn: 'ধারণা ব্যাখ্যা' },
  { value: 'step_by_step', labelEn: 'Step-by-Step Solution', labelBn: 'ধাপে ধাপে সমাধান' },
  { value: 'examples', labelEn: 'Worked Examples', labelBn: 'উদাহরণসহ ব্যাখ্যা' },
  { value: 'definitions', labelEn: 'Key Definitions', labelBn: 'সংজ্ঞা ও পরিভাষা' },
  { value: 'comparison', labelEn: 'Comparison Table', labelBn: 'তুলনামূলক পার্থক্য' },
  { value: 'application', labelEn: 'Practical Application', labelBn: 'বাস্তব প্রয়োগ' },
  { value: 'revision', labelEn: 'Revision Guidance', labelBn: 'রিভিশন গাইড' },
  { value: 'follow_up', labelEn: 'Follow-Up Practice', labelBn: 'অনুশীলন প্রশ্ন' },
] as const;

export const MATERIAL_SECTION_KEYS = [
  'summary',
  'keyTakeaways',
  'formulasOrDefinitions',
  'practicePrompts',
] as const;

export type MaterialSectionKey = (typeof MATERIAL_SECTION_KEYS)[number];

export const MATERIAL_DETAIL_LEVELS = ['concise', 'standard', 'comprehensive'] as const;
export type MaterialDetailLevel = (typeof MATERIAL_DETAIL_LEVELS)[number];

export const MATERIAL_LENGTHS = ['short', 'medium', 'long'] as const;
export type MaterialLength = (typeof MATERIAL_LENGTHS)[number];

export const MATERIAL_FORMATTING_STYLES = [
  'structured',
  'exam_focused',
  'bullet_digest',
  'cornell_notes',
] as const;
export type MaterialFormattingStyle = (typeof MATERIAL_FORMATTING_STYLES)[number];

export interface MaterialTemplateMetadata {
  id: string;
  nameEn: string;
  nameBn: string;
  descriptionEn: string;
  descriptionBn: string;
  materialType: MaterialType;
  defaultLanguage: SupportedLanguage;
  defaultDepth: ExplanationDepth;
  detailLevel: MaterialDetailLevel;
  length: MaterialLength;
  formattingStyle: MaterialFormattingStyle;
  includeExamples: boolean;
  includePracticeQuestions: boolean;
  includeSummary: boolean;
  recommendedFor: string[];
  instructionHint: string;
}

export const MATERIAL_TEMPLATES_CATALOG: readonly MaterialTemplateMetadata[] = [
  {
    id: 'board_cq_mastery',
    nameEn: 'Board CQ & SQ Mastery Pack',
    nameBn: 'বোর্ড সৃজনশীল (CQ) ও সংক্ষিপ্ত প্রশ্ন মাস্টারি',
    descriptionEn: 'Structured for HSC/SSC creative questions (a–d stem breakdown) and marking rubrics.',
    descriptionBn: 'এসএসসি ও এইচএসসি সৃজনশীল (ক-ঘ) ও অনুধাবনমূলক প্রশ্নের নম্বরভিত্তিক প্রস্তুতি।',
    materialType: 'exam_preparation_guidelines',
    defaultLanguage: 'en',
    defaultDepth: 'intermediate',
    detailLevel: 'standard',
    length: 'medium',
    formattingStyle: 'exam_focused',
    includeExamples: true,
    includePracticeQuestions: true,
    includeSummary: true,
    recommendedFor: ['SSC', 'HSC', 'Board Exams'],
    instructionHint: 'Organize key knowledge, comprehension, application, and higher-order takeaways aligned with board exam rubrics.',
  },
  {
    id: 'admission_sprint',
    nameEn: 'Admission & MCQ High-Yield Sprint',
    nameBn: 'ভর্তি ও এমসিকিউ হাই-ইয়েল্ড স্প্রিন্ট',
    descriptionEn: 'Rapid concept traps, shortcut identities, and competitive MCQ discriminators.',
    descriptionBn: 'ভর্তি পরীক্ষার শর্টকাট, ট্র্যাপ সতর্কতা এবং গুরুত্বপূর্ণ এমসিকিউ বিশ্লেষণ।',
    materialType: 'common_mistakes',
    defaultLanguage: 'en',
    defaultDepth: 'advanced',
    detailLevel: 'concise',
    length: 'short',
    formattingStyle: 'bullet_digest',
    includeExamples: true,
    includePracticeQuestions: true,
    includeSummary: true,
    recommendedFor: ['Admission', 'BCS', 'University Test'],
    instructionHint: 'Prioritize common exam traps, shortcut tricks, boundary cases, and high-frequency MCQ nuances.',
  },
  {
    id: 'formula_drill_pack',
    nameEn: 'Formula & Derivation Drill Sheet',
    nameBn: 'সূত্র ও প্রমাণ অনুশীলন শীট',
    descriptionEn: 'All core equations, SI units, variable meanings, conditions of validity, and numerical drills.',
    descriptionBn: 'সকল মূল সূত্র, একক, চলকের অর্থ, প্রয়োগের শর্ত এবং গাণিতিক সমস্যা।',
    materialType: 'formula_sheet',
    defaultLanguage: 'en',
    defaultDepth: 'intermediate',
    detailLevel: 'standard',
    length: 'medium',
    formattingStyle: 'structured',
    includeExamples: true,
    includePracticeQuestions: true,
    includeSummary: true,
    recommendedFor: ['Physics', 'Chemistry', 'Mathematics'],
    instructionHint: 'Provide clean equation definitions with variable units, applicability limits, and solved numerical steps.',
  },
  {
    id: 'deep_concept_walkthrough',
    nameEn: 'First-Principles Concept Guide',
    nameBn: 'মৌলিক ধারণা থেকে গভীর বিশ্লেষণ',
    descriptionEn: 'Step-by-step intuition builder connecting prerequisites, derivations, and real-world intuition.',
    descriptionBn: 'পূর্ববর্তী ধারণা থেকে ধাপে ধাপে মূল তত্ত্ব ও বাস্তব উদাহরণসহ পূর্ণাঙ্গ ব্যাখ্যা।',
    materialType: 'topic_explanation',
    defaultLanguage: 'en',
    defaultDepth: 'advanced',
    detailLevel: 'comprehensive',
    length: 'long',
    formattingStyle: 'cornell_notes',
    includeExamples: true,
    includePracticeQuestions: true,
    includeSummary: true,
    recommendedFor: ['Deep Mastery', 'University', 'Olympiad'],
    instructionHint: 'Build intuition from first principles, include worked derivations, analogies, and progressive check questions.',
  },
  {
    id: 'exam_night_cheat_sheet',
    nameEn: 'Night-Before Quick Revision',
    nameBn: 'পরীক্ষার আগের রাতের দ্রুত রিভিশন',
    descriptionEn: 'Ultra-scannable last-minute summary with must-remember facts and high-ROI checklists.',
    descriptionBn: 'কম সময়ে পূর্ণ অধ্যায় ঝালিয়ে নেওয়ার জন্য সংক্ষিপ্ত ও সুসংগঠিত রিভিশন নোট।',
    materialType: 'quick_revision_notes',
    defaultLanguage: 'en',
    defaultDepth: 'beginner',
    detailLevel: 'concise',
    length: 'short',
    formattingStyle: 'bullet_digest',
    includeExamples: false,
    includePracticeQuestions: true,
    includeSummary: true,
    recommendedFor: ['Last-Minute Review', 'Quiz Prep'],
    instructionHint: 'Keep every bullet ultra-crisp for 5-minute revision before an exam.',
  },
  {
    id: 'document_synthesis_brief',
    nameEn: 'Multi-Source Lecture & Note Synthesizer',
    nameBn: 'বহু-উৎস লেকচার ও নোট সংকলন',
    descriptionEn: 'Merges syllabus topics, uploaded PDFs/notes, and saved library notes into one unified guide.',
    descriptionBn: 'সিলেবাস, আপলোড করা নোট ও সংরক্ষিত ম্যাটেরিয়াল একত্রে সাজিয়ে একটি পূর্ণাঙ্গ গাইড।',
    materialType: 'chapter_summary',
    defaultLanguage: 'en',
    defaultDepth: 'intermediate',
    detailLevel: 'comprehensive',
    length: 'long',
    formattingStyle: 'structured',
    includeExamples: true,
    includePracticeQuestions: true,
    includeSummary: true,
    recommendedFor: ['Lecture Notes', 'Merged Study Guide'],
    instructionHint: 'Synthesize and reconcile key concepts cleanly across all selected sources without losing critical equations or terminology.',
  },
] as const;

export function findMaterialTemplateById(id?: string): MaterialTemplateMetadata | undefined {
  if (!id) return undefined;
  return MATERIAL_TEMPLATES_CATALOG.find((item) => item.id === id);
}
