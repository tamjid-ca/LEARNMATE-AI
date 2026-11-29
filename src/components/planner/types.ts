import type {
  ExplanationDepth,
  StudyPlanStatus,
  StudyTaskStatus,
  StudyTaskType,
  SupportedLanguage,
} from '@/types/domain';

export type StudyPlanGoalType = 'standard_exam' | 'custom_exam' | 'personal_goal';
export type StudyRevisionPreference = 'light' | 'balanced' | 'intensive';

export interface SubjectOption {
  id: string;
  code: string;
  name: string;
  nameBn?: string;
}

export interface ChapterOption {
  id: string;
  subjectId: string;
  chapterNumber?: number;
  title: string;
  titleBn?: string;
}

export interface TopicOption {
  id: string;
  subjectId: string;
  chapterId: string;
  estimatedMinutes?: number;
  title: string;
}

export interface ExaminationOption {
  id: string;
  code: string;
  name: string;
  examDate?: string | null;
  scope?: 'global' | 'custom';
  subjectIds?: string[];
}

export interface StudyPlanCommitmentItem {
  dateKey: string;
  blockedMinutes: number;
  label?: string;
}

export interface WeeklyMilestoneItem {
  weekNumber: number;
  startDateKey: string;
  endDateKey: string;
  title: string;
  focusSubjectNames: string[];
  plannedMinutes: number;
  taskCount: number;
}

export interface StudyPlanItem {
  id: string;
  title: string;
  goalType?: StudyPlanGoalType;
  targetExaminationId?: string;
  targetDate: string;
  startDate: string;
  subjectIds: string[];
  chapterIds?: string[];
  dailyStudyMinutes: number;
  dailySessionCount?: number;
  revisionPreference?: StudyRevisionPreference;
  availableDaysOfWeek: number[];
  commitments?: StudyPlanCommitmentItem[];
  proficiencyBySubject: Record<string, ExplanationDepth>;
  weeklyMilestones: WeeklyMilestoneItem[];
  aiSummary?: string;
  status: StudyPlanStatus;
  completionPercent: number;
}

export interface StudyTaskItem {
  id: string;
  studyPlanId: string;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  taskType: StudyTaskType;
  title: string;
  description?: string;
  scheduledDateKey: string;
  scheduledDate: string;
  durationMinutes: number;
  priorityRank: number;
  status: StudyTaskStatus;
  completedAt?: string;
  isManuallyEdited: boolean;
}

export interface CalendarDateBucket {
  dateKey: string;
  totalMinutes: number;
  dailyCapacityMinutes: number;
  tasks: StudyTaskItem[];
}

export interface ScheduleFeasibilityReport {
  isFeasible: boolean;
  availableStudyDaysCount: number;
  totalAvailableMinutes: number;
  totalPlannedMinutes: number;
  utilizationPercent: number;
  verifiedWeightTopicCount: number;
  unverifiedWeightTopicCount: number;
  weightingPolicyNote: string;
  warningMessage?: string;
}

export interface AdaptiveLearningSignals {
  weakTopicIds: string[];
  weakTopicTitles: string[];
  dueFlashcardCount: number;
  dueFlashcardTopicIds: string[];
  dueFlashcardTopicTitles: string[];
  verifiedWeightTopicCount: number;
  unverifiedWeightTopicCount: number;
  weightingDisclaimer: string;
}

export interface StudyPlanDetailView {
  plan: StudyPlanItem;
  tasks: StudyTaskItem[];
  calendarByDate: CalendarDateBucket[];
  weeklyMilestones: WeeklyMilestoneItem[];
  feasibility: ScheduleFeasibilityReport;
  adaptiveSignals: AdaptiveLearningSignals;
  studyTips: string[];
}

export interface CreateStudyPlanPayload {
  title: string;
  goalType: StudyPlanGoalType;
  targetExaminationId?: string;
  startDate: string;
  targetDate: string;
  subjectIds: string[];
  chapterIds?: string[];
  dailyStudyMinutes: number;
  dailySessionCount: number;
  revisionPreference: StudyRevisionPreference;
  availableDaysOfWeek: number[];
  commitments: StudyPlanCommitmentItem[];
  proficiencyBySubject: Record<string, ExplanationDepth>;
  enforceCapacityFeasibility: boolean;
  language: SupportedLanguage;
}

export const DAY_OPTIONS = [
  { day: 0, en: 'Sun', bn: 'রবি' },
  { day: 1, en: 'Mon', bn: 'সোম' },
  { day: 2, en: 'Tue', bn: 'মঙ্গল' },
  { day: 3, en: 'Wed', bn: 'বুধ' },
  { day: 4, en: 'Thu', bn: 'বৃহঃ' },
  { day: 5, en: 'Fri', bn: 'শুক্র' },
  { day: 6, en: 'Sat', bn: 'শনি' },
] as const;

export const TASK_TYPE_LABELS: Record<StudyTaskType, { en: string; bn: string }> = {
  learn_topic: { en: 'Learn Topic', bn: 'টপিক অধ্যয়ন' },
  revision: { en: 'Revision', bn: 'পুনরালোচনা' },
  practice_quiz: { en: 'Practice Quiz', bn: 'অনুশীলন কুইজ' },
  flashcard_review: { en: 'Flashcard Review', bn: 'ফ্ল্যাশকার্ড রিভিউ' },
  mock_exam: { en: 'Mock Exam', bn: 'মক পরীক্ষা' },
  final_revision: { en: 'Final Revision', bn: 'চূড়ান্ত রিভিশন' },
};

export function estimatePlanFeasibility(input: {
  startDate: string;
  targetDate: string;
  availableDaysOfWeek: number[];
  dailyStudyMinutes: number;
  commitments: StudyPlanCommitmentItem[];
  estimatedTopicCount: number;
  revisionPreference: StudyRevisionPreference;
}) {
  const start = new Date(`${input.startDate}T00:00:00.000Z`);
  const end = new Date(`${input.targetDate}T00:00:00.000Z`);
  const allowed = new Set(
    input.availableDaysOfWeek.length > 0 ? input.availableDaysOfWeek : [0, 1, 2, 3, 4, 5, 6],
  );
  const blockedMap = new Map<string, number>();
  for (const c of input.commitments) {
    blockedMap.set(c.dateKey, (blockedMap.get(c.dateKey) ?? 0) + c.blockedMinutes);
  }

  let studyDays = 0;
  let totalNetMinutes = 0;
  const cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard < 366) {
    if (allowed.has(cursor.getUTCDay())) {
      studyDays += 1;
      const key = cursor.toISOString().slice(0, 10);
      totalNetMinutes += Math.max(0, input.dailyStudyMinutes - (blockedMap.get(key) ?? 0));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }

  const multiplier =
    input.revisionPreference === 'intensive'
      ? 68
      : input.revisionPreference === 'light'
        ? 50
        : 58;
  const estimatedWorkloadMinutes = Math.max(105, input.estimatedTopicCount * multiplier + 105);
  const utilizationPercent =
    totalNetMinutes > 0 ? Math.round((estimatedWorkloadMinutes / totalNetMinutes) * 100) : 100;

  return {
    studyDays,
    totalNetMinutes,
    estimatedWorkloadMinutes,
    utilizationPercent,
    isFeasible: estimatedWorkloadMinutes <= totalNetMinutes,
  };
}
