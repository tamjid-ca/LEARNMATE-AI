'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  BookMarked,
  Bookmark,
  Clock,
  Layers,
  LayoutTemplate,
  Plus,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';
import { useUIPreferences } from '@/components/providers/app-providers';
import {
  InlineAlert,
  PageEmptyState,
  PageErrorState,
  PageLoadingState,
} from '@/components/shared/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useEducationLabels } from '@/hooks/use-education-labels';
import {
  LEARNING_MATERIAL_CATALOG,
  MATERIAL_TEMPLATES_CATALOG,
  type MaterialSectionKey,
  type MaterialTemplateMetadata,
} from '@/config/learning-materials-catalog';
import { notify } from '@/lib/ui/toast';
import { cn } from '@/lib/utils';
import { MaterialReader } from './material-reader';
import { MaterialWizard } from './material-wizard';
import {
  parseApiErrorResponse,
  type ApiBannerError,
  type GeneratedMaterialItem,
  type GenerateMaterialRequestPayload,
  type SubjectOption,
  type TopicOption,
  type UploadedDocOption,
} from './types';

type WorkspaceTab = 'all' | 'create' | 'saved' | 'recent' | 'favorites' | 'templates';
type SortOption = 'newest' | 'updated' | 'oldest' | 'title';

export function MaterialsWorkspace() {
  const { language: uiLanguage } = useUIPreferences();
  const isBn = uiLanguage === 'bn';
  const searchParams = useSearchParams();
  const { getLabel, reloadLabels } = useEducationLabels();

  const subjectLabel = getLabel('subject', 'singular', 'Subject');

  const urlTopicId = searchParams.get('topicId') ?? undefined;
  const urlSubjectId = searchParams.get('subjectId') ?? undefined;
  const urlMode = searchParams.get('mode') ?? undefined;

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() =>
    urlMode === 'create' || urlTopicId ? 'create' : 'all',
  );
  const [selectedTemplateForWizard, setSelectedTemplateForWizard] =
    useState<MaterialTemplateMetadata | null>(null);

  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [uploadedDocs, setUploadedDocs] = useState<UploadedDocOption[]>([]);
  const [materials, setMaterials] = useState<GeneratedMaterialItem[]>([]);
  const [templates, setTemplates] = useState<readonly MaterialTemplateMetadata[]>(
    MATERIAL_TEMPLATES_CATALOG,
  );
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Operational state
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<ApiBannerError | null>(null);
  const [generating, setGenerating] = useState<boolean>(false);
  const [generationPhase, setGenerationPhase] = useState<number>(0);
  const [wizardError, setWizardError] = useState<ApiBannerError | null>(null);
  const [regeneratingWhole, setRegeneratingWhole] = useState<boolean>(false);
  const [regeneratingSectionKey, setRegeneratingSectionKey] =
    useState<MaterialSectionKey | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [currRes, matRes, docRes, tplRes] = await Promise.all([
        fetch('/api/v1/curriculum?limit=120', { credentials: 'include' }),
        fetch('/api/v1/materials?limit=80', { credentials: 'include' }),
        fetch('/api/v1/documents', { credentials: 'include' }),
        fetch('/api/v1/materials/templates', { credentials: 'include' }),
      ]);

      if (!matRes.ok && matRes.status === 401) {
        setLoadError(await parseApiErrorResponse(matRes, 'Please sign in to access Study Materials.'));
        setLoading(false);
        return;
      }

      if (currRes.ok) {
        const currJson = await currRes.json();
        if (currJson.success) {
          setSubjects(currJson.data.subjects ?? []);
          setTopics(currJson.data.topics ?? []);
        }
      }

      if (matRes.ok) {
        const matJson = await matRes.json();
        if (matJson.success) {
          const loaded: GeneratedMaterialItem[] = matJson.data.materials ?? [];
          setMaterials(loaded);
          if (loaded[0]) {
            setActiveMaterialId((prev) =>
              prev && loaded.some((m) => m.id === prev) ? prev : loaded[0]!.id,
            );
          } else if (!urlMode) {
            setActiveTab('create');
          }
        }
      } else {
        setLoadError(await parseApiErrorResponse(matRes, 'Failed to load study materials library.'));
      }

      if (docRes.ok) {
        const docJson = await docRes.json();
        if (docJson.success) {
          setUploadedDocs(docJson.data.documents ?? []);
        }
      }

      if (tplRes.ok) {
        const tplJson = await tplRes.json();
        if (tplJson.success && Array.isArray(tplJson.data?.templates)) {
          setTemplates(tplJson.data.templates);
        }
      }
    } catch {
      setLoadError({
        status: 503,
        message: 'Network error while loading Study Materials workspace. Please retry.',
      });
    } finally {
      setLoading(false);
    }
  }, [urlMode]);

  useEffect(() => {
    void loadWorkspace();
    void reloadLabels();
  }, [loadWorkspace, reloadLabels]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let items = [...materials];

    if (activeTab === 'saved') {
      items = items.filter((m) => m.isSavedToLibrary);
    } else if (activeTab === 'favorites') {
      items = items.filter((m) => Boolean(m.isFavorite));
    } else if (activeTab === 'recent') {
      items = items.slice(0, 12);
    }

    if (subjectFilter !== 'all') {
      items = items.filter((m) => m.subjectId === subjectFilter);
    }
    if (typeFilter !== 'all') {
      items = items.filter((m) => m.materialType === typeFilter);
    }
    if (q) {
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.contentMarkdown.toLowerCase().includes(q) ||
          Boolean(m.customTopicTitle?.toLowerCase().includes(q)),
      );
    }

    items.sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === 'updated') {
        return (
          new Date(b.updatedAt ?? b.createdAt).getTime() -
          new Date(a.updatedAt ?? a.createdAt).getTime()
        );
      }
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return items;
  }, [materials, activeTab, subjectFilter, typeFilter, searchQuery, sortBy]);

  const activeMaterial = useMemo(
    () =>
      filteredMaterials.find((m) => m.id === activeMaterialId) ??
      materials.find((m) => m.id === activeMaterialId) ??
      filteredMaterials[0] ??
      null,
    [filteredMaterials, materials, activeMaterialId],
  );

  const stats = useMemo(() => {
    const total = materials.length;
    const saved = materials.filter((m) => m.isSavedToLibrary).length;
    const favorites = materials.filter((m) => Boolean(m.isFavorite)).length;
    return { total, saved, favorites, templates: templates.length };
  }, [materials, templates]);

  async function handleGenerateMaterial(payload: GenerateMaterialRequestPayload) {
    setGenerating(true);
    setGenerationPhase(1);
    setWizardError(null);
    const phaseTimer = setTimeout(() => setGenerationPhase(2), 650);
    try {
      const res = await fetch('/api/v1/materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      clearTimeout(phaseTimer);

      if (!res.ok) {
        const err = await parseApiErrorResponse(
          res,
          'Could not generate this study material. Please verify inputs and retry.',
        );
        setWizardError(err);
        notify.error(err.message);
        setGenerationPhase(0);
        return;
      }

      const json = (await res.json()) as {
        success: boolean;
        data: { material: GeneratedMaterialItem; reusedCache?: boolean };
      };
      const created = json.data.material;
      setGenerationPhase(3);
      setMaterials((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
      setActiveMaterialId(created.id);
      setActiveTab('all');
      notify.success(
        json.data.reusedCache
          ? isBn
            ? 'ক্যাশে সংরক্ষিত ম্যাটেরিয়াল লোড হয়েছে'
            : 'Loaded cached study material.'
          : isBn
            ? 'নতুন স্টাডি ম্যাটেরিয়াল তৈরি হয়েছে'
            : 'Generated new study material!',
      );
    } catch {
      clearTimeout(phaseTimer);
      setGenerationPhase(0);
      setWizardError({
        status: 503,
        message: 'Network timeout while generating study material. Please retry.',
      });
      notify.error('Network timeout while generating study material.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleUpdateMaterial(
    materialId: string,
    patch: Partial<
      Pick<
        GeneratedMaterialItem,
        'title' | 'contentMarkdown' | 'isSavedToLibrary' | 'isFavorite' | 'isFlagged'
      >
    >,
  ) {
    try {
      const res = await fetch(`/api/v1/materials/${materialId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const err = await parseApiErrorResponse(res, 'Unable to update study material.');
        notify.error(err.message);
        return;
      }
      const json = (await res.json()) as { data: { material: GeneratedMaterialItem } };
      const updated = json.data.material;
      setMaterials((prev) => prev.map((m) => (m.id === materialId ? updated : m)));
      notify.success(
        patch.isFavorite !== undefined
          ? updated.isFavorite
            ? 'Added to Favorites'
            : 'Removed from Favorites'
          : 'Study material updated.',
      );
    } catch {
      notify.error('Network error while updating study material.');
    }
  }

  async function handleDuplicateMaterial(materialId: string) {
    try {
      const res = await fetch(`/api/v1/materials/${materialId}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ saveToLibrary: true }),
      });
      if (!res.ok) {
        const err = await parseApiErrorResponse(res, 'Could not duplicate study material.');
        notify.error(err.message);
        return;
      }
      const json = (await res.json()) as { data: { material: GeneratedMaterialItem } };
      const copy = json.data.material;
      setMaterials((prev) => [copy, ...prev]);
      setActiveMaterialId(copy.id);
      notify.success('Duplicated study material into your library.');
    } catch {
      notify.error('Network error while duplicating study material.');
    }
  }

  async function handleDeleteMaterial(materialId: string) {
    try {
      const res = await fetch(`/api/v1/materials/${materialId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await parseApiErrorResponse(res, 'Could not delete study material.');
        notify.error(err.message);
        return;
      }
      setMaterials((prev) => prev.filter((m) => m.id !== materialId));
      if (activeMaterialId === materialId) {
        setActiveMaterialId(null);
      }
      notify.success('Study material deleted from your library.');
    } catch {
      notify.error('Network error while deleting study material.');
    }
  }

  async function handleRegenerateWhole(material: GeneratedMaterialItem) {
    setRegeneratingWhole(true);
    try {
      await handleGenerateMaterial({
        subjectId: material.subjectId,
        chapterId: material.chapterId,
        topicId: material.topicId,
        topicIds: material.sourceRefs?.topicIds,
        customTopicTitle:
          material.customTopicTitle ||
          material.sourceRefs?.customTopicTitle ||
          (!material.topicId ? material.title : undefined),
        uploadedMaterialId: material.uploadedMaterialId,
        uploadedMaterialIds: material.sourceRefs?.uploadedMaterialIds,
        savedMaterialIds: material.sourceRefs?.savedMaterialIds,
        materialType: material.materialType,
        templateId: material.templateId,
        language: material.language,
        explanationDepth: material.explanationDepth,
        generationOptions: material.generationOptions,
        saveToLibrary: material.isSavedToLibrary,
        regenerate: true,
      });
    } finally {
      setRegeneratingWhole(false);
    }
  }

  async function handleRegenerateSection(
    materialId: string,
    sectionKey: MaterialSectionKey,
    customInstructions?: string,
  ) {
    setRegeneratingSectionKey(sectionKey);
    try {
      const res = await fetch(`/api/v1/materials/${materialId}/regenerate-section`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ sectionKey, customInstructions }),
      });
      if (!res.ok) {
        const err = await parseApiErrorResponse(res, 'Could not regenerate this section.');
        notify.error(err.message);
        return;
      }
      const json = (await res.json()) as { data: { material: GeneratedMaterialItem } };
      const updated = json.data.material;
      setMaterials((prev) => prev.map((m) => (m.id === materialId ? updated : m)));
      notify.success(`Refreshed "${sectionKey}" section with AI!`);
    } catch {
      notify.error('Network error while regenerating section.');
    } finally {
      setRegeneratingSectionKey(null);
    }
  }

  if (loading) {
    return (
      <PageLoadingState
        title={isBn ? 'স্টাডি ম্যাটেরিয়ালস লোড হচ্ছে...' : 'Loading Study Materials Studio...'}
      />
    );
  }

  if (loadError && materials.length === 0 && subjects.length === 0) {
    return (
      <PageErrorState
        title={isBn ? 'স্টুডিও লোড করা যায়নি' : 'Unable to load Study Materials'}
        message={loadError.message}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  const isLibraryTab =
    activeTab === 'all' ||
    activeTab === 'saved' ||
    activeTab === 'recent' ||
    activeTab === 'favorites';

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
            <BookMarked className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">
                {isBn ? 'স্টাডি ম্যাটেরিয়ালস স্টুডিও' : 'Study Materials Studio'}
              </h1>
              <Badge variant="accent">AI Harness</Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              {isBn
                ? 'বহু-উৎস থেকে কাস্টমাইজড নোট, সূত্র শীট ও পরীক্ষা প্রস্তুতি গাইড তৈরি এবং সংরক্ষণ করুন।'
                : `Generate, customize, and organize structured study guides grounded in ${subjectLabel.toLowerCase()}s and notes.`}
            </p>
          </div>
        </div>

        <Button
          onClick={() => {
            setWizardError(null);
            setActiveTab('create');
          }}
        >
          <Plus className="size-4" />
          <span>{isBn ? 'নতুন ম্যাটেরিয়াল তৈরি করুন' : 'Create Study Material'}</span>
        </Button>
      </div>

      {loadError ? (
        <InlineAlert
          variant="warning"
          title="Partial Workspace Load"
          description={loadError.message}
          action={
            <Button variant="outline" size="sm" onClick={() => void loadWorkspace()}>
              Retry Load
            </Button>
          }
        />
      ) : null}

      {/* Metric Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs uppercase tracking-wide">
              <span>{isBn ? 'মোট ম্যাটেরিয়াল' : 'Total Materials'}</span>
              <Layers className="size-4 text-[var(--muted-foreground)]" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs uppercase tracking-wide">
              <span>{isBn ? 'লাইব্রেরিতে সংরক্ষিত' : 'Saved Library'}</span>
              <Bookmark className="size-4 text-[var(--muted-foreground)]" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.saved}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs uppercase tracking-wide">
              <span>{isBn ? 'পছন্দের তালিকা' : 'Favorites'}</span>
              <Star className="size-4 text-[var(--muted-foreground)]" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.favorites}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs uppercase tracking-wide">
              <span>{isBn ? 'স্টাডি টেমপ্লেট' : 'Curated Templates'}</span>
              <LayoutTemplate className="size-4 text-[var(--muted-foreground)]" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.templates}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Main Workspace Navigation Tabs */}
      <Tabs
        defaultValue="all"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as WorkspaceTab)}
      >
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="all">
            <Layers className="mr-1.5 size-3.5" />
            {isBn ? 'সকল ম্যাটেরিয়াল' : `All (${stats.total})`}
          </TabsTrigger>
          <TabsTrigger value="create">
            <Sparkles className="mr-1.5 size-3.5" />
            {isBn ? 'নতুন তৈরি' : 'Create Wizard'}
          </TabsTrigger>
          <TabsTrigger value="saved">
            <Bookmark className="mr-1.5 size-3.5" />
            {isBn ? 'সংরক্ষিত' : `Saved (${stats.saved})`}
          </TabsTrigger>
          <TabsTrigger value="recent">
            <Clock className="mr-1.5 size-3.5" />
            {isBn ? 'সাম্প্রতিক' : 'Recent'}
          </TabsTrigger>
          <TabsTrigger value="favorites">
            <Star className="mr-1.5 size-3.5" />
            {isBn ? 'প্রিয়' : `Favorites (${stats.favorites})`}
          </TabsTrigger>
          <TabsTrigger value="templates">
            <LayoutTemplate className="mr-1.5 size-3.5" />
            {isBn ? 'টেমপ্লেট গ্যালারি' : 'Templates'}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="create" className="mt-4">
          <MaterialWizard
            key={selectedTemplateForWizard?.id ?? 'default-wizard'}
            isBn={isBn}
            getLabel={getLabel}
            subjects={subjects}
            topics={topics}
            uploadedDocs={uploadedDocs}
            savedMaterials={materials}
            templates={templates}
            initialTopicId={urlTopicId}
            initialSubjectId={urlSubjectId}
            initialTemplate={selectedTemplateForWizard}
            generating={generating}
            generationPhase={generationPhase}
            apiError={wizardError}
            onDismissError={() => setWizardError(null)}
            onGenerate={handleGenerateMaterial}
            onCancel={materials.length > 0 ? () => setActiveTab('all') : undefined}
          />
        </TabsContent>

        <TabsContent value="templates" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {templates.map((tpl) => (
              <Card key={tpl.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">
                      {isBn ? tpl.nameBn : tpl.nameEn}
                    </CardTitle>
                    <Badge variant="outline">{tpl.defaultDepth}</Badge>
                  </div>
                  <CardDescription>
                    {isBn ? tpl.descriptionBn : tpl.descriptionEn}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.recommendedFor.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-[11px]">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      setSelectedTemplateForWizard(tpl);
                      setWizardError(null);
                      setActiveTab('create');
                    }}
                  >
                    <Sparkles className="size-3.5" />
                    <span>{isBn ? 'এই টেমপ্লেট ব্যবহার করুন' : 'Use This Template'}</span>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {isLibraryTab ? (
          <div className="mt-4 space-y-4">
            {/* Search, Filter & Sort Controls */}
            <Card>
              <CardContent className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-[var(--muted-foreground)]" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isBn ? 'শিরোনাম বা বিষয়বস্তু খুঁজুন...' : 'Search titles & notes...'
                    }
                    className="pl-9"
                  />
                </div>

                <Select value={subjectFilter} onValueChange={setSubjectFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder={`All ${subjectLabel}s`} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All {subjectLabel}s</SelectItem>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {isBn && s.nameBn ? s.nameBn : s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Material Formats" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Formats (12)</SelectItem>
                    {LEARNING_MATERIAL_CATALOG.map((item) => (
                      <SelectItem key={item.type} value={item.type}>
                        {isBn ? item.labelBn : item.labelEn}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Sort: Newest First</SelectItem>
                    <SelectItem value="updated">Sort: Recently Updated</SelectItem>
                    <SelectItem value="oldest">Sort: Oldest First</SelectItem>
                    <SelectItem value="title">Sort: Title (A–Z)</SelectItem>
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>

            {filteredMaterials.length === 0 ? (
              <PageEmptyState
                title={
                  activeTab === 'favorites'
                    ? isBn
                      ? 'কোনো পছন্দের ম্যাটেরিয়াল নেই'
                      : 'No favorite materials yet'
                    : isBn
                      ? 'কোনো স্টাডি ম্যাটেরিয়াল পাওয়া যায়নি'
                      : 'No study materials match these filters'
                }
                description={
                  materials.length === 0
                    ? isBn
                      ? 'প্রথম স্ট্রাকচার্ড নোট তৈরি করতে গাইডেড উইজার্ড শুরু করুন।'
                      : 'Use the 4-step Material Wizard to synthesize curriculum topics, notes, and PDFs.'
                    : isBn
                      ? 'অনুসন্ধান বা ফিল্টার পরিবর্তন করে দেখুন।'
                      : 'Try clearing your search filter or generate a new study guide.'
                }
                actionLabel={isBn ? 'নতুন ম্যাটেরিয়াল তৈরি করুন' : 'Open Material Wizard'}
                onAction={() => setActiveTab('create')}
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-12">
                {/* Master List Sidebar */}
                <Card className="lg:col-span-4">
                  <CardHeader className="border-b border-[var(--border)] py-3">
                    <CardTitle className="text-sm font-semibold">
                      {isBn
                        ? `ম্যাটেরিয়াল তালিকা (${filteredMaterials.length})`
                        : `Study Library (${filteredMaterials.length})`}
                    </CardTitle>
                  </CardHeader>
                  <ScrollArea className="h-[620px]">
                    <div className="divide-y divide-[var(--border)]">
                      {filteredMaterials.map((item) => {
                        const selected = activeMaterial?.id === item.id;
                        const cat = LEARNING_MATERIAL_CATALOG.find(
                          (c) => c.type === item.materialType,
                        );
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveMaterialId(item.id)}
                            className={cn(
                              'flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors',
                              selected
                                ? 'border-l-2 border-l-[var(--primary)] bg-[var(--accent)]/60'
                                : 'hover:bg-[var(--muted)]/40',
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="line-clamp-2 text-sm font-medium leading-snug">
                                {item.title}
                              </span>
                              {item.isFavorite ? (
                                <Star className="mt-0.5 size-3.5 shrink-0 fill-amber-500 text-amber-500" />
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                              <Badge variant="outline" className="text-[10px]">
                                {isBn ? cat?.labelBn : cat?.labelEn ?? item.materialType}
                              </Badge>
                              <span>{item.language.toUpperCase()}</span>
                              <span>·</span>
                              <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </ScrollArea>
                </Card>

                {/* Active Material Detail Reader */}
                <div className="lg:col-span-8">
                  {activeMaterial ? (
                    <MaterialReader
                      key={activeMaterial.id}
                      material={activeMaterial}
                      isBn={isBn}
                      onUpdate={handleUpdateMaterial}
                      onDuplicate={handleDuplicateMaterial}
                      onDelete={handleDeleteMaterial}
                      onRegenerateWhole={handleRegenerateWhole}
                      onRegenerateSection={handleRegenerateSection}
                      regeneratingWhole={regeneratingWhole}
                      regeneratingSectionKey={regeneratingSectionKey}
                    />
                  ) : null}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Tabs>
    </div>
  );
}
