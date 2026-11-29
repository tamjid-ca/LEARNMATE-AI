'use client';

import React, { Suspense } from 'react';
import { DocumentsWorkspace } from '@/components/documents/documents-workspace';
import { PageLoadingState } from '@/components/shared/page-states';

export default function StudentDocumentsPage() {
  return (
    <Suspense fallback={<PageLoadingState title="Loading Documents & RAG Studio..." />}>
      <DocumentsWorkspace />
    </Suspense>
  );
}
