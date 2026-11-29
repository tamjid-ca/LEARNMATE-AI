'use client';

import { Badge } from '@/components/ui/badge';
import type { AIModelOption } from './types';

export function AIModelSelector({
  models,
  value,
  onChange,
  disabled = false,
  allowOverride = true,
  isBn = false,
}: {
  models: readonly AIModelOption[];
  value?: string;
  onChange: (modelId: string | undefined) => void;
  disabled?: boolean;
  allowOverride?: boolean;
  isBn?: boolean;
}) {
  const selected = models.find((m) => m.modelId === value);

  return (
    <div className="space-y-2">
      <select
        aria-label="Preferred AI model"
        value={value ?? ''}
        disabled={disabled || !allowOverride}
        onChange={(e) => onChange(e.target.value ? e.target.value : undefined)}
        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-60"
      >
        <option value="">
          {isBn ? 'ডিফল্ট (অ্যাডমিন রাউটিং)' : 'Auto (Admin Capability Router)'}
        </option>
        {models.map((m) => (
          <option key={m.modelId} value={m.modelId}>
            {m.label} ({m.provider} · {m.tier})
          </option>
        ))}
      </select>

      {selected ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
          <Badge variant="outline" className="text-[10px]">
            {selected.tier}
          </Badge>
          {selected.supportsTools ? (
            <Badge variant="accent" className="text-[10px]">
              Tools
            </Badge>
          ) : null}
          {selected.supportsStructuredOutput ? (
            <Badge variant="secondary" className="text-[10px]">
              JSON
            </Badge>
          ) : null}
          <span className="truncate">{selected.description}</span>
        </div>
      ) : null}
    </div>
  );
}
