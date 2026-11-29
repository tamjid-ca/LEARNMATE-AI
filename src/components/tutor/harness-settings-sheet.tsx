'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import type { AIModelOption, UserHarnessSettingsView } from '@/components/ai-elements/types';
import { AIModelSelector } from '@/components/ai-elements/model-selector';
import { AIConfirmation } from '@/components/ai-elements/confirmation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { notify } from '@/lib/ui/toast';
import type {
  AICitationStyle,
  AIHarnessMode,
  AIResponseFormat,
  ExplanationDepth,
  SupportedLanguage,
} from '@/types/domain';

interface SubjectChoice {
  id: string;
  code: string;
  name: string;
}

const HARNESS_MODES: ReadonlyArray<{ value: AIHarnessMode; labelEn: string; labelBn: string }> = [
  { value: 'general_tutor', labelEn: 'General Tutor', labelBn: 'সাধারণ টিউটর' },
  { value: 'exam_prep', labelEn: 'Exam Prep Coach', labelBn: 'পরীক্ষা প্রস্তুতি কোচ' },
  { value: 'concept_explainer', labelEn: 'Concept Explainer', labelBn: 'কনসেপ্ট বিশ্লেষক' },
  { value: 'research_assistant', labelEn: 'Research Assistant', labelBn: 'গবেষণা সহায়ক' },
  { value: 'problem_solver', labelEn: 'Problem Solver', labelBn: 'সমস্যা সমাধানকারী' },
  { value: 'document_assistant', labelEn: 'Document Assistant', labelBn: 'ডকুমেন্ট সহায়ক' },
];

const RESPONSE_FORMATS: ReadonlyArray<{
  value: AIResponseFormat;
  labelEn: string;
  labelBn: string;
}> = [
  { value: 'structured', labelEn: 'Structured Headings', labelBn: 'কাঠামোবদ্ধ শিরোনাম' },
  { value: 'step_by_step', labelEn: 'Step-by-Step', labelBn: 'ধাপে ধাপে' },
  { value: 'concise', labelEn: 'Concise Summary', labelBn: 'সংক্ষিপ্ত সারসংক্ষেপ' },
  { value: 'socratic', labelEn: 'Socratic Guidance', labelBn: 'সক্রেটিক নির্দেশনা' },
];

export function HarnessSettingsSheet({
  settings,
  permittedModels,
  allowUserModelOverride,
  subjects,
  subjectLabel = 'Subject',
  isBn = false,
  onSettingsUpdated,
}: {
  settings: UserHarnessSettingsView;
  permittedModels: readonly AIModelOption[];
  allowUserModelOverride: boolean;
  subjects: readonly SubjectChoice[];
  subjectLabel?: string;
  isBn?: boolean;
  onSettingsUpdated: (next: UserHarnessSettingsView) => void;
}) {
  const [open, setOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [draft, setDraft] = useState<UserHarnessSettingsView>(settings);
  const [objectivesText, setObjectivesText] = useState(settings.learningObjectives.join('\n'));

  useEffect(() => {
    setDraft(settings);
    setObjectivesText(settings.learningObjectives.join('\n'));
  }, [settings]);

  async function handleSave() {
    setSaving(true);
    try {
      const learningObjectives = objectivesText
        .split(/\n|,/)
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 10);

      const response = await fetch('/api/v1/ai/harness-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          mode: draft.mode,
          customInstructions: draft.customInstructions ?? '',
          preferredLanguage: draft.preferredLanguage,
          explanationDepth: draft.explanationDepth,
          responseFormat: draft.responseFormat,
          preferredModelId: draft.preferredModelId ?? null,
          enableWebSearch: draft.enableWebSearch,
          useUploadedDocs: draft.useUploadedDocs,
          citationStyle: draft.citationStyle,
          defaultSubjectId: draft.defaultSubjectId ?? null,
          learningObjectives,
        }),
      });
      const json = (await response.json()) as {
        success?: boolean;
        data?: { settings?: UserHarnessSettingsView };
        error?: { message?: string };
      };
      if (!response.ok || !json.success || !json.data?.settings) {
        notify.error(json.error?.message ?? 'Could not save AI customization.');
        return;
      }
      onSettingsUpdated(json.data.settings);
      notify.success(isBn ? 'এআই সেটিংস সংরক্ষিত হয়েছে।' : 'AI Tutor preferences saved.');
      setOpen(false);
    } catch (err) {
      notify.error(err, 'Network error saving AI customization.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setResetting(true);
    try {
      const response = await fetch('/api/v1/ai/harness-settings', {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = (await response.json()) as {
        success?: boolean;
        data?: { settings?: UserHarnessSettingsView };
        error?: { message?: string };
      };
      if (!response.ok || !json.success || !json.data?.settings) {
        notify.error(json.error?.message ?? 'Could not reset AI settings.');
        return;
      }
      onSettingsUpdated(json.data.settings);
      notify.success(isBn ? 'ডিফল্ট এআই সেটিংস পুনরুদ্ধার হয়েছে।' : 'AI preferences reset to defaults.');
    } catch (err) {
      notify.error(err, 'Network error resetting AI settings.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <SlidersHorizontal className="size-3.5" />
          <span>{isBn ? 'এআই কাস্টমাইজ' : 'Customize AI'}</span>
        </Button>
      </SheetTrigger>

      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{isBn ? 'এআই টিউটর কাস্টমাইজেশন' : 'Customize AI Harness'}</SheetTitle>
          <SheetDescription>
            {isBn
              ? 'টিউটরের ধরন, উত্তর দেওয়ার কাঠামো, ওয়েব সার্চ এবং ডকুমেন্ট গ্রাউন্ডিং কনফিগার করুন।'
              : 'Personalize tutor mode, system instructions, response format, web search, and permitted model routing.'}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-6">
          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              {isBn ? 'টিউটর মোড' : 'Tutor Mode'}
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {HARNESS_MODES.map((m) => (
                <Button
                  key={m.value}
                  type="button"
                  size="sm"
                  variant={draft.mode === m.value ? 'default' : 'outline'}
                  className="justify-start text-xs"
                  onClick={() => setDraft((prev) => ({ ...prev, mode: m.value }))}
                >
                  {isBn ? m.labelBn : m.labelEn}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="harness-instructions" className="text-xs font-medium">
              {isBn ? 'কাস্টম সিস্টেম নির্দেশনা' : 'Custom System Instructions'}
            </Label>
            <Textarea
              id="harness-instructions"
              rows={3}
              value={draft.customInstructions ?? ''}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, customInstructions: e.target.value }))
              }
              placeholder={
                isBn
                  ? 'যেমন: প্রতিটি উত্তরে সংজ্ঞা ও ২টি অনুশীলন প্রশ্ন দিন...'
                  : 'e.g., Focus on HSC board marking rubrics and derive equations clearly...'
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">{isBn ? 'ভাষা' : 'Language'}</Label>
              <select
                value={draft.preferredLanguage}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    preferredLanguage: e.target.value as SupportedLanguage,
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা (Bangla)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">{isBn ? 'গভীরতা' : 'Depth'}</Label>
              <select
                value={draft.explanationDepth}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    explanationDepth: e.target.value as ExplanationDepth,
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">{isBn ? 'ফরম্যাট' : 'Response Format'}</Label>
              <select
                value={draft.responseFormat}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    responseFormat: e.target.value as AIResponseFormat,
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
              >
                {RESPONSE_FORMATS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {isBn ? f.labelBn : f.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">{isBn ? 'উদ্ধৃতি স্টাইল' : 'Citation Style'}</Label>
              <select
                value={draft.citationStyle}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    citationStyle: e.target.value as AICitationStyle,
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
              >
                <option value="inline">Inline [1]</option>
                <option value="footnotes">Footnotes</option>
                <option value="none">Minimal</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl border p-3">
              <div className="space-y-0.5 pr-3">
                <Label htmlFor="sw-websearch" className="text-sm font-medium">
                  {isBn ? 'স্বয়ংক্রিয় ওয়েব সার্চ' : 'Enable Web Search'}
                </Label>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {isBn
                    ? 'সাম্প্রতিক তথ্য ও পরীক্ষার নোটিশের জন্য যাচাইকৃত ওয়েব উৎস ব্যবহার করুন।'
                    : 'Allow live verified public web search for current facts and circulars.'}
                </p>
              </div>
              <Switch
                id="sw-websearch"
                checked={draft.enableWebSearch}
                onCheckedChange={(checked) =>
                  setDraft((prev) => ({ ...prev, enableWebSearch: checked }))
                }
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3">
              <div className="space-y-0.5 pr-3">
                <Label htmlFor="sw-docs" className="text-sm font-medium">
                  {isBn ? 'আপলোডকৃত ডকুমেন্ট ব্যবহার' : 'Use Uploaded Documents'}
                </Label>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {isBn
                    ? 'আপনার ব্যক্তিগত নোট ও পিডিএফ থেকে রেফারেন্স সংযুক্ত করুন।'
                    : 'Ground responses in your attached uploaded documents.'}
                </p>
              </div>
              <Switch
                id="sw-docs"
                checked={draft.useUploadedDocs}
                onCheckedChange={(checked) =>
                  setDraft((prev) => ({ ...prev, useUploadedDocs: checked }))
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">{isBn ? 'এআই মডেল' : 'Model Routing'}</Label>
              {!allowUserModelOverride ? <Badge variant="secondary">Admin Locked</Badge> : null}
            </div>
            <AIModelSelector
              models={permittedModels}
              value={draft.preferredModelId}
              allowOverride={allowUserModelOverride}
              isBn={isBn}
              onChange={(modelId) =>
                setDraft((prev) => ({ ...prev, preferredModelId: modelId }))
              }
            />
          </div>

          <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen} className="rounded-xl border p-3">
            <CollapsibleTrigger className="flex w-full items-center justify-between text-xs font-semibold">
              <span>{isBn ? 'উন্নত সেটিংস' : 'Advanced Settings'}</span>
              {advancedOpen ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )}
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-3 space-y-3 border-t pt-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  {isBn ? `ডিফল্ট ${subjectLabel}` : `Default ${subjectLabel}`}
                </Label>
                <select
                  value={draft.defaultSubjectId ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultSubjectId: e.target.value || undefined,
                    }))
                  }
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
                >
                  <option value="">{isBn ? 'কোনোটি নয়' : 'None selected'}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="harness-objectives" className="text-xs font-medium">
                  {isBn ? 'অধ্যয়নের লক্ষ্য (প্রতি লাইনে একটি)' : 'Learning Objectives (one per line)'}
                </Label>
                <Textarea
                  id="harness-objectives"
                  rows={3}
                  value={objectivesText}
                  onChange={(e) => setObjectivesText(e.target.value)}
                  placeholder="Master vector decomposition&#10;Practice CQ structured answers"
                />
              </div>
            </CollapsibleContent>
          </Collapsible>

          <div className="flex items-center justify-between gap-2 border-t pt-4">
            <AIConfirmation
              destructive
              busy={resetting}
              title={isBn ? 'ডিফল্ট সেটিংস ফেরাবেন?' : 'Reset AI customization?'}
              description={
                isBn
                  ? 'আপনার সংরক্ষিত কাস্টম নির্দেশনা ও মডেল পছন্দ মুছে ডিফল্ট মান প্রয়োগ করা হবে।'
                  : 'This restores default General Tutor mode, clearing custom instructions and model overrides.'
              }
              confirmLabel={isBn ? 'রিসেট করুন' : 'Reset'}
              onConfirm={handleReset}
              trigger={
                <Button type="button" variant="ghost" size="sm" disabled={saving || resetting}>
                  <RotateCcw className="size-3.5" />
                  <span>{isBn ? 'রিসেট' : 'Reset Defaults'}</span>
                </Button>
              }
            />

            <Button type="button" disabled={saving || resetting} onClick={() => void handleSave()}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              <span>{isBn ? 'সংরক্ষণ করুন' : 'Save Preferences'}</span>
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
