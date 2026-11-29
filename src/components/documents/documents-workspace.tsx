'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { upload as uploadToVercelBlob } from '@vercel/blob/client';
import {
  CheckCircle2,
  Database,
  FileText,
  FolderUp,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useAuthSession, useUIPreferences } from '@/components/providers/app-providers';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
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
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import { useEducationLabels } from '@/hooks/use-education-labels';
import { notify } from '@/lib/ui/toast';
import { cn } from '@/lib/utils';
import type {
  DocumentFormat,
  DocumentProcessingStatus,
  SupportedLanguage,
} from '@/types/domain';

interface SubjectOption {
  id: string;
  code: string;
  name: string;
  nameBn?: string;
}

interface TopicOption {
  id: string;
  subjectId: string;
  code: string;
  title: string;
  titleBn?: string;
}

interface UploadedDocItem {
  id: string;
  title: string;
  originalFilename: string;
  format: DocumentFormat;
  mimeType: string;
  byteSize: number;
  storageProvider: 'vercel_blob' | 'local_disk';
  processingStatus: DocumentProcessingStatus;
  pageCount?: number;
  chunkCount: number;
  retryCount: number;
  errorMessage?: string;
  contentSha256?: string;
  createdAt: string;
}

interface ChunkCitationItem {
  chunkId: string;
  chunkIndex: number;
  pageNumber: number;
  sectionHeading?: string;
  score: number;
  excerpt: string;
}

export function DocumentsWorkspace() {
  const { language: uiLanguage } = useUIPreferences();
  const isBn = uiLanguage === 'bn';
  const { user } = useAuthSession();
  const { getLabel, reloadLabels } = useEducationLabels();

  const subjectLabel = getLabel('subject', 'singular', 'Subject');
  const topicLabel = getLabel('topic', 'singular', 'Topic');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [documents, setDocuments] = useState<UploadedDocItem[]>([]);
  const [retrievalMode, setRetrievalMode] = useState<'keyword' | 'vector_hybrid'>('keyword');
  const [blobUploadEnabled, setBlobUploadEnabled] = useState(false);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [pastedNotes, setPastedNotes] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('none');
  const [selectedTopicId, setSelectedTopicId] = useState('none');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);

  // Multi-doc RAG Q&A & derivative state
  const [selectedQaDocIds, setSelectedQaDocIds] = useState<string[]>([]);
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaLanguage, setQaLanguage] = useState<SupportedLanguage>(isBn ? 'bn' : 'en');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaAnswer, setQaAnswer] = useState<string | null>(null);
  const [citations, setCitations] = useState<ChunkCitationItem[]>([]);
  const [derivativeText, setDerivativeText] = useState<string | null>(null);
  const [generatingDerivative, setGeneratingDerivative] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [docRes, currRes] = await Promise.all([
        fetch('/api/v1/documents', { credentials: 'include' }),
        fetch('/api/v1/curriculum?limit=120', { credentials: 'include' }),
      ]);

      if (docRes.status === 401) {
        setLoadError('Please sign in to upload study files and ask grounded RAG questions.');
        setLoading(false);
        return;
      }

      if (docRes.ok) {
        const dJson = await docRes.json();
        if (dJson.success) {
          const list: UploadedDocItem[] = dJson.data.documents ?? [];
          setDocuments(list);
          setRetrievalMode(dJson.data.retrievalMode ?? 'keyword');
          setBlobUploadEnabled(Boolean(dJson.data.blobUploadEnabled));
          setSelectedQaDocIds((prev) => {
            const validPrev = prev.filter((id) => list.some((d) => d.id === id));
            if (validPrev.length > 0) return validPrev;
            const firstReady = list.find((d) => d.processingStatus === 'ready');
            return firstReady ? [firstReady.id] : [];
          });
        }
      } else {
        setLoadError('Unable to load your uploaded study documents.');
      }

      if (currRes.ok) {
        const cJson = await currRes.json();
        if (cJson.success) {
          setSubjects(cJson.data.subjects ?? []);
          setTopics(cJson.data.topics ?? []);
        }
      }
    } catch {
      setLoadError('Network error while loading Documents & RAG Studio.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
    void reloadLabels();
  }, [loadWorkspace, reloadLabels]);

  const filteredTopics = useMemo(
    () =>
      selectedSubjectId === 'none'
        ? topics
        : topics.filter((t) => t.subjectId === selectedSubjectId),
    [topics, selectedSubjectId],
  );

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setUploadError(null);
    setDuplicateNotice(null);
    if (file && !docTitle.trim()) {
      setDocTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile && !pastedNotes.trim()) {
      setUploadError('Select a PDF, DOCX, or TXT file—or paste text notes below.');
      return;
    }

    setUploading(true);
    setUploadProgress(20);
    setUploadError(null);
    setDuplicateNotice(null);

    try {
      let res: Response;

      if (selectedFile) {
        const lower = selectedFile.name.toLowerCase();
        const inferredMime =
          selectedFile.type ||
          (lower.endsWith('.pdf')
            ? 'application/pdf'
            : lower.endsWith('.docx')
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'text/plain');
        const effectiveTitle =
          docTitle.trim() || selectedFile.name.replace(/\.[^.]+$/, '') || selectedFile.name;

        if (blobUploadEnabled && user?.id) {
          const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const pathname = `users/${user.id}/docs/${Date.now()}-${safeName}`;
          setUploadProgress(40);
          const blob = await uploadToVercelBlob(pathname, selectedFile, {
            access: 'public',
            handleUploadUrl: '/api/v1/documents/upload-token',
            multipart: selectedFile.size > 4 * 1024 * 1024,
          });
          setUploadProgress(75);
          res = await fetch('/api/v1/documents', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              mode: 'blob_complete',
              title: effectiveTitle,
              originalFilename: selectedFile.name,
              mimeType: inferredMime,
              byteSize: selectedFile.size,
              storageKey: blob.pathname,
              blobUrl: blob.url,
              ...(selectedSubjectId !== 'none' ? { subjectId: selectedSubjectId } : {}),
              ...(selectedTopicId !== 'none' ? { topicId: selectedTopicId } : {}),
            }),
          });
        } else {
          setUploadProgress(45);
          const formData = new FormData();
          formData.append('file', selectedFile);
          formData.append('title', effectiveTitle);
          formData.append('mimeType', inferredMime);
          if (selectedSubjectId !== 'none') formData.append('subjectId', selectedSubjectId);
          if (selectedTopicId !== 'none') formData.append('topicId', selectedTopicId);

          res = await fetch('/api/v1/documents', {
            method: 'POST',
            credentials: 'include',
            body: formData,
          });
        }
      } else {
        setUploadProgress(50);
        const textTitle = docTitle.trim() || 'Pasted Study Notes';
        res = await fetch('/api/v1/documents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            title: textTitle,
            originalFilename: `${textTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notes'}.txt`,
            mimeType: 'text/plain',
            byteSize: new Blob([pastedNotes]).size,
            rawContent: pastedNotes,
            ...(selectedSubjectId !== 'none' ? { subjectId: selectedSubjectId } : {}),
            ...(selectedTopicId !== 'none' ? { topicId: selectedTopicId } : {}),
          }),
        });
      }

      setUploadProgress(95);
      const json = await res.json();
      if (!res.ok || !json.success) {
        const msg = json?.error?.message ?? 'Document upload and indexing failed.';
        setUploadError(msg);
        notify.error(msg);
        await loadWorkspace();
        return;
      }

      setUploadProgress(100);
      if (json.data?.isDuplicate) {
        setDuplicateNotice(
          'An identical file fingerprint (SHA-256) already exists in your library. Both remain searchable.',
        );
      }
      setSelectedFile(null);
      setDocTitle('');
      setPastedNotes('');
      notify.success(`Indexed "${json.data.document.title}" (${json.data.document.chunkCount} chunks).`);
      await loadWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error uploading document.';
      setUploadError(msg);
      notify.error(msg);
    } finally {
      setUploading(false);
    }
  }

  async function handleRetryDoc(docId: string) {
    try {
      const res = await fetch(`/api/v1/documents/${docId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'retry' }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        notify.error(json?.error?.message ?? 'Retry ingestion failed.');
        await loadWorkspace();
        return;
      }
      notify.success('Document re-indexed successfully!');
      await loadWorkspace();
    } catch {
      notify.error('Network error retrying ingestion.');
    }
  }

  async function handleDeleteDoc(docId: string) {
    const res = await fetch(`/api/v1/documents/${docId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      notify.error('Could not delete uploaded document.');
      return;
    }
    setSelectedQaDocIds((prev) => prev.filter((id) => id !== docId));
    notify.success('Deleted document, chunks, and stored file.');
    await loadWorkspace();
  }

  function toggleQaDoc(docId: string) {
    setSelectedQaDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId].slice(0, 8),
    );
  }

  async function handleAskQa(e: React.FormEvent) {
    e.preventDefault();
    const primaryId = selectedQaDocIds[0];
    if (!primaryId || qaQuestion.trim().length < 3) {
      notify.warning('Select at least 1 ready document and enter a question.');
      return;
    }

    setQaLoading(true);
    try {
      const res = await fetch(`/api/v1/documents/${primaryId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'qa',
          question: qaQuestion.trim(),
          documentIds: selectedQaDocIds,
          language: qaLanguage,
          topK: 5,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        notify.error(json?.error?.message ?? 'Grounded Q&A failed.');
        return;
      }
      setQaAnswer(json.data.answer);
      setCitations(json.data.citations ?? []);
      setRetrievalMode(json.data.retrievalMode ?? retrievalMode);
    } catch {
      notify.error('Network error while running document Q&A.');
    } finally {
      setQaLoading(false);
    }
  }

  async function handleGenerateDerivative(target: 'summary' | 'notes' | 'quiz' | 'flashcards') {
    const primaryId = selectedQaDocIds[0];
    if (!primaryId) {
      notify.warning('Select a ready document first.');
      return;
    }
    setGeneratingDerivative(true);
    try {
      const res = await fetch(`/api/v1/documents/${primaryId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'generate',
          target,
          language: qaLanguage,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        notify.error(json?.error?.message ?? `Could not generate ${target}.`);
        return;
      }
      if (json.data.material?.contentMarkdown) {
        setDerivativeText(json.data.material.contentMarkdown);
      } else if (json.data.quiz) {
        setDerivativeText(
          `Generated quiz "${json.data.quiz.title}" with ${json.data.questions?.length ?? 0} questions in Quiz Center.`,
        );
      } else if (json.data.deck) {
        setDerivativeText(
          `Generated flashcard deck "${json.data.deck.title}" with ${json.data.cards?.length ?? 0} cards in Flashcards.`,
        );
      }
      notify.success(`Generated ${target} from document via AI Harness!`);
    } finally {
      setGeneratingDerivative(false);
    }
  }

  if (loading) {
    return (
      <PageLoadingState
        title={isBn ? 'ডকুমেন্টস ও RAG স্টুডিও লোড হচ্ছে...' : 'Loading Documents & RAG Studio...'}
      />
    );
  }

  if (loadError && documents.length === 0) {
    return (
      <PageErrorState
        title="Unable to load Documents"
        message={loadError}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
            <FolderUp className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">
                {isBn ? 'ডকুমেন্টস ও সোর্স-ভিত্তিক RAG স্টুডিও' : 'My Documents & Grounded RAG'}
              </h1>
              <Badge variant={retrievalMode === 'vector_hybrid' ? 'default' : 'accent'}>
                <Database className="mr-1 size-3" />
                {retrievalMode === 'vector_hybrid'
                  ? 'Semantic Vector Search Active'
                  : 'Keyword Retrieval Mode'}
              </Badge>
              <Badge variant="outline">
                {blobUploadEnabled ? 'Vercel Blob Storage' : 'Binary Multipart Storage'}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              Upload binary PDF, DOCX, or TXT files directly without truncation, track durable indexing, and run multi-document cited Q&amp;A.
            </p>
          </div>
        </div>
      </div>

      {duplicateNotice ? (
        <InlineAlert
          variant="info"
          title="Duplicate File Fingerprint Detected"
          description={duplicateNotice}
        />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Upload + Library */}
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UploadCloud className="size-4 text-[var(--primary)]" />
                <span>Upload &amp; Index Study Document</span>
              </CardTitle>
              <CardDescription>
                Supports binary PDF (searchable text), DOCX, and UTF-8 TXT up to 15 MB.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleUpload(e)} className="space-y-4">
                {uploadError ? (
                  <InlineAlert
                    variant="destructive"
                    title="Upload / Extraction Error"
                    description={uploadError}
                  />
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="doc-binary-input">Choose PDF / DOCX / TXT File</Label>
                  <Input
                    id="doc-binary-input"
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleFileSelected}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="doc-title-input">Document Title</Label>
                  <Input
                    id="doc-title-input"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="e.g. Organic Chemistry Lecture 4 Notes"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>{subjectLabel} (Optional)</Label>
                    <Select value={selectedSubjectId} onValueChange={setSelectedSubjectId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Any {subjectLabel}</SelectItem>
                        {subjects.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {isBn && s.nameBn ? s.nameBn : s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>{topicLabel} (Optional)</Label>
                    <Select value={selectedTopicId} onValueChange={setSelectedTopicId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Any {topicLabel}</SelectItem>
                        {filteredTopics.slice(0, 60).map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {isBn && t.titleBn ? t.titleBn : t.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {!selectedFile ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="doc-paste-notes">Or Paste Plain-Text Notes</Label>
                    <Textarea
                      id="doc-paste-notes"
                      rows={3}
                      value={pastedNotes}
                      onChange={(e) => setPastedNotes(e.target.value)}
                      placeholder="Paste raw lecture excerpts if not uploading a binary file..."
                    />
                  </div>
                ) : null}

                {uploading ? (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-[var(--muted-foreground)]">
                      <span>Extracting &amp; indexing chunks...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <Progress value={uploadProgress} />
                  </div>
                ) : null}

                <Button type="submit" className="w-full" disabled={uploading}>
                  {uploading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <UploadCloud className="size-4" />
                  )}
                  <span>{uploading ? 'Indexing Document...' : 'Upload & Index'}</span>
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Uploaded Documents Library */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Indexed Library ({documents.length})
              </CardTitle>
              <CardDescription>
                Check one or more ready documents below to query across them simultaneously.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {documents.length === 0 ? (
                <PageEmptyState
                  title="No documents uploaded yet"
                  description="Upload a PDF, DOCX, or TXT study file above to unlock source-cited Q&A."
                />
              ) : (
                <ScrollArea className="h-[340px] pr-2">
                  <div className="space-y-2.5">
                    {documents.map((doc) => {
                      const isReady = doc.processingStatus === 'ready';
                      const isFailed = doc.processingStatus === 'failed';
                      const checked = selectedQaDocIds.includes(doc.id);
                      return (
                        <div
                          key={doc.id}
                          className={cn(
                            'rounded-xl border p-3 text-xs transition-colors',
                            checked
                              ? 'border-[var(--primary)] bg-[var(--accent)]/40'
                              : 'border-[var(--border)] bg-[var(--card)]',
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                              <Checkbox
                                checked={checked}
                                disabled={!isReady}
                                onCheckedChange={() => toggleQaDoc(doc.id)}
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="truncate text-sm font-semibold">{doc.title}</div>
                                <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                                  {doc.originalFilename} · {doc.format.toUpperCase()} ·{' '}
                                  {doc.chunkCount} chunks
                                  {doc.pageCount ? ` · ${doc.pageCount} pages` : ''}
                                </div>
                              </div>
                            </label>

                            <Badge
                              variant={
                                isReady ? 'secondary' : isFailed ? 'destructive' : 'outline'
                              }
                              className="shrink-0 capitalize"
                            >
                              {isReady ? <CheckCircle2 className="mr-1 size-3" /> : null}
                              {doc.processingStatus}
                            </Badge>
                          </div>

                          {isFailed && doc.errorMessage ? (
                            <p className="mt-2 rounded bg-destructive/10 px-2 py-1 text-[11px] text-destructive">
                              {doc.errorMessage}
                            </p>
                          ) : null}

                          <div className="mt-2 flex items-center justify-end gap-1.5">
                            {isFailed ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={() => void handleRetryDoc(doc.id)}
                              >
                                <RefreshCw className="size-3" />
                                <span>Retry Ingestion</span>
                              </Button>
                            ) : null}

                            <ConfirmDialog
                              trigger={
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-red-600 hover:bg-red-500/10 hover:text-red-700"
                                >
                                  <Trash2 className="size-3" />
                                  <span>Delete</span>
                                </Button>
                              }
                              title="Delete uploaded document?"
                              description={`Delete "${doc.title}", its indexed chunks, and its stored file object permanently?`}
                              confirmLabel="Delete Document"
                              destructive
                              onConfirm={() => handleDeleteDoc(doc.id)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Multi-Document Q&A & Derivatives */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="size-4 text-[var(--primary)]" />
                    <span>Multi-Document Grounded Q&amp;A</span>
                  </CardTitle>
                  <CardDescription>
                    Selected {selectedQaDocIds.length} ready document(s). Chunks are sandboxed against prompt injection.
                  </CardDescription>
                </div>
                <Select
                  value={qaLanguage}
                  onValueChange={(v) => setQaLanguage(v as SupportedLanguage)}
                >
                  <SelectTrigger className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="bn">বাংলা</SelectItem>
                    <SelectItem value="mixed">Bilingual</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={(e) => void handleAskQa(e)} className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={qaQuestion}
                  onChange={(e) => setQaQuestion(e.target.value)}
                  placeholder="Ask a conceptual or formula question grounded in selected files..."
                  className="flex-1"
                />
                <Button type="submit" disabled={qaLoading || selectedQaDocIds.length === 0}>
                  {qaLoading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  <span>Ask Documents</span>
                </Button>
              </form>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                <span className="text-xs font-medium text-[var(--muted-foreground)]">
                  Convert Primary Selected Doc:
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={generatingDerivative || selectedQaDocIds.length === 0}
                  onClick={() => void handleGenerateDerivative('summary')}
                >
                  <Sparkles className="size-3.5" />
                  <span>Summary</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={generatingDerivative || selectedQaDocIds.length === 0}
                  onClick={() => void handleGenerateDerivative('notes')}
                >
                  Study Notes
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={generatingDerivative || selectedQaDocIds.length === 0}
                  onClick={() => void handleGenerateDerivative('quiz')}
                >
                  Practice Quiz
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={generatingDerivative || selectedQaDocIds.length === 0}
                  onClick={() => void handleGenerateDerivative('flashcards')}
                >
                  Flashcards
                </Button>
              </div>

              {qaAnswer ? (
                <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--primary)]">
                      Grounded AI Answer ({retrievalMode === 'vector_hybrid' ? 'Vector + Hybrid' : 'Keyword Ranked'})
                    </span>
                    <Badge variant="outline">{citations.length} verified citation(s)</Badge>
                  </div>
                  <MarkdownRenderer content={qaAnswer} />

                  {citations.length > 0 ? (
                    <div className="space-y-2 border-t border-[var(--border)] pt-3">
                      <p className="text-xs font-semibold">Retrieved Excerpts:</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {citations.map((cit) => (
                          <div
                            key={cit.chunkId}
                            className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between font-medium">
                              <span>
                                Page {cit.pageNumber}
                                {cit.sectionHeading ? ` · ${cit.sectionHeading}` : ''}
                              </span>
                              <Badge variant="outline" className="text-[10px]">
                                score {cit.score}
                              </Badge>
                            </div>
                            <p className="mt-1 line-clamp-3 text-[11px] text-[var(--muted-foreground)]">
                              {cit.excerpt}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {derivativeText ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                  <div className="mb-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    Generated Derivative Output
                  </div>
                  <MarkdownRenderer content={derivativeText} />
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
