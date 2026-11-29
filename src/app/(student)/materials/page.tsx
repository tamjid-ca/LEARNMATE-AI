'use client';

import React, { Suspense } from 'react';
import { MaterialsWorkspace } from '@/components/materials/materials-workspace';
import { PageLoadingState } from '@/components/shared/page-states';

export default function StudentLearningMaterialsPage() {
  return (
    <Suspense fallback={<PageLoadingState title="Loading Study Materials Studio..." />}>
      <MaterialsWorkspace />
    </Suspense>
  );
}
