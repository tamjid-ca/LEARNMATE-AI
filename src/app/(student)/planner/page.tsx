'use client';

import React, { Suspense } from 'react';
import { PlannerWorkspace } from '@/components/planner/planner-workspace';
import { PageLoadingState } from '@/components/shared/page-states';

export default function StudentStudyPlannerPage() {
  return (
    <Suspense fallback={<PageLoadingState title="Loading Study Planner Workspace..." />}>
      <PlannerWorkspace />
    </Suspense>
  );
}
