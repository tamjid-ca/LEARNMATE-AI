'use client';

import { BookOpen, ExternalLink, FileText, Globe, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import type { AICitationSource } from './types';

function isSafeExternalHref(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

function getSourceTypeMeta(sourceType?: AICitationSource['sourceType']) {
  switch (sourceType) {
    case 'web_inspected':
      return { label: 'Verified Page', Icon: Globe };
    case 'web_search':
      return { label: 'Web Snippet', Icon: Globe };
    case 'document':
      return { label: 'Uploaded Doc', Icon: FileText };
    case 'curriculum':
    default:
      return { label: 'Curriculum', Icon: BookOpen };
  }
}

/**
 * Interactive inline citation pill `[1]` opening a hoverable verification card
 * with title, publisher/locator, excerpt, and safe external hyperlink.
 */
export function InlineCitation({
  index,
  source,
}: {
  index: number;
  source: AICitationSource;
}) {
  const { label, Icon } = getSourceTypeMeta(source.sourceType);
  const safeUrl = isSafeExternalHref(source.url) ? source.url!.trim() : undefined;

  return (
    <HoverCard openDelay={150} closeDelay={100}>
      <HoverCardTrigger asChild>
        <button
          type="button"
          className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-[var(--primary)]/35 bg-[var(--primary)]/12 px-1.5 align-baseline text-[11px] font-semibold text-[var(--primary)] transition-colors hover:bg-[var(--primary)]/20"
          aria-label={`Citation ${index}: ${source.title}`}
        >
          {index}
        </button>
      </HoverCardTrigger>
      <HoverCardContent className="w-80 space-y-2.5 p-3.5 text-left">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="outline" className="gap-1 text-[10px]">
            <Icon className="size-3" />
            <span>{label}</span>
          </Badge>
          {source.retrievalStatus ? (
            <Badge
              variant={source.retrievalStatus === 'verified' ? 'accent' : 'secondary'}
              className="gap-1 text-[10px]"
            >
              <ShieldCheck className="size-3" />
              <span>
                {source.retrievalStatus === 'verified'
                  ? 'Verified'
                  : source.retrievalStatus === 'snippet_only'
                    ? 'Snippet'
                    : 'Unavailable'}
              </span>
            </Badge>
          ) : null}
        </div>

        <div className="space-y-1">
          <p className="text-xs font-semibold leading-snug text-[var(--foreground)]">
            {source.title}
          </p>
          {source.publisher || source.locator ? (
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {[source.publisher, source.locator].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>

        {source.excerpt ? (
          <p className="line-clamp-3 rounded-md bg-[var(--muted)]/50 p-2 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            {source.excerpt}
          </p>
        ) : null}

        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
          >
            <span>Open source</span>
            <ExternalLink className="size-3" />
          </a>
        ) : null}
      </HoverCardContent>
    </HoverCard>
  );
}
