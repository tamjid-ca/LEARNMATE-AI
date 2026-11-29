import { Suspense } from 'react';
import { PageLoadingState } from '@/components/shared/page-states';
import { TutorWorkspace } from '@/components/tutor/tutor-workspace';

export default function StudentAITutorPage() {
  return (
    <Suspense fallback={<PageLoadingState title="Loading AI Subject Tutor..." />}>
      <TutorWorkspace />
    </Suspense>
  );
}
