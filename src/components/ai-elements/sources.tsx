'use client';

import { BookOpen, ExternalLink, FileText, Globe, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import type { AICitationSource } from './types';

function renderSourceIcon(type?: AICitationSource['sourceType']) {
  switch (type) {
    case 'web_inspected':
    case 'web_search':
      return <Globe className="size-3.5 text-sky-500" />;
    case 'document':
      return <FileText className="size-3.5 text-emerald-500" />;
    case 'curriculum':
    default:
      return <BookOpen className="size-3.5 text-[var(--primary)]" />;
  }
}

export function SourcesPanel({
  sources,
  isBn = false,
}: {
  sources: readonly AICitationSource[];
  isBn?: boolean;
}) {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 gap-1.5 rounded-full px-2.5 text-xs">
            <Layers className="size-3.5 text-[var(--primary)]" />
            <span>
              {isBn ? `তথ্যসূত্র (${sources.length})` : `Sources (${sources.length})`}
            </span>
          </Button>
        </SheetTrigger>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{isBn ? 'যাচাইকৃত তথ্যসূত্র' : 'Verified Citations & Sources'}</SheetTitle>
            <SheetDescription>
              {isBn
                ? 'এই উত্তরের সাথে সংযুক্ত পাঠ্যক্রম, আপলোডকৃত নোট এবং ওয়েব উৎস।'
                : 'Curriculum syllabi, uploaded document excerpts, and inspected public webpages grounded in this response.'}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-3 px-4 pb-6">
            {sources.map((src, idx) => {
              const safeUrl =
                src.url && /^https?:\/\//i.test(src.url.trim()) ? src.url.trim() : undefined;
              const num = src.id ?? String(idx + 1);
              return (
                <div key={`${num}-${src.title}`} className="space-y-2 rounded-xl border p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/15 text-[11px] font-semibold text-[var(--primary)]">
                        {num}
                      </span>
                      {renderSourceIcon(src.sourceType)}
                      <span className="text-sm font-semibold text-[var(--foreground)]">
                        {src.title}
                      </span>
                    </div>
                    {src.retrievalStatus ? (
                      <Badge
                        variant={src.retrievalStatus === 'verified' ? 'accent' : 'secondary'}
                        className="shrink-0 text-[10px]"
                      >
                        {src.retrievalStatus}
                      </Badge>
                    ) : null}
                  </div>

                  {src.publisher || src.locator ? (
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {[src.publisher, src.locator].filter(Boolean).join(' · ')}
                    </p>
                  ) : null}

                  {src.excerpt ? (
                    <p className="rounded-lg bg-[var(--muted)]/50 p-2.5 text-xs leading-relaxed text-[var(--muted-foreground)]">
                      {src.excerpt}
                    </p>
                  ) : null}

                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--primary)] hover:underline"
                    >
                      <span className="truncate max-w-xs">{safeUrl}</span>
                      <ExternalLink className="size-3 shrink-0" />
                    </a>
                  ) : null}
                </div>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>

      {sources.slice(0, 3).map((src, idx) => (
        <span
          key={`chip-${idx}`}
          className="inline-flex max-w-44 items-center gap-1 truncate rounded-full border border-[var(--border)] bg-[var(--muted)]/40 px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]"
          title={src.title}
        >
          {renderSourceIcon(src.sourceType)}
          <span className="truncate">
            [{src.id ?? idx + 1}] {src.publisher || src.title}
          </span>
        </span>
      ))}
    </div>
  );
}
