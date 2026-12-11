import React from 'react';
import { Check, X } from 'lucide-react';
import { cn, formatDateTime } from '@/lib/utils';
import type { OrderRecord } from '../_lib/types';

const STEPS = [
  { key: 'ordered', label: 'Order' },
  { key: 'specimen_collected', label: 'Spesimen' },
  { key: 'in_progress', label: 'Analitik' },
  { key: 'preliminary', label: 'Sementara' },
  { key: 'final', label: 'Final' },
] as const;

function stepIndex(status: OrderRecord['status']): number {
  if (status === 'amended') return 4;
  if (status === 'rejected') return 1;
  return STEPS.findIndex((s) => s.key === status);
}

/**
 * Pelacak alur order end-to-end (CPOE → pre-analitik → analitik →
 * pasca-analitik) sehingga dokter tahu posisi sampel pasiennya.
 */
export function OrderTimeline({ order }: { order: OrderRecord }) {
  const current = stepIndex(order.status);
  const rejected = order.status === 'rejected';

  const timestamps: Record<string, string | null> = {
    ordered: order.created_at,
    specimen_collected: order.specimen?.received_at ?? null,
    final: order.result?.verified_at ?? null,
  };

  return (
    <ol className="flex items-start w-full">
      {STEPS.map((step, idx) => {
        const done = idx < current || (idx === current && order.status === 'final');
        const active = idx === current && !done;
        const failed = rejected && idx === 1;
        return (
          <li key={step.key} className="flex-1 flex flex-col items-center relative">
            {idx > 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-3 right-1/2 w-full h-0.5',
                  idx <= current && !failed
                    ? 'bg-[var(--color-accent)]'
                    : 'bg-[var(--color-rule)]'
                )}
              />
            )}
            <span
              className={cn(
                'relative z-10 h-6 w-6 rounded-full border-2 flex items-center justify-center text-[10px] font-bold',
                failed
                  ? 'bg-[var(--color-critical)] border-[var(--color-critical)] text-white'
                  : done
                    ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-white'
                    : active
                      ? 'bg-white border-[var(--color-accent)] text-[var(--color-accent)]'
                      : 'bg-white border-[var(--color-rule-strong)] text-[var(--color-muted)]'
              )}
            >
              {failed ? <X className="h-3 w-3" /> : done ? <Check className="h-3 w-3" /> : idx + 1}
            </span>
            <span
              className={cn(
                'mt-1 text-[10px] font-semibold text-center',
                failed
                  ? 'text-[var(--color-critical)]'
                  : done || active
                    ? 'text-[var(--color-ink)]'
                    : 'text-[var(--color-muted)]'
              )}
            >
              {failed ? 'Ditolak' : step.label}
            </span>
            {timestamps[step.key] && (done || active) && (
              <span className="text-[9px] text-[var(--color-muted)] text-center leading-tight">
                {formatDateTime(timestamps[step.key])}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
