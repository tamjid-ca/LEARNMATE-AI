'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookmarkCheck,
  Check,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  Flag,
  HelpCircle,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  findMaterialTemplateById,
  LEARNING_MATERIAL_CATALOG,
  type MaterialSectionKey,
} from '@/config/learning-materials-catalog';
import { notify } from '@/lib/ui/toast';
import { cn } from '@/lib/utils';
import type { GeneratedMaterialItem } from './types';

interface MaterialReaderProps {
  material: GeneratedMaterialItem;
  isBn: boolean;
  onUpdate: (
    materialId: string,
    patch: Partial<
      Pick<
        GeneratedMaterialItem,
        'title' | 'contentMarkdown' | 'isSavedToLibrary' | 'isFavorite' | 'isFlagged'
      >
    >,
  ) => Promise<void>;
  onDuplicate: (materialId: string) => Promise<void>;
  onDelete: (materialId: string) => Promise<void>;
  onRegenerateWhole: (material: GeneratedMaterialItem) => Promise<void>;
  onRegenerateSection: (
    materialId: string,
    sectionKey: MaterialSectionKey,
    customInstructions?: string,
  ) => Promise<void>;
  regeneratingWhole?: boolean;
  regeneratingSectionKey?: MaterialSectionKey | null;
}

const SECTION_LABELS: Array<{ key: MaterialSectionKey; labelEn: string; labelBn: string }> = [
  { key: 'summary', labelEn: 'Summary', labelBn: 'সারাংশ' },
  { key: 'keyTakeaways', labelEn: 'Key Takeaways', labelBn: 'মূল পয়েন্ট' },
  {
    key: 'formulasOrDefinitions',
    labelEn: 'Formulas & Definitions',
    labelBn: 'সূত্র ও সংজ্ঞা',
  },
  { key: 'practicePrompts', labelEn: 'Practice Questions', labelBn: 'অনুশীলন প্রশ্ন' },
];

export function MaterialReader({
  material,
  isBn,
  onUpdate,
  onDuplicate,
  onDelete,
  onRegenerateWhole,
  onRegenerateSection,
  regeneratingWhole = false,
  regeneratingSectionKey = null,
}: MaterialReaderProps) {
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(material.title);
  const [editMarkdown, setEditMarkdown] = useState(material.contentMarkdown);
  const [savingEdit, setSavingEdit] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);

  const [sectionDialogKey, setSectionDialogKey] = useState<MaterialSectionKey | null>(null);
  const [sectionInstruction, setSectionInstruction] = useState('');

  const typeMeta = LEARNING_MATERIAL_CATALOG.find((c) => c.type === material.materialType);
  const typeLabel = typeMeta
    ? isBn
      ? typeMeta.labelBn
      : typeMeta.labelEn
    : material.materialType.replace(/_/g, ' ');
  const templateMeta = findMaterialTemplateById(material.templateId);

  function beginEdit() {
    setEditTitle(material.title);
    setEditMarkdown(material.contentMarkdown);
    setEditing(true);
  }

  async function handleSaveEdit() {
    if (editTitle.trim().length < 2 || editMarkdown.trim().length < 5) {
      notify.warning('Title (min 2 chars) and Markdown body (min 5 chars) are required.');
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdate(material.id, {
        title: editTitle.trim(),
        contentMarkdown: editMarkdown.trim(),
      });
      setEditing(false);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(material.contentMarkdown);
      setCopied(true);
      notify.success(isBn ? 'মার্কডাউন কপি করা হয়েছে' : 'Copied study material as Markdown.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify.error('Clipboard access is blocked in this browser context.');
    }
  }

  function handleDownloadMarkdown() {
    const slug = material.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 60);
    const blob = new Blob([material.contentMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${slug || 'study-material'}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    notify.success(isBn ? 'মার্কডাউন ফাইল ডাউনলোড হয়েছে' : 'Downloaded Markdown (.md) file.');
  }

  async function handleDuplicateClick() {
    setDuplicating(true);
    try {
      await onDuplicate(material.id);
    } finally {
      setDuplicating(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      await onDelete(material.id);
    } finally {
      setDeleting(false);
    }
  }

  async function handleSubmitSectionRefresh() {
    if (!sectionDialogKey) return;
    const key = sectionDialogKey;
    const hint = sectionInstruction.trim() || undefined;
    setSectionDialogKey(null);
    setSectionInstruction('');
    await onRegenerateSection(material.id, key, hint);
  }

  const tutorLink = material.topicId
    ? `/tutor?topicId=${encodeURIComponent(material.topicId)}`
    : '/tutor';
  const quizLink = material.topicId
    ? `/quizzes?topicId=${encodeURIComponent(material.topicId)}`
    : '/quizzes';
  const flashcardLink = material.topicId
    ? `/flashcards?topicId=${encodeURIComponent(material.topicId)}`
    : '/flashcards';

  return (
    <Card className="border-[var(--border)] shadow-sm">
      <CardHeader className="space-y-4 border-b border-[var(--border)] pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="accent">{typeLabel}</Badge>
              {templateMeta ? (
                <Badge variant="secondary">
                  {isBn ? templateMeta.nameBn : templateMeta.nameEn}
                </Badge>
              ) : null}
              <Badge variant="outline">{material.language.toUpperCase()}</Badge>
              <Badge variant="outline">{material.explanationDepth.replace(/_/g, ' ')}</Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                {material.modelId}
              </Badge>
              {material.isFlagged ? (
                <Badge variant="destructive">{isBn ? 'ফ্ল্যাগড' : 'Flagged'}</Badge>
              ) : null}
            </div>

            {editing ? (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor="edit-mat-title" className="text-xs">
                  {isBn ? 'শিরোনাম' : 'Material Title'}
                </Label>
                <Input
                  id="edit-mat-title"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>
            ) : (
              <CardTitle className="text-xl leading-snug tracking-tight">
                {material.title}
              </CardTitle>
            )}

            <CardDescription className="text-xs">
              Created {new Date(material.createdAt).toLocaleString()}
              {material.updatedAt
                ? ` · Updated ${new Date(material.updatedAt).toLocaleString()}`
                : ''}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={material.isFavorite ? 'default' : 'outline'}
              size="sm"
              title={material.isFavorite ? 'Remove favorite' : 'Mark as favorite'}
              onClick={() =>
                void onUpdate(material.id, { isFavorite: !Boolean(material.isFavorite) })
              }
            >
              <Star
                className={cn(
                  'size-4',
                  material.isFavorite ? 'fill-current' : '',
                )}
              />
              <span className="hidden sm:inline">
                {material.isFavorite
                  ? isBn
                    ? 'প্রিয়'
                    : 'Favorited'
                  : isBn
                    ? 'পছন্দ করুন'
                    : 'Favorite'}
              </span>
            </Button>

            <Button
              variant={material.isSavedToLibrary ? 'secondary' : 'outline'}
              size="sm"
              onClick={() =>
                void onUpdate(material.id, { isSavedToLibrary: !material.isSavedToLibrary })
              }
            >
              <BookmarkCheck className="size-4" />
              <span className="hidden sm:inline">
                {material.isSavedToLibrary
                  ? isBn
                    ? 'সংরক্ষিত'
                    : 'Saved'
                  : isBn
                    ? 'সংরক্ষণ করুন'
                    : 'Save'}
              </span>
            </Button>
          </div>
        </div>

        {/* Utility Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!editing ? (
            <Button variant="outline" size="sm" onClick={beginEdit}>
              <Edit3 className="size-3.5" />
              <span>{isBn ? 'সম্পাদনা' : 'Edit'}</span>
            </Button>
          ) : (
            <>
              <Button size="sm" onClick={() => void handleSaveEdit()} disabled={savingEdit}>
                {savingEdit ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Check className="size-3.5" />
                )}
                <span>{isBn ? 'সংরক্ষণ' : 'Save Changes'}</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditing(false)}
                disabled={savingEdit}
              >
                <X className="size-3.5" />
                <span>{isBn ? 'বাতিল' : 'Cancel'}</span>
              </Button>
            </>
          )}

          <Button
            variant="outline"
            size="sm"
            disabled={duplicating}
            onClick={() => void handleDuplicateClick()}
          >
            {duplicating ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CopyPlus className="size-3.5" />
            )}
            <span>{isBn ? 'ডুপ্লিকেট' : 'Duplicate'}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            disabled={regeneratingWhole}
            onClick={() => void onRegenerateWhole(material)}
          >
            {regeneratingWhole ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            <span>{isBn ? 'পুনরায় তৈরি' : 'Regenerate All'}</span>
          </Button>

          <Button variant="outline" size="sm" onClick={() => void handleCopyMarkdown()}>
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </Button>

          <Button variant="outline" size="sm" onClick={handleDownloadMarkdown}>
            <Download className="size-3.5" />
            <span>.MD</span>
          </Button>

          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-3.5" />
            <span className="hidden sm:inline">Print</span>
          </Button>

          <Button
            variant={material.isFlagged ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => void onUpdate(material.id, { isFlagged: !material.isFlagged })}
          >
            <Flag className="size-3.5" />
            <span className="hidden md:inline">
              {material.isFlagged ? 'Unflag' : 'Flag Issue'}
            </span>
          </Button>

          <ConfirmDialog
            trigger={
              <Button
                variant="ghost"
                size="sm"
                className="text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400"
              >
                <Trash2 className="size-3.5" />
                <span>{isBn ? 'মুছুন' : 'Delete'}</span>
              </Button>
            }
            title={isBn ? 'ম্যাটেরিয়াল মুছে ফেলবেন?' : 'Delete this study material?'}
            description={
              isBn
                ? `"${material.title}" আপনার লাইব্রেরি থেকে স্থায়ীভাবে মুছে ফেলা হবে।`
                : `Permanently remove "${material.title}" from your personal study library?`
            }
            confirmLabel={isBn ? 'স্থায়ীভাবে মুছুন' : 'Delete Material'}
            destructive
            busy={deleting}
            onConfirm={handleConfirmDelete}
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-5">
        {/* Section-level AI Regeneration Strip */}
        {!editing ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-3">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs font-medium text-[var(--muted-foreground)]">
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-[var(--primary)]" />
                {isBn
                  ? 'নির্দিষ্ট অংশ আলাদাভাবে AI দিয়ে রিফ্রেশ করুন (বাকি অংশ অপরিবর্তিত থাকবে):'
                  : 'Regenerate individual sections with AI (keeps other sections untouched):'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SECTION_LABELS.map((sec) => {
                const busy = regeneratingSectionKey === sec.key;
                return (
                  <Button
                    key={sec.key}
                    variant="outline"
                    size="sm"
                    disabled={Boolean(regeneratingSectionKey)}
                    onClick={() => setSectionDialogKey(sec.key)}
                    className="h-7 gap-1.5 text-xs"
                  >
                    {busy ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <RefreshCw className="size-3" />
                    )}
                    <span>{isBn ? sec.labelBn : sec.labelEn}</span>
                  </Button>
                );
              })}
            </div>
          </div>
        ) : null}

        {editing ? (
          <div className="space-y-2">
            <Label htmlFor="edit-mat-markdown" className="text-xs">
              {isBn ? 'মার্কডাউন বিষয়বস্তু' : 'Markdown Content'}
            </Label>
            <Textarea
              id="edit-mat-markdown"
              rows={20}
              value={editMarkdown}
              onChange={(e) => setEditMarkdown(e.target.value)}
              className="font-mono text-xs leading-relaxed"
            />
          </div>
        ) : (
          <article className="prose-sm max-w-none">
            <MarkdownRenderer content={material.contentMarkdown} />
          </article>
        )}

        {/* Cross-Module Next Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--accent)]/40 px-4 py-3">
          <div className="text-xs font-medium">
            {isBn
              ? 'এই ম্যাটেরিয়াল দিয়ে পরবর্তী অনুশীলন শুরু করুন:'
              : 'Continue studying this topic with:'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={tutorLink}>
              <Button variant="outline" size="sm">
                <Sparkles className="size-3.5" />
                <span>{isBn ? 'AI টিউটরকে জিজ্ঞাসা করুন' : 'Discuss with AI Tutor'}</span>
              </Button>
            </Link>
            <Link href={quizLink}>
              <Button variant="outline" size="sm">
                <HelpCircle className="size-3.5" />
                <span>{isBn ? 'কুইজ প্র্যাকটিস' : 'Take Quiz'}</span>
              </Button>
            </Link>
            <Link href={flashcardLink}>
              <Button variant="outline" size="sm">
                <Layers className="size-3.5" />
                <span>{isBn ? 'ফ্ল্যাশকার্ড' : 'Create Flashcards'}</span>
              </Button>
            </Link>
          </div>
        </div>
      </CardContent>

      {/* Section Regeneration Modal */}
      <Dialog
        open={Boolean(sectionDialogKey)}
        onOpenChange={(open) => {
          if (!open) setSectionDialogKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isBn
                ? 'নির্বাচিত অংশ পুনরায় তৈরি করুন'
                : `Regenerate "${
                    SECTION_LABELS.find((s) => s.key === sectionDialogKey)?.labelEn ??
                    sectionDialogKey
                  }" Section`}
            </DialogTitle>
            <DialogDescription>
              {isBn
                ? 'এই অংশটি AI দিয়ে উন্নত করা হবে এবং বাকি সকল অংশ অক্ষুণ্ণ থাকবে।'
                : 'AI will rewrite only this section using the existing study context while keeping the rest of your material unchanged.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="section-regen-hint">
              {isBn ? 'ঐচ্ছিক নির্দেশনা' : 'Optional refinement instructions'}
            </Label>
            <Textarea
              id="section-regen-hint"
              rows={3}
              value={sectionInstruction}
              onChange={(e) => setSectionInstruction(e.target.value)}
              placeholder={
                isBn
                  ? 'যেমন: আরও সংক্ষিপ্ত করুন বা পরীক্ষা উপযোগী উদাহরণ দিন...'
                  : 'e.g. Make formulas more concise with SI units, or add harder exam practice questions.'
              }
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSectionDialogKey(null)}>
              {isBn ? 'বাতিল' : 'Cancel'}
            </Button>
            <Button onClick={() => void handleSubmitSectionRefresh()}>
              <Sparkles className="size-4" />
              <span>{isBn ? 'অংশ আপডেট করুন' : 'Regenerate Section'}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
