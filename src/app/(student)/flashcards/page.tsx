'use client';

import React, { Suspense } from 'react';
import { FlashcardsWorkspace } from '@/components/flashcards/flashcards-workspace';
import { PageLoadingState } from '@/components/shared/page-states';

export default function StudentFlashcardsPage() {
  return (
    <Suspense fallback={<PageLoadingState title="Loading Flashcards Studio..." />}>
      <FlashcardsWorkspace />
    </Suspense>
  );
}
