'use client';

import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  SkipForward,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { AIToolActivity } from './types';

function renderStatusIcon(status: AIToolActivity['status']) {
  switch (status) {
    case 'completed':
      return <CheckCircle2 className="size-3.5 text-emerald-500" />;
    case 'skipped':
      return <SkipForward className="size-3.5 text-amber-500" />;
    case 'error':
      return <AlertCircle className="size-3.5 text-red-500" />;
  }
}

export function ToolActivityList({
  activities,
  isBn = false,
}: {
  activities?: readonly AIToolActivity[];
  isBn?: boolean;
}) {
  const [open, setOpen] = useState(false);

  if (!activities || activities.length === 0) return null;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-xl border border-[var(--border)]/80 bg-[var(--muted)]/35 px-3 py-2"
    >
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="size-3.5 text-[var(--primary)]" />
          <span>
            {isBn
              ? `এআই টুল ও গবেষণা ধাপ (${activities.length})`
              : `Agent steps & verification (${activities.length})`}
          </span>
        </span>
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
      </CollapsibleTrigger>

      <CollapsibleContent className="mt-2 space-y-1.5 border-t border-[var(--border)]/60 pt-2">
        {activities.map((item, idx) => (
          <div
            key={`${item.toolName}-${idx}`}
            className="flex items-start justify-between gap-3 rounded-lg bg-[var(--background)]/70 px-2.5 py-2 text-xs"
          >
            <div className="flex items-start gap-2">
              <div className="mt-0.5 shrink-0">{renderStatusIcon(item.status)}</div>
              <div className="space-y-0.5">
                <p className="font-medium text-[var(--foreground)]">{item.phaseLabel}</p>
                <p className="text-[11px] text-[var(--muted-foreground)]">{item.summary}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {typeof item.sourcesCount === 'number' && item.sourcesCount > 0 ? (
                <Badge variant="outline" className="text-[10px]">
                  {item.sourcesCount} src
                </Badge>
              ) : null}
              {typeof item.durationMs === 'number' ? (
                <span className="text-[10px] text-[var(--muted-foreground)]">
                  {item.durationMs}ms
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
