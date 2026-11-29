'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit3,
  ListTodo,
  MapPin,
  Plus,
  RefreshCw,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useUIPreferences } from '@/components/providers/app-providers';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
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
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useEducationLabels } from '@/hooks/use-education-labels';
import { notify } from '@/lib/ui/toast';
import { cn } from '@/lib/utils';
import type { StudyTaskStatus } from '@/types/domain';
import { PlannerWizard } from './planner-wizard';
import { StudyTaskDialog } from './task-dialog';
import {
  TASK_TYPE_LABELS,
  type ChapterOption,
  type CreateStudyPlanPayload,
  type ExaminationOption,
  type StudyPlanDetailView,
  type StudyPlanItem,
  type StudyTaskItem,
  type SubjectOption,
  type TopicOption,
} from './types';

type PlannerTab = 'today' | 'calendar' | 'roadmap' | 'timeline';

export function PlannerWorkspace() {
  const { language } = useUIPreferences();
  const isBn = language === 'bn';
  const { getLabel, reloadLabels } = useEducationLabels();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wizardError, setWizardError] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [chapters, setChapters] = useState<ChapterOption[]>([]);
  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [examinations, setExaminations] = useState<ExaminationOption[]>([]);
  const [plans, setPlans] = useState<StudyPlanItem[]>([]);
  const [activeDetail, setActiveDetail] = useState<StudyPlanDetailView | null>(null);

  const [showWizard, setShowWizard] = useState(false);
  const [activeTab, setActiveTab] = useState<PlannerTab>('today');
  const [statusFilter, setStatusFilter] = useState<'all' | StudyTaskStatus>('all');

  // Task dialog
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<StudyTaskItem | null>(null);

  // Quick Recalculate fields
  const [recalcTargetDate, setRecalcTargetDate] = useState('');
  const [recalcDailyMinutes, setRecalcDailyMinutes] = useState('120');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [currRes, plansRes] = await Promise.all([
        fetch('/api/v1/curriculum?limit=120', { credentials: 'include' }),
        fetch('/api/v1/study-plans', { credentials: 'include' }),
      ]);

      if (plansRes.status === 401) {
        setLoadError('Please sign in to create and manage personalized study plans.');
        setLoading(false);
        return;
      }

      if (currRes.ok) {
        const cJson = await currRes.json();
        if (cJson.success) {
          setSubjects(cJson.data.subjects ?? []);
          setChapters(cJson.data.chapters ?? []);
          setTopics(cJson.data.topics ?? []);
          setExaminations(cJson.data.examinations ?? []);
        }
      }

      if (!plansRes.ok) {
        setLoadError('Unable to load your study plans. Please retry.');
      } else {
        const pJson = await plansRes.json();
        if (pJson.success) {
          const loadedPlans: StudyPlanItem[] = pJson.data.plans ?? [];
          const detail: StudyPlanDetailView | null = pJson.data.activePlanDetail ?? null;
          setPlans(loadedPlans);
          setActiveDetail(detail);
          if (detail) {
            setRecalcTargetDate(detail.plan.targetDate.slice(0, 10));
            setRecalcDailyMinutes(String(detail.plan.dailyStudyMinutes));
            setShowWizard(false);
          } else {
            setShowWizard(true);
          }
        }
      }
    } catch {
      setLoadError('Network error while loading Study Planner workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
    void reloadLabels();
  }, [loadWorkspace, reloadLabels]);

  async function selectPlan(planId: string) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/study-plans/${planId}`, { credentials: 'include' });
      const json = await res.json();
      if (res.ok && json.success) {
        setActiveDetail(json.data);
        setRecalcTargetDate(json.data.plan.targetDate.slice(0, 10));
        setRecalcDailyMinutes(String(json.data.plan.dailyStudyMinutes));
      } else {
        notify.error(json?.error?.message ?? 'Could not switch study plan.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function refreshActivePlan() {
    if (!activeDetail) {
      await loadWorkspace();
      return;
    }
    const res = await fetch(`/api/v1/study-plans/${activeDetail.plan.id}`, {
      credentials: 'include',
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success) {
        setActiveDetail(json.data);
      }
    }
  }

  async function handleCreatePlan(payload: CreateStudyPlanPayload) {
    setSubmitting(true);
    setWizardError(null);
    try {
      const res = await fetch('/api/v1/study-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const msg = json?.error?.message ?? 'Unable to generate study plan.';
        setWizardError(msg);
        notify.error(msg);
        return;
      }

      const createdDetail: StudyPlanDetailView = json.data;
      setActiveDetail(createdDetail);
      setPlans((prev) => [createdDetail.plan, ...prev]);
      setRecalcTargetDate(createdDetail.plan.targetDate.slice(0, 10));
      setRecalcDailyMinutes(String(createdDetail.plan.dailyStudyMinutes));
      setShowWizard(false);
      notify.success('Generated your personalized study roadmap!');
    } catch {
      setWizardError('Network error while creating study plan.');
      notify.error('Network error while creating study plan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePlanAction(
    action: 'recalculate' | 'reschedule_missed',
    extra?: Record<string, unknown>,
  ) {
    if (!activeDetail) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/study-plans/${activeDetail.plan.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action,
          language,
          ...extra,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        notify.error(json?.error?.message ?? 'Unable to update schedule.');
        return;
      }
      setActiveDetail(json.data);
      notify.success(
        action === 'reschedule_missed'
          ? 'Rescheduled overdue & skipped tasks cleanly!'
          : 'Recalculated schedule preserving completed tasks!',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeletePlan(planId: string) {
    const res = await fetch(`/api/v1/study-plans/${planId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      notify.error('Could not delete study plan.');
      return;
    }
    notify.success('Deleted study plan.');
    await loadWorkspace();
  }

  async function handleQuickTaskStatus(task: StudyTaskItem, status: StudyTaskStatus) {
    const res = await fetch(`/api/v1/study-tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      notify.error('Could not update task status.');
      return;
    }
    notify.success(`Marked "${task.title}" as ${status}.`);
    await refreshActivePlan();
  }

  async function handleDeleteTask(taskId: string) {
    const res = await fetch(`/api/v1/study-tasks/${taskId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      notify.error('Could not delete study task.');
      return;
    }
    notify.success('Study task removed.');
    await refreshActivePlan();
  }

  const todayKey = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const dashboardStats = useMemo(() => {
    if (!activeDetail) {
      return { todayTasks: 0, todayMinutes: 0, overdueCount: 0, daysRemaining: 0 };
    }
    const tasks = activeDetail.tasks;
    const todayPending = tasks.filter(
      (t) => t.scheduledDateKey === todayKey && t.status !== 'completed',
    );
    const overdueCount = tasks.filter(
      (t) =>
        t.status === 'skipped' ||
        ((t.status === 'pending' || t.status === 'rescheduled') && t.scheduledDateKey < todayKey),
    ).length;

    const targetMs = new Date(activeDetail.plan.targetDate).getTime();
    const daysRemaining = Math.max(0, Math.ceil((targetMs - Date.now()) / (24 * 60 * 60 * 1000)));

    return {
      todayTasks: todayPending.length,
      todayMinutes: todayPending.reduce((sum, t) => sum + t.durationMinutes, 0),
      overdueCount,
      daysRemaining,
    };
  }, [activeDetail, todayKey]);

  const filteredTasks = useMemo(() => {
    if (!activeDetail) return [];
    if (statusFilter === 'all') return activeDetail.tasks;
    return activeDetail.tasks.filter((t) => t.status === statusFilter);
  }, [activeDetail, statusFilter]);

  if (loading) {
    return (
      <PageLoadingState
        title={isBn ? 'স্টাডি প্ল্যানার লোড হচ্ছে...' : 'Loading Study Planner Workspace...'}
      />
    );
  }

  if (loadError && !activeDetail) {
    return (
      <PageErrorState
        title="Unable to load Study Planner"
        message={loadError}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Studio Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
            <CalendarDays className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">
                {isBn ? 'স্টাডি প্ল্যানার ও রোডম্যাপ' : 'Study Planner & Adaptive Roadmap'}
              </h1>
              <Badge variant="accent">FR-PLAN</Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              {isBn
                ? 'সময়-বাজেট ভিত্তিক রোডম্যাপ, ব্যস্ততা ব্যবস্থাপনা ও স্মার্ট রিসিডিউলিং।'
                : 'Deterministic daily time budgeting, commitments tracking, and smart task rescheduling.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {plans.length > 0 && activeDetail ? (
            <Select
              value={activeDetail.plan.id}
              onValueChange={(id) => void selectPlan(id)}
            >
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {plans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title} ({p.completionPercent}%)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <Button
            variant={showWizard ? 'secondary' : 'default'}
            onClick={() => {
              setWizardError(null);
              setShowWizard((prev) => !prev);
            }}
          >
            <Plus className="size-4" />
            <span>{showWizard ? 'Close Wizard' : 'New Plan Wizard'}</span>
          </Button>
        </div>
      </div>

      {showWizard ? (
        <PlannerWizard
          isBn={isBn}
          getLabel={getLabel}
          subjects={subjects}
          chapters={chapters}
          topics={topics}
          examinations={examinations}
          submitting={submitting}
          errorMessage={wizardError}
          onSubmitPlan={handleCreatePlan}
          onCancel={activeDetail ? () => setShowWizard(false) : undefined}
        />
      ) : !activeDetail ? (
        <PageEmptyState
          title="No study plans created yet"
          description="Launch the 5-step Guided Study Plan Wizard to generate a personalized preparation roadmap."
          actionLabel="Start 5-Step Wizard"
          onAction={() => setShowWizard(true)}
        />
      ) : (
        <div className="space-y-6">
          {/* Missed / Overdue Tasks Smart Reschedule Alert */}
          {dashboardStats.overdueCount > 0 ? (
            <InlineAlert
              variant="warning"
              title={`${dashboardStats.overdueCount} missed or overdue task(s) need attention`}
              description="Re-balance skipped or overdue sessions cleanly across your remaining available study days without overwriting completed work."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => void handlePlanAction('reschedule_missed')}
                >
                  <RefreshCw className="size-3.5" />
                  <span>Smart Reschedule Remaining Tasks</span>
                </Button>
              }
            />
          ) : null}

          {/* 4 Summary Metric Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between text-xs uppercase">
                  <span>Today&apos;s Focus</span>
                  <Clock className="size-4 text-[var(--muted-foreground)]" />
                </CardDescription>
                <CardTitle className="text-2xl">
                  {dashboardStats.todayTasks} tasks ({dashboardStats.todayMinutes}m)
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between text-xs uppercase">
                  <span>Countdown</span>
                  <Calendar className="size-4 text-[var(--muted-foreground)]" />
                </CardDescription>
                <CardTitle className="text-2xl">{dashboardStats.daysRemaining} days left</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between text-xs uppercase">
                  <span>Completion</span>
                  <CheckCircle2 className="size-4 text-[var(--muted-foreground)]" />
                </CardDescription>
                <CardTitle className="text-2xl">
                  {activeDetail.plan.completionPercent}%
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Progress value={activeDetail.plan.completionPercent} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between text-xs uppercase">
                  <span>Capacity Load</span>
                  <AlertTriangle className="size-4 text-[var(--muted-foreground)]" />
                </CardDescription>
                <CardTitle
                  className={cn(
                    'text-2xl',
                    activeDetail.feasibility.isFeasible ? 'text-emerald-600' : 'text-amber-600',
                  )}
                >
                  {activeDetail.feasibility.utilizationPercent}%
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          {!activeDetail.feasibility.isFeasible && activeDetail.feasibility.warningMessage ? (
            <InlineAlert
              variant="warning"
              title="Capacity Exceeded"
              description={activeDetail.feasibility.warningMessage}
            />
          ) : null}

          {/* Tabbed Workspace */}
          <Tabs
            defaultValue="today"
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as PlannerTab)}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TabsList>
                <TabsTrigger value="today">
                  <ListTodo className="mr-1.5 size-3.5" />
                  Today &amp; Tasks
                </TabsTrigger>
                <TabsTrigger value="calendar">
                  <Calendar className="mr-1.5 size-3.5" />
                  Weekly Calendar
                </TabsTrigger>
                <TabsTrigger value="roadmap">
                  <MapPin className="mr-1.5 size-3.5" />
                  Subject Roadmap
                </TabsTrigger>
                <TabsTrigger value="timeline">
                  <Sparkles className="mr-1.5 size-3.5" />
                  Timeline &amp; Controls
                </TabsTrigger>
              </TabsList>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingTask(null);
                    setTaskDialogOpen(true);
                  }}
                >
                  <Plus className="size-3.5" />
                  <span>Add Task</span>
                </Button>

                <ConfirmDialog
                  trigger={
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:bg-red-500/10 hover:text-red-700"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete Plan</span>
                    </Button>
                  }
                  title="Delete study plan?"
                  description={`Permanently remove "${activeDetail.plan.title}" and all scheduled tasks inside it?`}
                  confirmLabel="Delete Plan"
                  destructive
                  onConfirm={() => handleDeletePlan(activeDetail.plan.id)}
                />
              </div>
            </div>

            {/* TODAY & TASKS TAB */}
            <TabsContent value="today" className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as 'all' | StudyTaskStatus)}
                >
                  <SelectTrigger className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      All Tasks ({activeDetail.tasks.length})
                    </SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="rescheduled">Rescheduled</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="skipped">Skipped</SelectItem>
                  </SelectContent>
                </Select>

                <Button
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => void handlePlanAction('reschedule_missed')}
                >
                  <RefreshCw className="size-3.5" />
                  <span>Reschedule Remaining</span>
                </Button>
              </div>

              <div className="space-y-2.5">
                {filteredTasks.map((task) => {
                  const typeLabel = TASK_TYPE_LABELS[task.taskType]?.en ?? task.taskType;
                  const isCompleted = task.status === 'completed';
                  return (
                    <Card
                      key={task.id}
                      className={cn(
                        'transition-colors',
                        isCompleted && 'opacity-75',
                      )}
                    >
                      <CardContent className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px]">
                              {task.scheduledDateKey}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {typeLabel}
                            </Badge>
                            <Badge
                              variant={
                                isCompleted
                                  ? 'default'
                                  : task.status === 'skipped'
                                    ? 'destructive'
                                    : 'outline'
                              }
                              className="text-[10px] capitalize"
                            >
                              {task.status}
                            </Badge>
                            <span className="text-xs text-[var(--muted-foreground)]">
                              · {task.durationMinutes} mins
                            </span>
                          </div>
                          <div
                            className={cn(
                              'text-sm font-semibold',
                              isCompleted && 'line-through',
                            )}
                          >
                            {task.title}
                          </div>
                          {task.description ? (
                            <p className="text-xs text-[var(--muted-foreground)]">
                              {task.description}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            size="sm"
                            variant={isCompleted ? 'secondary' : 'outline'}
                            onClick={() =>
                              void handleQuickTaskStatus(
                                task,
                                isCompleted ? 'pending' : 'completed',
                              )
                            }
                          >
                            <CheckCircle2 className="size-3.5" />
                            <span>{isCompleted ? 'Reopen' : 'Complete'}</span>
                          </Button>

                          {!isCompleted && task.status !== 'skipped' ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Skip Task"
                              onClick={() => void handleQuickTaskStatus(task, 'skipped')}
                            >
                              <SkipForward className="size-4" />
                            </Button>
                          ) : null}

                          <Button
                            size="icon"
                            variant="ghost"
                            title="Edit Task"
                            onClick={() => {
                              setEditingTask(task);
                              setTaskDialogOpen(true);
                            }}
                          >
                            <Edit3 className="size-4" />
                          </Button>

                          <ConfirmDialog
                            trigger={
                              <Button
                                size="icon"
                                variant="ghost"
                                title="Delete Task"
                                className="text-red-600 hover:bg-red-500/10 hover:text-red-700"
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            }
                            title="Delete study task?"
                            description={`Remove "${task.title}" from this study plan?`}
                            confirmLabel="Delete Task"
                            destructive
                            onConfirm={() => handleDeleteTask(task.id)}
                          />
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </TabsContent>

            {/* WEEKLY CALENDAR TAB */}
            <TabsContent value="calendar" className="mt-4">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {activeDetail.calendarByDate.map((bucket) => {
                  const pct =
                    bucket.dailyCapacityMinutes > 0
                      ? Math.min(
                          100,
                          Math.round((bucket.totalMinutes / bucket.dailyCapacityMinutes) * 100),
                        )
                      : 100;
                  return (
                    <Card key={bucket.dateKey}>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm">{bucket.dateKey}</CardTitle>
                          <Badge variant="outline">
                            {bucket.totalMinutes} / {bucket.dailyCapacityMinutes}m
                          </Badge>
                        </div>
                        <Progress value={pct} />
                      </CardHeader>
                      <CardContent className="space-y-1.5 pt-2">
                        {bucket.tasks.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs"
                          >
                            <span
                              className={cn(
                                'truncate pr-2 font-medium',
                                t.status === 'completed' && 'line-through opacity-60',
                              )}
                            >
                              {t.title}
                            </span>
                            <span className="shrink-0 text-[11px] text-[var(--muted-foreground)]">
                              {t.durationMinutes}m
                            </span>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </TabsContent>

            {/* SUBJECT ROADMAP TAB */}
            <TabsContent value="roadmap" className="mt-4 space-y-4">
              {activeDetail.plan.aiSummary ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Sparkles className="size-4 text-[var(--primary)]" />
                      <span>AI Study Advisor Summary</span>
                    </CardTitle>
                    <CardDescription>{activeDetail.plan.aiSummary}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {activeDetail.studyTips.map((tip, i) => (
                      <div key={i} className="rounded-lg bg-[var(--muted)]/40 px-3 py-2">
                        {tip}
                      </div>
                    ))}
                    <p className="pt-1 text-[11px] text-[var(--muted-foreground)]">
                      {activeDetail.feasibility.weightingPolicyNote}
                    </p>
                  </CardContent>
                </Card>
              ) : null}

              <div className="grid gap-4 md:grid-cols-2">
                {activeDetail.weeklyMilestones.map((m) => (
                  <Card key={m.weekNumber}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <Badge variant="accent">Week {m.weekNumber}</Badge>
                        <span className="text-xs text-[var(--muted-foreground)]">
                          {m.startDateKey} → {m.endDateKey}
                        </span>
                      </div>
                      <CardTitle className="text-base">{m.title}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs text-[var(--muted-foreground)]">
                      <div>
                        {m.taskCount} tasks · {Math.round(m.plannedMinutes / 60)}h (
                        {m.plannedMinutes} mins)
                      </div>
                      {m.focusSubjectNames.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {m.focusSubjectNames.map((name) => (
                            <Badge key={name} variant="outline" className="text-[10px]">
                              {name}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </TabsContent>

            {/* TIMELINE & CONTROLS TAB */}
            <TabsContent value="timeline" className="mt-4 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Recalculate Schedule (Preserves Completed History)
                  </CardTitle>
                  <CardDescription>
                    Adjust target examination date or daily study minutes cleanly.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-3">
                  <Input
                    type="date"
                    value={recalcTargetDate}
                    onChange={(e) => setRecalcTargetDate(e.target.value)}
                  />
                  <Input
                    type="number"
                    min={15}
                    max={720}
                    value={recalcDailyMinutes}
                    onChange={(e) => setRecalcDailyMinutes(e.target.value)}
                  />
                  <Button
                    disabled={submitting}
                    onClick={() =>
                      void handlePlanAction('recalculate', {
                        targetDate: recalcTargetDate,
                        dailyStudyMinutes: Number(recalcDailyMinutes) || 120,
                      })
                    }
                  >
                    <RefreshCw className="size-4" />
                    <span>Recalculate Roadmap</span>
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Chronological Commitments &amp; Goals</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div>
                    <strong>Goal Mode:</strong>{' '}
                    {activeDetail.plan.goalType?.replace(/_/g, ' ') ?? 'standard exam'} ·{' '}
                    <strong>Revision Style:</strong>{' '}
                    {activeDetail.plan.revisionPreference ?? 'balanced'}
                  </div>
                  {(activeDetail.plan.commitments?.length ?? 0) === 0 ? (
                    <p className="text-[var(--muted-foreground)]">
                      No blocked commitments recorded on this study plan.
                    </p>
                  ) : (
                    activeDetail.plan.commitments?.map((c, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2"
                      >
                        <span>
                          <strong>{c.dateKey}</strong> — {c.label || 'Blocked Commitment'}
                        </span>
                        <Badge variant="outline">-{c.blockedMinutes} mins</Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      )}

      {activeDetail ? (
        <StudyTaskDialog
          open={taskDialogOpen}
          onOpenChange={setTaskDialogOpen}
          planId={activeDetail.plan.id}
          editingTask={editingTask}
          onSaved={refreshActivePlan}
        />
      ) : null}
    </div>
  );
}
