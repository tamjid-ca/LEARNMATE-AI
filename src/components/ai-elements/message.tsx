'use client';

import {
  Check,
  Copy,
  Flag,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SourcesPanel } from './sources';
import { ToolActivityList } from './tool';
import type { AIMessageView } from './types';

export function AIMessageItem({
  message,
  isStreaming = false,
  canRegenerate = false,
  isCopied = false,
  isBn = false,
  onCopy,
  onRegenerate,
  onFeedback,
}: {
  message: AIMessageView;
  isStreaming?: boolean;
  canRegenerate?: boolean;
  isCopied?: boolean;
  isBn?: boolean;
  onCopy?: (content: string, id: string) => void;
  onRegenerate?: () => void;
  onFeedback?: (id: string, rating: 'helpful' | 'unhelpful' | 'flagged') => void;
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[var(--primary)] px-4 py-3 text-sm leading-relaxed text-[var(--primary-foreground)] shadow-xs sm:max-w-[75%]">
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/12 text-[var(--primary)]">
        <Sparkles className="size-4" />
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[var(--foreground)]">LearnMate AI</span>
          {message.modelId ? (
            <Badge variant="outline" className="font-mono text-[10px]">
              {message.modelId}
            </Badge>
          ) : null}
          {message.isDocumentGrounded ? (
            <Badge variant="accent" className="text-[10px]">
              {isBn ? 'নোট সংযুক্ত' : 'Doc Grounded'}
            </Badge>
          ) : null}
        </div>

        <ToolActivityList activities={message.toolActivitySummary} isBn={isBn} />

        <div className="rounded-2xl border border-[var(--border)]/70 bg-[var(--card)] px-4 py-3.5 shadow-2xs">
          <MarkdownRenderer
            content={message.content}
            citations={message.sourceReferences}
          />
          {isStreaming ? (
            <span
              className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-xs bg-[var(--primary)] align-middle"
              aria-label="Streaming response"
            />
          ) : null}
        </div>

        <SourcesPanel sources={message.sourceReferences} isBn={isBn} />

        {!isStreaming ? (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {onCopy ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)]"
                onClick={() => onCopy(message.content, message.id)}
              >
                {isCopied ? (
                  <Check className="size-3.5 text-emerald-500" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                <span>{isCopied ? (isBn ? 'কপি' : 'Copied') : isBn ? 'কপি' : 'Copy'}</span>
              </Button>
            ) : null}

            {canRegenerate && onRegenerate ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)]"
                onClick={onRegenerate}
              >
                <RotateCcw className="size-3.5" />
                <span>{isBn ? 'পুনরায় উত্তর' : 'Regenerate'}</span>
              </Button>
            ) : null}

            {onFeedback ? (
              <>
                <Button
                  variant={message.feedbackRating === 'helpful' ? 'secondary' : 'ghost'}
                  size="icon"
                  className="size-7 text-[var(--muted-foreground)]"
                  title="Helpful"
                  aria-label="Mark response helpful"
                  onClick={() => onFeedback(message.id, 'helpful')}
                >
                  <ThumbsUp className="size-3.5" />
                </Button>
                <Button
                  variant={message.feedbackRating === 'unhelpful' ? 'secondary' : 'ghost'}
                  size="icon"
                  className="size-7 text-[var(--muted-foreground)]"
                  title="Needs improvement"
                  aria-label="Mark response unhelpful"
                  onClick={() => onFeedback(message.id, 'unhelpful')}
                >
                  <ThumbsDown className="size-3.5" />
                </Button>
                <Button
                  variant={message.feedbackRating === 'flagged' ? 'destructive' : 'ghost'}
                  size="icon"
                  className="size-7 text-[var(--muted-foreground)]"
                  title="Flag accuracy issue"
                  aria-label="Flag response"
                  onClick={() => onFeedback(message.id, 'flagged')}
                >
                  <Flag className="size-3.5" />
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
