'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function AIChatContainer({
  sidebar,
  header,
  children,
  composer,
  className,
}: {
  sidebar?: ReactNode;
  header: ReactNode;
  children: ReactNode;
  composer: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex h-[calc(100vh-8.5rem)] min-h-[540px] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--background)] shadow-xs',
        className,
      )}
    >
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col bg-[var(--background)]">
        {header}
        {children}
        {composer}
      </div>
    </div>
  );
}
