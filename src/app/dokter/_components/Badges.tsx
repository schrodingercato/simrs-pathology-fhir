import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { AbnormalFlag, OrderPriority, OrderStatus } from '@/types/simrs';
import { cn } from '@/lib/utils';
import {
  FLAG_META,
  isCriticalFlag,
  PRIORITY_META,
  STATUS_META,
  TONE_CLASS,
  type Tone,
} from '../_lib/format';

const BASE =
  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap';

export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return <span className={cn(BASE, TONE_CLASS[tone], className)}>{children}</span>;
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  const meta = STATUS_META[status] ?? { label: status, tone: 'neutral' as Tone };
  return <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>;
}

export function PriorityBadge({ priority }: { priority: OrderPriority }) {
  const meta = PRIORITY_META[priority];
  return <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>;
}

/**
 * Badge flag hasil lab. Nilai kritis (critical_low / critical_high)
 * ditampilkan merah mencolok dengan ikon peringatan dan animasi pulse.
 */
export function FlagBadge({
  flag,
  size = 'sm',
}: {
  flag: AbnormalFlag;
  size?: 'sm' | 'lg';
}) {
  const meta = FLAG_META[flag];
  const critical = isCriticalFlag(flag);
  if (critical) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full font-bold uppercase tracking-wide whitespace-nowrap',
          'bg-[var(--color-critical)] text-white shadow-sm ring-2 ring-[var(--color-critical-rule)]',
          size === 'lg' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-[10px]'
        )}
      >
        <AlertTriangle
          className={cn(size === 'lg' ? 'h-3.5 w-3.5' : 'h-3 w-3', 'animate-pulse')}
        />
        {meta.label}
      </span>
    );
  }
  return (
    <ToneBadge tone={meta.tone} className={size === 'lg' ? 'px-3 py-1 text-xs' : ''}>
      {meta.label}
    </ToneBadge>
  );
}
