'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  Layers,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { InlineAlert } from '@/components/shared/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  LEARNING_MATERIAL_CATALOG,
  type MaterialDetailLevel,
  type MaterialFormattingStyle,
  type MaterialLength,
  type MaterialTemplateMetadata,
} from '@/config/learning-materials-catalog';
import { cn } from '@/lib/utils';
import type {
  ExplanationDepth,
  MaterialType,
  SupportedLanguage,
} from '@/types/domain';
import type {
  ApiBannerError,
  GeneratedMaterialItem,
  GenerateMaterialRequestPayload,
  SubjectOption,
  TopicOption,
  UploadedDocOption,
} from './types';

interface MaterialWizardProps {
  isBn: boolean;
  getLabel: (key: string, form?: 'singular' | 'plural', fallback?: string) => string;
  subjects: SubjectOption[];
  topics: TopicOption[];
  uploadedDocs: UploadedDocOption[];
  savedMaterials: GeneratedMaterialItem[];
  templates: readonly MaterialTemplateMetadata[];
  initialTopicId?: string;
  initialSubjectId?: string;
  initialTemplate?: MaterialTemplateMetadata | null;
  generating: boolean;
  generationPhase: number;
  apiError: ApiBannerError | null;
  onDismissError: () => void;
  onGenerate: (payload: GenerateMaterialRequestPayload) => Promise<void>;
  onCancel?: () => void;
}

const STEP_LABELS = [
  { step: 1, titleEn: 'Select Sources', titleBn: 'উৎস নির্বাচন' },
  { step: 2, titleEn: 'Format & Template', titleBn: 'ফরম্যাট ও টেমপ্লেট' },
  { step: 3, titleEn: 'Customize Depth', titleBn: 'কাস্টমাইজেশন' },
  { step: 4, titleEn: 'Generate', titleBn: 'তৈরি করুন' },
] as const;

export function MaterialWizard({
  isBn,
  getLabel,
  subjects,
  topics,
  uploadedDocs,
  savedMaterials,
  templates,
  initialTopicId,
  initialSubjectId,
  initialTemplate,
  generating,
  generationPhase,
  apiError,
  onDismissError,
  onGenerate,
  onCancel,
}: MaterialWizardProps) {
  const subjectLabel = getLabel('subject', 'singular', 'Subject');
  const topicSingular = getLabel('topic', 'singular', 'Topic');
  const topicPlural = getLabel('topic', 'plural', 'Topics');

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Multi-source picker
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(initialSubjectId ?? 'all');
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>(() =>
    initialTopicId ? [initialTopicId] : [],
  );
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [selectedSavedIds, setSelectedSavedIds] = useState<string[]>([]);
  const [customTopicTitle, setCustomTopicTitle] = useState<string>('');
  const [sourceSearch, setSourceSearch] = useState<string>('');

  // Step 2: Format & Template
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialTemplate?.id ?? '',
  );
  const [materialType, setMaterialType] = useState<MaterialType>(
    initialTemplate?.materialType ?? 'topic_explanation',
  );

  // Step 3: Customize Generation
  const [language, setLanguage] = useState<SupportedLanguage>(
    initialTemplate?.defaultLanguage ?? (isBn ? 'bn' : 'en'),
  );
  const [depth, setDepth] = useState<ExplanationDepth>(
    initialTemplate?.defaultDepth ?? 'intermediate',
  );
  const [detailLevel, setDetailLevel] = useState<MaterialDetailLevel>(
    initialTemplate?.detailLevel ?? 'standard',
  );
  const [length, setLength] = useState<MaterialLength>(
    initialTemplate?.length ?? 'medium',
  );
  const [formattingStyle, setFormattingStyle] = useState<MaterialFormattingStyle>(
    initialTemplate?.formattingStyle ?? 'structured',
  );
  const [includeExamples, setIncludeExamples] = useState<boolean>(
    initialTemplate?.includeExamples ?? true,
  );
  const [includePracticeQuestions, setIncludePracticeQuestions] = useState<boolean>(
    initialTemplate?.includePracticeQuestions ?? true,
  );
  const [includeSummary, setIncludeSummary] = useState<boolean>(
    initialTemplate?.includeSummary ?? true,
  );
  const [saveToLibrary, setSaveToLibrary] = useState<boolean>(true);
  const [targetExamFocus, setTargetExamFocus] = useState<string>('');
  const [customInstructions, setCustomInstructions] = useState<string>('');
  const [overrideModelId, setOverrideModelId] = useState<string>('');
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);

  const filteredTopics = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return topics.filter((t) => {
      if (selectedSubjectId !== 'all' && t.subjectId !== selectedSubjectId) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        Boolean(t.titleBn?.toLowerCase().includes(q)) ||
        t.code.toLowerCase().includes(q)
      );
    });
  }, [topics, selectedSubjectId, sourceSearch]);

  const readyDocs = useMemo(
    () => uploadedDocs.filter((d) => d.processingStatus !== 'deleted'),
    [uploadedDocs],
  );

  const totalSelectedSources =
    selectedTopicIds.length +
    selectedDocIds.length +
    selectedSavedIds.length +
    (customTopicTitle.trim().length >= 2 ? 1 : 0);

  function toggleId(list: string[], setList: (next: string[]) => void, id: string, max: number) {
    if (list.includes(id)) {
      setList(list.filter((item) => item !== id));
    } else if (list.length < max) {
      setList([...list, id]);
    }
  }

  function applyTemplatePreset(tpl: MaterialTemplateMetadata) {
    setSelectedTemplateId(tpl.id);
    setMaterialType(tpl.materialType);
    setLanguage(tpl.defaultLanguage);
    setDepth(tpl.defaultDepth);
    setDetailLevel(tpl.detailLevel);
    setLength(tpl.length);
    setFormattingStyle(tpl.formattingStyle);
    setIncludeExamples(tpl.includeExamples);
    setIncludePracticeQuestions(tpl.includePracticeQuestions);
    setIncludeSummary(tpl.includeSummary);
  }

  function buildPayload(regenerate = false): GenerateMaterialRequestPayload {
    const effectiveSubjectId =
      selectedSubjectId !== 'all'
        ? selectedSubjectId
        : topics.find((t) => t.id === selectedTopicIds[0])?.subjectId;

    return {
      subjectId: effectiveSubjectId || undefined,
      topicId: selectedTopicIds[0] || undefined,
      topicIds: selectedTopicIds.length > 0 ? selectedTopicIds : undefined,
      customTopicTitle: customTopicTitle.trim() || undefined,
      uploadedMaterialId: selectedDocIds[0] || undefined,
      uploadedMaterialIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
      savedMaterialIds: selectedSavedIds.length > 0 ? selectedSavedIds : undefined,
      materialType,
      templateId: selectedTemplateId || undefined,
      language,
      explanationDepth: depth,
      customInstructions: customInstructions.trim() || undefined,
      overrideModelId: overrideModelId.trim() || undefined,
      generationOptions: {
        detailLevel,
        length,
        formattingStyle,
        includeExamples,
        includePracticeQuestions,
        includeSummary,
        targetExamFocus: targetExamFocus.trim() || undefined,
      },
      saveToLibrary,
      regenerate,
    };
  }

  async function handleSubmitGenerate(regenerate = false) {
    onDismissError();
    setStep(4);
    await onGenerate(buildPayload(regenerate));
  }

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );
  const activeTypeMeta = useMemo(
    () => LEARNING_MATERIAL_CATALOG.find((m) => m.type === materialType),
    [materialType],
  );

  const progressPercent = !generating
    ? generationPhase === 3
      ? 100
      : 0
    : generationPhase === 1
      ? 35
      : generationPhase === 2
        ? 75
        : 95;

  return (
    <Card className="border-[var(--border)] shadow-sm">
      <CardHeader className="space-y-4 border-b border-[var(--border)] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Wand2 className="size-5 text-[var(--primary)]" />
              <span>{isBn ? 'স্টাডি ম্যাটেরিয়াল জেনারেটর স্টুডিও' : 'Guided Material Studio'}</span>
            </CardTitle>
            <CardDescription className="mt-1">
              {isBn
                ? 'সিলেবাস, আপলোড করা নোট ও সংরক্ষিত ম্যাটেরিয়াল একত্র করে স্ট্রাকচার্ড নোট তৈরি করুন।'
                : `Combine ${topicPlural.toLowerCase()}, uploaded notes, and library references into exam-ready study guides.`}
            </CardDescription>
          </div>
          {onCancel ? (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={generating}>
              {isBn ? 'বন্ধ করুন' : 'Back to Library'}
            </Button>
          ) : null}
        </div>

        {/* 4-Step Indicator */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEP_LABELS.map((item) => {
            const isCurrent = step === item.step;
            const isDone = step > item.step;
            return (
              <button
                key={item.step}
                type="button"
                disabled={generating || (item.step > 1 && totalSelectedSources === 0)}
                onClick={() => setStep(item.step)}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors',
                  isCurrent
                    ? 'border-[var(--primary)] bg-[var(--accent)] text-[var(--foreground)]'
                    : isDone
                      ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50 disabled:cursor-not-allowed disabled:opacity-50',
                )}
              >
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                    isCurrent
                      ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                      : isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[var(--muted)] text-[var(--muted-foreground)]',
                  )}
                >
                  {isDone ? <Check className="size-3" /> : item.step}
                </span>
                <span className="truncate">{isBn ? item.titleBn : item.titleEn}</span>
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-6">
        {apiError ? (
          <InlineAlert
            variant="destructive"
            title={`Request issue (${apiError.status})`}
            description={apiError.message}
          />
        ) : null}

        {/* STEP 1: Multi-Source Picker */}
        {step === 1 ? (
          <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="custom-topic-input">
                  {isBn
                    ? 'কাস্টম টপিক বা অধ্যায়ের নাম'
                    : `Custom ${topicSingular} or Focus Title`}
                </Label>
                <Input
                  id="custom-topic-input"
                  value={customTopicTitle}
                  onChange={(e) => setCustomTopicTitle(e.target.value)}
                  placeholder={
                    isBn
                      ? 'যেমন: নিউটনের গতির সূত্র ও প্রয়োগ'
                      : 'e.g. Newton’s Laws, Organic Reaction Mechanisms, Calculus Limits'
                  }
                />
                <p className="text-xs text-[var(--muted-foreground)]">
                  {isBn
                    ? 'সরাসরি যেকোনো বিষয় লিখুন অথবা নিচে থেকে সিলেবাস ও নোট নির্বাচন করুন।'
                    : 'Enter a custom focus or pair it with curriculum topics, documents, or library notes below.'}
                </p>
              </div>

              <div className="space-y-2">
                <Label>{isBn ? `${subjectLabel} ফিল্টার` : `Filter by ${subjectLabel}`}</Label>
                <Select value={selectedSubjectId} onValueChange={setSelectedSubjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder={`All ${subjectLabel}s`} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {isBn ? `সকল ${subjectLabel}` : `All ${subjectLabel}s`}
                    </SelectItem>
                    {subjects.map((subj) => (
                      <SelectItem key={subj.id} value={subj.id}>
                        {subj.code ? `${subj.code} · ` : ''}
                        {isBn && subj.nameBn ? subj.nameBn : subj.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {/* Column A: Curriculum Topics */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <BookOpen className="size-4 text-[var(--primary)]" />
                    <span>{topicPlural}</span>
                  </div>
                  <Badge variant="outline">{selectedTopicIds.length}/12</Badge>
                </div>
                <Input
                  value={sourceSearch}
                  onChange={(e) => setSourceSearch(e.target.value)}
                  placeholder={isBn ? 'টপিক খুঁজুন...' : `Search ${topicPlural.toLowerCase()}...`}
                  className="mb-2.5 h-8 text-xs"
                />
                <ScrollArea className="h-48 pr-2">
                  {filteredTopics.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--muted-foreground)]">
                      {isBn
                        ? 'কোনো সিলেবাস টপিক পাওয়া যায়নি। কাস্টম টপিক ব্যবহার করুন।'
                        : `No matching ${topicPlural.toLowerCase()} found. Use a custom title above.`}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredTopics.slice(0, 60).map((topic) => {
                        const checked = selectedTopicIds.includes(topic.id);
                        return (
                          <label
                            key={topic.id}
                            className={cn(
                              'flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors',
                              checked
                                ? 'border-[var(--primary)] bg-[var(--accent)]'
                                : 'border-transparent bg-[var(--card)] hover:bg-[var(--muted)]/50',
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() =>
                                toggleId(selectedTopicIds, setSelectedTopicIds, topic.id, 12)
                              }
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium leading-snug">
                                {isBn && topic.titleBn ? topic.titleBn : topic.title}
                              </div>
                              {topic.code ? (
                                <span className="text-[11px] text-[var(--muted-foreground)]">
                                  {topic.code}
                                </span>
                              ) : null}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </ScrollArea>
              </div>

              {/* Column B: Uploaded Documents */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <FileText className="size-4 text-[var(--primary)]" />
                    <span>{isBn ? 'আপলোড করা ডকুমেন্ট' : 'Uploaded Notes (RAG)'}</span>
                  </div>
                  <Badge variant="outline">{selectedDocIds.length}/8</Badge>
                </div>
                <ScrollArea className="h-56 pr-2">
                  {readyDocs.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                      {isBn
                        ? 'এখনো কোনো ডকুমেন্ট আপলোড করা হয়নি।'
                        : 'No uploaded study documents yet. Upload PDFs/notes in Documents to ground materials.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {readyDocs.map((doc) => {
                        const checked = selectedDocIds.includes(doc.id);
                        return (
                          <label
                            key={doc.id}
                            className={cn(
                              'flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors',
                              checked
                                ? 'border-[var(--primary)] bg-[var(--accent)]'
                                : 'border-transparent bg-[var(--card)] hover:bg-[var(--muted)]/50',
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() =>
                                toggleId(selectedDocIds, setSelectedDocIds, doc.id, 8)
                              }
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium">{doc.title}</div>
                              <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                                {doc.originalFilename}
                                {typeof doc.chunkCount === 'number'
                                  ? ` · ${doc.chunkCount} chunks`
                                  : ''}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </ScrollArea>
              </div>

              {/* Column C: Saved Materials for Synthesis */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <Layers className="size-4 text-[var(--primary)]" />
                    <span>{isBn ? 'সংরক্ষিত ম্যাটেরিয়াল' : 'Saved Library Notes'}</span>
                  </div>
                  <Badge variant="outline">{selectedSavedIds.length}/8</Badge>
                </div>
                <ScrollArea className="h-56 pr-2">
                  {savedMaterials.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                      {isBn
                        ? 'পূর্বের কোনো সংরক্ষিত নোট নেই।'
                        : 'No saved materials yet. Generated guides will appear here for future synthesis.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {savedMaterials.slice(0, 30).map((mat) => {
                        const checked = selectedSavedIds.includes(mat.id);
                        return (
                          <label
                            key={mat.id}
                            className={cn(
                              'flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors',
                              checked
                                ? 'border-[var(--primary)] bg-[var(--accent)]'
                                : 'border-transparent bg-[var(--card)] hover:bg-[var(--muted)]/50',
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() =>
                                toggleId(selectedSavedIds, setSelectedSavedIds, mat.id, 8)
                              }
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium">{mat.title}</div>
                              <div className="text-[11px] text-[var(--muted-foreground)]">
                                {mat.materialType.replace(/_/g, ' ')} · {mat.language.toUpperCase()}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </ScrollArea>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 px-3.5 py-2.5 text-xs">
              <span>
                {isBn
                  ? `মোট নির্বাচিত উৎস: ${totalSelectedSources}টি`
                  : `Selected sources: ${totalSelectedSources} (${selectedTopicIds.length} ${topicPlural.toLowerCase()}, ${selectedDocIds.length} docs, ${selectedSavedIds.length} notes)`}
              </span>
              {totalSelectedSources === 0 ? (
                <span className="text-amber-600 dark:text-amber-400">
                  {isBn
                    ? 'পরবর্তী ধাপে যেতে কমপক্ষে ১টি উৎস বা কাস্টম টপিক দিন।'
                    : 'Select at least 1 source or enter a custom title to proceed.'}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* STEP 2: Format & Curated Templates */}
        {step === 2 ? (
          <div className="space-y-6">
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  {isBn ? 'কিউরেটেড স্টাডি টেমপ্লেট (ঐচ্ছিক)' : 'Curated Study Templates (Optional)'}
                </h3>
                {selectedTemplateId ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedTemplateId('')}
                    className="h-7 text-xs"
                  >
                    {isBn ? 'টেমপ্লেট সরান' : 'Clear template'}
                  </Button>
                ) : null}
              </div>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {templates.map((tpl) => {
                  const selected = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplatePreset(tpl)}
                      className={cn(
                        'flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all',
                        selected
                          ? 'border-[var(--primary)] bg-[var(--accent)] ring-1 ring-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]/40',
                      )}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold">
                            {isBn ? tpl.nameBn : tpl.nameEn}
                          </span>
                          {selected ? (
                            <Badge variant="default" className="shrink-0 text-[10px]">
                              {isBn ? 'নির্বাচিত' : 'Active'}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-1.5 text-xs text-[var(--muted-foreground)]">
                          {isBn ? tpl.descriptionBn : tpl.descriptionEn}
                        </p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1">
                        {tpl.recommendedFor.map((tag) => (
                          <Badge key={tag} variant="outline" className="text-[10px]">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="mb-2.5 text-sm font-semibold">
                {isBn ? 'ম্যাটেরিয়ালের ধরন (১২টি স্টাডি ফরম্যাট)' : 'Material Format Type (12 Study Formats)'}
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {LEARNING_MATERIAL_CATALOG.map((item) => {
                  const selected = materialType === item.type;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => setMaterialType(item.type)}
                      className={cn(
                        'rounded-lg border p-3 text-left transition-colors',
                        selected
                          ? 'border-[var(--primary)] bg-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]/40',
                      )}
                    >
                      <div className="text-sm font-medium">
                        {isBn ? item.labelBn : item.labelEn}
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        {isBn ? item.descriptionBn : item.descriptionEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {/* STEP 3: Customize Generation */}
        {step === 3 ? (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <Label>{isBn ? 'ভাষা' : 'Output Language'}</Label>
                <Select
                  value={language}
                  onValueChange={(v) => setLanguage(v as SupportedLanguage)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="bn">বাংলা (Bangla)</SelectItem>
                    <SelectItem value="mixed">Bilingual (EN + BN)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{isBn ? 'ব্যাখ্যার গভীরতা' : 'Explanation Depth'}</Label>
                <Select
                  value={depth}
                  onValueChange={(v) => setDepth(v as ExplanationDepth)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="beginner">Beginner (Intuitive)</SelectItem>
                    <SelectItem value="intermediate">Intermediate (Syllabus &amp; Exam)</SelectItem>
                    <SelectItem value="advanced">Advanced (Deep Mastery &amp; Derivations)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{isBn ? 'বিস্তারের মাত্রা' : 'Detail & Length'}</Label>
                <Select
                  value={`${detailLevel}:${length}`}
                  onValueChange={(val) => {
                    const [d, l] = val.split(':') as [MaterialDetailLevel, MaterialLength];
                    setDetailLevel(d);
                    setLength(l);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="concise:short">Concise · Quick Digest</SelectItem>
                    <SelectItem value="standard:medium">Standard · Balanced Guide</SelectItem>
                    <SelectItem value="comprehensive:long">Comprehensive · Full Reference</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{isBn ? 'বিন্যাসের ধরন' : 'Formatting Style'}</Label>
                <Select
                  value={formattingStyle}
                  onValueChange={(v) => setFormattingStyle(v as MaterialFormattingStyle)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="structured">Structured Textbook</SelectItem>
                    <SelectItem value="exam_focused">Exam Rubric & CQ Focus</SelectItem>
                    <SelectItem value="bullet_digest">Rapid Bullet Digest</SelectItem>
                    <SelectItem value="cornell_notes">Cornell Study Notes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                <Label htmlFor="opt-summary" className="text-xs font-medium">
                  {isBn ? 'সারাংশ যুক্ত করুন' : 'Include Summary'}
                </Label>
                <Switch
                  id="opt-summary"
                  checked={includeSummary}
                  onCheckedChange={setIncludeSummary}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                <Label htmlFor="opt-examples" className="text-xs font-medium">
                  {isBn ? 'উদাহরণসহ ব্যাখ্যা' : 'Worked Examples'}
                </Label>
                <Switch
                  id="opt-examples"
                  checked={includeExamples}
                  onCheckedChange={setIncludeExamples}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                <Label htmlFor="opt-practice" className="text-xs font-medium">
                  {isBn ? 'অনুশীলন প্রশ্ন' : 'Self-Check Prompts'}
                </Label>
                <Switch
                  id="opt-practice"
                  checked={includePracticeQuestions}
                  onCheckedChange={setIncludePracticeQuestions}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                <Label htmlFor="opt-save" className="text-xs font-medium">
                  {isBn ? 'লাইব্রেরিতে সংরক্ষণ' : 'Save to Library'}
                </Label>
                <Switch
                  id="opt-save"
                  checked={saveToLibrary}
                  onCheckedChange={setSaveToLibrary}
                />
              </div>
            </div>

            <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2">
                  <SlidersHorizontal className="size-3.5" />
                  <span>
                    {isBn
                      ? 'উন্নত নির্দেশনা ও মডেল অপশন'
                      : 'Advanced AI Instructions & Model Override'}
                  </span>
                  <ChevronDown
                    className={cn(
                      'size-3.5 transition-transform',
                      advancedOpen ? 'rotate-180' : '',
                    )}
                  />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-4 space-y-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="target-exam-focus">
                      {isBn ? 'টার্গেট পরীক্ষা (ঐচ্ছিক)' : 'Target Exam Focus (Optional)'}
                    </Label>
                    <Input
                      id="target-exam-focus"
                      value={targetExamFocus}
                      onChange={(e) => setTargetExamFocus(e.target.value)}
                      placeholder="e.g. HSC 2027 CQ, BUET Admission, Midterm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="override-model-id">
                      {isBn ? 'মডেল ওভাররাইড (ঐচ্ছিক)' : 'OpenRouter Model Override (Optional)'}
                    </Label>
                    <Input
                      id="override-model-id"
                      value={overrideModelId}
                      onChange={(e) => setOverrideModelId(e.target.value)}
                      placeholder="Leave empty to use shared AI Harness routing"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="custom-instructions">
                    {isBn ? 'অতিরিক্ত নির্দেশনা' : 'Custom Pedagogical Instructions'}
                  </Label>
                  <Textarea
                    id="custom-instructions"
                    rows={3}
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    placeholder={
                      isBn
                        ? 'যেমন: প্রতিটি সূত্রের পর ১টি গাণিতিক উদাহরণ এবং সাধারণ ভুলগুলো আলাদা করে দেখান।'
                        : 'e.g. Highlight SI unit conversions, compare formulas side-by-side, and keep examples exam-level.'
                    }
                  />
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
        ) : null}

        {/* STEP 4: Review Summary & Harness Execution Status */}
        {step === 4 ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-4">
              <h3 className="text-sm font-semibold">
                {isBn ? 'জেনারেশন সামারি' : 'Ready to Generate via Shared AI Harness'}
              </h3>
              <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <span className="text-[var(--muted-foreground)]">Sources: </span>
                  <span className="font-medium">
                    {totalSelectedSources} selected ({selectedTopicIds.length} topics,{' '}
                    {selectedDocIds.length} docs, {selectedSavedIds.length} notes)
                  </span>
                </div>
                <div>
                  <span className="text-[var(--muted-foreground)]">Format: </span>
                  <span className="font-medium">
                    {isBn ? activeTypeMeta?.labelBn : activeTypeMeta?.labelEn}
                    {activeTemplate ? ` (${isBn ? activeTemplate.nameBn : activeTemplate.nameEn})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--muted-foreground)]">Config: </span>
                  <span className="font-medium">
                    {language.toUpperCase()} · {depth} · {detailLevel}/{length}
                  </span>
                </div>
              </div>
            </div>

            {generating || generationPhase > 0 ? (
              <div className="space-y-3 rounded-xl border border-[var(--primary)]/30 bg-[var(--accent)]/40 p-4">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="flex items-center gap-2">
                    <Loader2 className={cn('size-4', generating ? 'animate-spin' : '')} />
                    {generationPhase === 1
                      ? 'Preparing curriculum context, RAG excerpts & templates...'
                      : generationPhase === 2
                        ? 'Generating Zod-validated structured study sections via AI Harness...'
                        : 'Completed and stored in your library.'}
                  </span>
                  <span>{progressPercent}%</span>
                </div>
                <Progress value={progressPercent} />
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
        <div className="flex items-center gap-2">
          {step > 1 ? (
            <Button
              variant="outline"
              size="sm"
              disabled={generating}
              onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : 1))}
            >
              <ArrowLeft className="size-4" />
              <span>{isBn ? 'পূর্ববর্তী' : 'Previous'}</span>
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {step < 4 ? (
            <Button
              size="sm"
              disabled={step === 1 && totalSelectedSources === 0}
              onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : 4))}
            >
              <span>{isBn ? 'পরবর্তী ধাপ' : 'Next Step'}</span>
              <ArrowRight className="size-4" />
            </Button>
          ) : null}

          {step === 3 || step === 4 ? (
            <Button
              size="sm"
              disabled={generating || totalSelectedSources === 0}
              onClick={() => void handleSubmitGenerate(false)}
            >
              {generating ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              <span>
                {generating
                  ? isBn
                    ? 'তৈরি হচ্ছে...'
                    : 'Generating Material...'
                  : isBn
                    ? 'ম্যাটেরিয়াল তৈরি করুন'
                    : 'Generate Study Material'}
              </span>
            </Button>
          ) : null}
        </div>
      </CardFooter>
    </Card>
  );
}
