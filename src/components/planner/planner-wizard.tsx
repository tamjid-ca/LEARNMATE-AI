'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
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
import { cn } from '@/lib/utils';
import type { ExplanationDepth, SupportedLanguage } from '@/types/domain';
import {
  DAY_OPTIONS,
  estimatePlanFeasibility,
  type ChapterOption,
  type CreateStudyPlanPayload,
  type ExaminationOption,
  type StudyPlanCommitmentItem,
  type StudyPlanGoalType,
  type StudyRevisionPreference,
  type SubjectOption,
  type TopicOption,
} from './types';

function addDaysUtc(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const STEP_TITLES = [
  { step: 1, labelEn: 'Goal & Exam', labelBn: 'লক্ষ্য ও পরীক্ষা' },
  { step: 2, labelEn: 'Subjects & Scope', labelBn: 'বিষয় ও সিলেবাস' },
  { step: 3, labelEn: 'Availability & Blocks', labelBn: 'সময় ও ব্যস্ততা' },
  { step: 4, labelEn: 'Revision Style', labelBn: 'রিভিশন ধরন' },
  { step: 5, labelEn: 'Feasibility & Create', labelBn: 'পর্যালোচনা ও তৈরি' },
] as const;

interface PlannerWizardProps {
  isBn: boolean;
  getLabel: (key: string, form?: 'singular' | 'plural', fallback?: string) => string;
  subjects: SubjectOption[];
  chapters: ChapterOption[];
  topics: TopicOption[];
  examinations: ExaminationOption[];
  submitting: boolean;
  errorMessage: string | null;
  onSubmitPlan: (payload: CreateStudyPlanPayload) => Promise<void>;
  onCancel?: () => void;
}

export function PlannerWizard({
  isBn,
  getLabel,
  subjects,
  chapters,
  topics,
  examinations,
  submitting,
  errorMessage,
  onSubmitPlan,
  onCancel,
}: PlannerWizardProps) {
  const subjectLabelPlural = getLabel('subject', 'plural', 'Subjects');
  const examLabel = getLabel('examination', 'singular', 'Examination');

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // Step 1
  const [goalType, setGoalType] = useState<StudyPlanGoalType>('standard_exam');
  const [selectedExamId, setSelectedExamId] = useState<string>(examinations[0]?.id ?? 'none');
  const [title, setTitle] = useState('Personalized Examination Prep Roadmap');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [targetDate, setTargetDate] = useState(() => addDaysUtc(21));

  // Step 2
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>(() =>
    subjects.slice(0, 2).map((s) => s.id),
  );
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [proficiencyBySubject, setProficiencyBySubject] = useState<
    Record<string, ExplanationDepth>
  >({});

  // Step 3
  const [dailyStudyMinutes, setDailyStudyMinutes] = useState(120);
  const [dailySessionCount, setDailySessionCount] = useState(2);
  const [availableDaysOfWeek, setAvailableDaysOfWeek] = useState<number[]>([
    0, 1, 2, 3, 4, 5, 6,
  ]);
  const [commitments, setCommitments] = useState<StudyPlanCommitmentItem[]>([]);
  const [newCommitDate, setNewCommitDate] = useState(() => addDaysUtc(3));
  const [newCommitMins, setNewCommitMins] = useState('60');
  const [newCommitLabel, setNewCommitLabel] = useState('');

  // Step 4
  const [revisionPreference, setRevisionPreference] =
    useState<StudyRevisionPreference>('balanced');
  const [language, setLanguage] = useState<SupportedLanguage>(isBn ? 'bn' : 'en');
  const [enforceCapacityFeasibility, setEnforceCapacityFeasibility] = useState(false);

  const availableChapters = useMemo(
    () => chapters.filter((c) => selectedSubjectIds.includes(c.subjectId)),
    [chapters, selectedSubjectIds],
  );

  const estimatedTopicCount = useMemo(() => {
    const bySubj = topics.filter((t) => selectedSubjectIds.includes(t.subjectId));
    if (selectedChapterIds.length > 0) {
      return bySubj.filter((t) => selectedChapterIds.includes(t.chapterId)).length || 4;
    }
    return bySubj.length || Math.max(4, selectedSubjectIds.length * 4);
  }, [topics, selectedSubjectIds, selectedChapterIds]);

  const previewFeasibility = useMemo(
    () =>
      estimatePlanFeasibility({
        startDate,
        targetDate,
        availableDaysOfWeek,
        dailyStudyMinutes,
        commitments,
        estimatedTopicCount,
        revisionPreference,
      }),
    [
      startDate,
      targetDate,
      availableDaysOfWeek,
      dailyStudyMinutes,
      commitments,
      estimatedTopicCount,
      revisionPreference,
    ],
  );

  function handleSelectExam(val: string) {
    setSelectedExamId(val);
    const found = examinations.find((e) => e.id === val);
    if (found) {
      setTitle(`${found.name} Preparation Plan`);
      if (found.examDate) {
        const dStr = found.examDate.slice(0, 10);
        if (dStr >= startDate) setTargetDate(dStr);
      }
      if (found.subjectIds && found.subjectIds.length > 0) {
        setSelectedSubjectIds(found.subjectIds);
      }
    }
  }

  function toggleSubject(subjectId: string) {
    setSelectedSubjectIds((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId],
    );
  }

  function toggleChapter(chapterId: string) {
    setSelectedChapterIds((prev) =>
      prev.includes(chapterId) ? prev.filter((id) => id !== chapterId) : [...prev, chapterId],
    );
  }

  function toggleDay(day: number) {
    setAvailableDaysOfWeek((prev) =>
      prev.includes(day)
        ? prev.length > 1
          ? prev.filter((d) => d !== day)
          : prev
        : [...prev, day].sort((a, b) => a - b),
    );
  }

  function addCommitment() {
    const mins = Math.max(15, Math.min(720, Number(newCommitMins) || 60));
    if (!newCommitDate) return;
    setCommitments((prev) => [
      ...prev,
      {
        dateKey: newCommitDate,
        blockedMinutes: mins,
        label: newCommitLabel.trim() || 'Blocked Commitment',
      },
    ]);
    setNewCommitLabel('');
  }

  async function handleGenerateClick() {
    await onSubmitPlan({
      title: title.trim() || 'My Study Plan',
      goalType,
      targetExaminationId:
        goalType !== 'personal_goal' && selectedExamId !== 'none'
          ? selectedExamId
          : undefined,
      startDate,
      targetDate,
      subjectIds: selectedSubjectIds,
      chapterIds: selectedChapterIds.length > 0 ? selectedChapterIds : undefined,
      dailyStudyMinutes,
      dailySessionCount,
      revisionPreference,
      availableDaysOfWeek,
      commitments,
      proficiencyBySubject,
      enforceCapacityFeasibility,
      language,
    });
  }

  return (
    <Card className="border-[var(--border)] shadow-sm">
      <CardHeader className="space-y-4 border-b border-[var(--border)] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CalendarDays className="size-5 text-[var(--primary)]" />
              <span>{isBn ? '৫-ধাপের স্টাডি প্ল্যান উইজার্ড' : '5-Step Guided Study Plan Wizard'}</span>
            </CardTitle>
            <CardDescription className="mt-1">
              Build a realistic deterministic roadmap grounded in your calendar capacity and syllabus signals.
            </CardDescription>
          </div>
          {onCancel ? (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
              Back to Planner
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {STEP_TITLES.map((item) => {
            const active = step === item.step;
            const done = step > item.step;
            return (
              <button
                key={item.step}
                type="button"
                disabled={submitting}
                onClick={() => setStep(item.step)}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors',
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent)] text-[var(--foreground)]'
                    : done
                      ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]',
                )}
              >
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                    active
                      ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                      : done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[var(--muted)]',
                  )}
                >
                  {done ? <Check className="size-3" /> : item.step}
                </span>
                <span className="truncate">{isBn ? item.labelBn : item.labelEn}</span>
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-6">
        {errorMessage ? (
          <InlineAlert variant="destructive" title="Plan Creation Issue" description={errorMessage} />
        ) : null}

        {/* STEP 1: Goal & Target Exam */}
        {step === 1 ? (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  id: 'standard_exam' as const,
                  title: 'Official / Standard Exam',
                  desc: 'Align schedule with SSC, HSC, University, or BCS exam tracks.',
                },
                {
                  id: 'custom_exam' as const,
                  title: 'Custom Examination',
                  desc: 'Target a custom test or coaching milestone created in Education Setup.',
                },
                {
                  id: 'personal_goal' as const,
                  title: 'Personal Learning Goal',
                  desc: 'Self-paced skill mastery or weekly revision cycle without a formal exam.',
                },
              ].map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGoalType(g.id)}
                  className={cn(
                    'rounded-xl border p-3.5 text-left transition-all',
                    goalType === g.id
                      ? 'border-[var(--primary)] bg-[var(--accent)] ring-1 ring-[var(--primary)]'
                      : 'border-[var(--border)] hover:bg-[var(--muted)]/40',
                  )}
                >
                  <div className="text-sm font-semibold">{g.title}</div>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">{g.desc}</p>
                </button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Study Plan Title</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. HSC 2027 Physics & Math Sprint"
                />
              </div>

              {goalType !== 'personal_goal' ? (
                <div className="space-y-1.5">
                  <Label>Target {examLabel} (Optional)</Label>
                  <Select value={selectedExamId} onValueChange={handleSelectExam}>
                    <SelectTrigger>
                      <SelectValue placeholder={`Choose ${examLabel}`} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No specific linked exam</SelectItem>
                      {examinations.map((ex) => (
                        <SelectItem key={ex.id} value={ex.id}>
                          {ex.name} {ex.scope === 'custom' ? '(Custom)' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Target Completion / Exam Date</Label>
                <Input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              </div>
            </div>
          </div>
        ) : null}

        {/* STEP 2: Subjects & Syllabus Scope */}
        {step === 2 ? (
          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <Label className="text-sm font-semibold">
                  Select {subjectLabelPlural} & Proficiency
                </Label>
                <Badge variant="outline">{selectedSubjectIds.length} selected</Badge>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {subjects.map((subj) => {
                  const selected = selectedSubjectIds.includes(subj.id);
                  const depth = proficiencyBySubject[subj.id] ?? 'intermediate';
                  return (
                    <div
                      key={subj.id}
                      className={cn(
                        'flex flex-col gap-2 rounded-xl border p-3 transition-colors',
                        selected
                          ? 'border-[var(--primary)] bg-[var(--accent)]/40'
                          : 'border-[var(--border)] bg-[var(--card)]',
                      )}
                    >
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium">
                        <Checkbox
                          checked={selected}
                          onCheckedChange={() => toggleSubject(subj.id)}
                        />
                        <span className="truncate">
                          {subj.code ? `${subj.code} · ` : ''}
                          {isBn && subj.nameBn ? subj.nameBn : subj.name}
                        </span>
                      </label>
                      {selected ? (
                        <Select
                          value={depth}
                          onValueChange={(val) =>
                            setProficiencyBySubject((prev) => ({
                              ...prev,
                              [subj.id]: val as ExplanationDepth,
                            }))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="beginner">Proficiency: Beginner (+15% time)</SelectItem>
                            <SelectItem value="intermediate">Proficiency: Intermediate</SelectItem>
                            <SelectItem value="advanced">Proficiency: Advanced (-15% time)</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {availableChapters.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold">
                    Optional Chapter Scope (leave empty to include full syllabus)
                  </Label>
                  <Badge variant="outline">
                    {selectedChapterIds.length === 0
                      ? 'All chapters'
                      : `${selectedChapterIds.length} chapters`}
                  </Badge>
                </div>
                <ScrollArea className="h-40 rounded-xl border border-[var(--border)] p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {availableChapters.map((ch) => (
                      <label
                        key={ch.id}
                        className="flex cursor-pointer items-center gap-2 text-xs"
                      >
                        <Checkbox
                          checked={selectedChapterIds.includes(ch.id)}
                          onCheckedChange={() => toggleChapter(ch.id)}
                        />
                        <span className="truncate">
                          {ch.chapterNumber ? `Ch ${ch.chapterNumber}: ` : ''}
                          {isBn && ch.titleBn ? ch.titleBn : ch.title}
                        </span>
                      </label>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* STEP 3: Availability & Commitments */}
        {step === 3 ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Daily Study Budget (Minutes)</Label>
                <Input
                  type="number"
                  min={15}
                  max={720}
                  value={dailyStudyMinutes}
                  onChange={(e) => setDailyStudyMinutes(Number(e.target.value) || 60)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Target Sessions Per Day</Label>
                <Select
                  value={String(dailySessionCount)}
                  onValueChange={(v) => setDailySessionCount(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 focused block</SelectItem>
                    <SelectItem value="2">2 balanced blocks</SelectItem>
                    <SelectItem value="3">3 modular blocks</SelectItem>
                    <SelectItem value="4">4 sprint blocks</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Available Study Days</Label>
              <div className="flex flex-wrap gap-2">
                {DAY_OPTIONS.map((d) => {
                  const active = availableDaysOfWeek.includes(d.day);
                  return (
                    <Button
                      key={d.day}
                      type="button"
                      size="sm"
                      variant={active ? 'default' : 'outline'}
                      onClick={() => toggleDay(d.day)}
                    >
                      {isBn ? d.bn : d.en}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-4">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">
                  Busy Dates / Commitments (Subtracted from daily study budget)
                </Label>
                <Badge variant="outline">{commitments.length} blocked</Badge>
              </div>
              <div className="grid gap-2 sm:grid-cols-4">
                <Input
                  type="date"
                  value={newCommitDate}
                  onChange={(e) => setNewCommitDate(e.target.value)}
                />
                <Input
                  type="number"
                  min={15}
                  max={720}
                  value={newCommitMins}
                  onChange={(e) => setNewCommitMins(e.target.value)}
                  placeholder="Blocked mins"
                />
                <Input
                  value={newCommitLabel}
                  onChange={(e) => setNewCommitLabel(e.target.value)}
                  placeholder="Reason (e.g. Lab exam)"
                />
                <Button type="button" variant="outline" size="sm" onClick={addCommitment}>
                  <Plus className="size-4" />
                  <span>Add Block</span>
                </Button>
              </div>

              {commitments.length > 0 ? (
                <div className="space-y-1.5 pt-2">
                  {commitments.map((c, idx) => (
                    <div
                      key={`${c.dateKey}-${idx}`}
                      className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs"
                    >
                      <span>
                        <strong>{c.dateKey}</strong> · -{c.blockedMinutes} mins{' '}
                        {c.label ? `(${c.label})` : ''}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6 text-red-600"
                        onClick={() =>
                          setCommitments((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* STEP 4: Revision Preferences */}
        {step === 4 ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <Label>Spaced Revision & Quiz Cadence</Label>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  {
                    id: 'light' as const,
                    title: 'Light (Fast Coverage)',
                    desc: 'Revision every 3 topics, checkpoint quiz every 4 topics.',
                  },
                  {
                    id: 'balanced' as const,
                    title: 'Balanced (Recommended)',
                    desc: 'Revision & flashcards every 2 topics, practice quiz every 3 topics.',
                  },
                  {
                    id: 'intensive' as const,
                    title: 'Intensive Mastery',
                    desc: 'Revision & active recall after every topic + frequent practice quizzes.',
                  },
                ].map((pref) => (
                  <button
                    key={pref.id}
                    type="button"
                    onClick={() => setRevisionPreference(pref.id)}
                    className={cn(
                      'rounded-xl border p-3.5 text-left transition-all',
                      revisionPreference === pref.id
                        ? 'border-[var(--primary)] bg-[var(--accent)] ring-1 ring-[var(--primary)]'
                        : 'border-[var(--border)] hover:bg-[var(--muted)]/40',
                    )}
                  >
                    <div className="text-sm font-semibold">{pref.title}</div>
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">{pref.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>AI Summary & Tips Language</Label>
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
                    <SelectItem value="mixed">Bilingual</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] p-3.5">
                <div className="pr-3">
                  <Label htmlFor="strict-cap" className="text-xs font-semibold">
                    Strict Capacity Feasibility Check
                  </Label>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    Reject plan creation if workload exceeds net available hours.
                  </p>
                </div>
                <Switch
                  id="strict-cap"
                  checked={enforceCapacityFeasibility}
                  onCheckedChange={setEnforceCapacityFeasibility}
                />
              </div>
            </div>
          </div>
        ) : null}

        {/* STEP 5: Preview Feasibility & Generate */}
        {step === 5 ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs">Available Study Days</CardDescription>
                  <CardTitle className="text-xl">{previewFeasibility.studyDays} days</CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs">Net Available Capacity</CardDescription>
                  <CardTitle className="text-xl">
                    {Math.round(previewFeasibility.totalNetMinutes / 60)} hrs (
                    {previewFeasibility.totalNetMinutes}m)
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs">Est. Capacity Utilization</CardDescription>
                  <CardTitle
                    className={cn(
                      'text-xl',
                      previewFeasibility.isFeasible ? 'text-emerald-600' : 'text-amber-600',
                    )}
                  >
                    {previewFeasibility.utilizationPercent}%
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Progress value={Math.min(100, previewFeasibility.utilizationPercent)} />
                </CardContent>
              </Card>
            </div>

            {!previewFeasibility.isFeasible ? (
              <InlineAlert
                variant="warning"
                title="Heavy Workload Warning"
                description={`Estimated syllabus workload (~${previewFeasibility.estimatedWorkloadMinutes} mins) exceeds net capacity (${previewFeasibility.totalNetMinutes} mins). Consider increasing daily study minutes or extending your target date.`}
              />
            ) : (
              <InlineAlert
                variant="success"
                title="Schedule Fits Net Study Capacity"
                description="Your daily study budget comfortably accommodates all selected syllabus topics, revisions, and mock exams."
              />
            )}
          </div>
        ) : null}
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
        <div>
          {step > 1 ? (
            <Button
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5) : 1))}
            >
              <ArrowLeft className="size-4" />
              <span>Previous</span>
            </Button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {step < 5 ? (
            <Button
              size="sm"
              disabled={step === 2 && selectedSubjectIds.length === 0}
              onClick={() => setStep((s) => (s < 5 ? ((s + 1) as 1 | 2 | 3 | 4 | 5) : 5))}
            >
              <span>Next Step</span>
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={submitting || selectedSubjectIds.length === 0}
              onClick={() => void handleGenerateClick()}
            >
              {submitting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              <span>{submitting ? 'Generating Roadmap...' : 'Generate Study Plan'}</span>
            </Button>
          )}
        </div>
      </CardFooter>
    </Card>
  );
}
