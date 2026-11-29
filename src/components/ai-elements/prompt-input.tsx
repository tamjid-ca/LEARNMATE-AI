'use client';

import { FileText, Globe, Loader2, Send, Square } from 'lucide-react';
import { TUTOR_STYLE_OPTIONS } from '@/config/learning-materials-catalog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export function AIPromptInput({
  value,
  onChange,
  onSubmit,
  onStop,
  sending = false,
  disabled = false,
  enableWebSearch,
  onToggleWebSearch,
  useUploadedDocs,
  onToggleUploadedDocs,
  hasAttachedDoc = false,
  responseStyle,
  onChangeResponseStyle,
  activeModelLabel,
  isBn = false,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  sending?: boolean;
  disabled?: boolean;
  enableWebSearch: boolean;
  onToggleWebSearch: () => void;
  useUploadedDocs: boolean;
  onToggleUploadedDocs: () => void;
  hasAttachedDoc?: boolean;
  responseStyle: string;
  onChangeResponseStyle: (style: string) => void;
  activeModelLabel?: string;
  isBn?: boolean;
}) {
  return (
    <div className="border-t border-[var(--border)] bg-[var(--card)]/90 px-4 py-3 backdrop-blur-sm sm:px-6">
      <div className="mx-auto max-w-3xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={enableWebSearch ? 'default' : 'outline'}
              className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
              onClick={onToggleWebSearch}
              disabled={sending}
            >
              <Globe className="size-3.5" />
              <span>{isBn ? 'ওয়েব সার্চ' : 'Web Search'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={useUploadedDocs && hasAttachedDoc ? 'secondary' : 'outline'}
              className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
              onClick={onToggleUploadedDocs}
              disabled={sending}
            >
              <FileText className="size-3.5" />
              <span>
                {isBn
                  ? hasAttachedDoc
                    ? 'ডকুমেন্ট চালু'
                    : 'আমার নোট'
                  : hasAttachedDoc
                    ? 'Doc Grounding On'
                    : 'Use Docs'}
              </span>
            </Button>

            <select
              aria-label="Tutor response style"
              value={responseStyle}
              disabled={sending}
              onChange={(e) => onChangeResponseStyle(e.target.value)}
              className="h-7 rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
            >
              {TUTOR_STYLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {isBn ? opt.labelBn : opt.labelEn}
                </option>
              ))}
            </select>
          </div>

          {activeModelLabel ? (
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
              {activeModelLabel}
            </span>
          ) : null}
        </div>

        <div className="flex items-end gap-2">
          <Textarea
            value={value}
            disabled={disabled || sending}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!sending && value.trim()) {
                  onSubmit();
                }
              }
            }}
            rows={2}
            placeholder={
              isBn
                ? 'আপনার পাঠ্যবিষয়, সমীকরণ বা কনসেপ্ট নিয়ে প্রশ্ন লিখুন... (Enter পাঠাতে, Shift+Enter নতুন লাইন)'
                : 'Ask your AI Tutor about formulas, derivations, or concepts... (Enter to send, Shift+Enter for newline)'
            }
            className="min-h-[52px] max-h-40 flex-1 resize-none rounded-xl"
          />

          {sending && onStop ? (
            <Button
              type="button"
              variant="destructive"
              size="icon"
              className="size-11 shrink-0 rounded-xl"
              onClick={onStop}
              title={isBn ? 'উত্তর থামান' : 'Stop generating'}
              aria-label="Stop generating"
            >
              <Square className="size-4 fill-current" />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              className="size-11 shrink-0 rounded-xl"
              disabled={disabled || sending || !value.trim()}
              onClick={onSubmit}
              title={isBn ? 'পাঠান' : 'Send message'}
              aria-label="Send message"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
