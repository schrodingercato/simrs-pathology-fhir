import React from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Activity } from 'lucide-react';
import { formatDateTime } from '@/lib/utils';
import { formatDeltaPercent, type DeltaCheck } from '../_lib/delta';
import { ToneBadge } from './Badges';

function DirectionIcon({ delta }: { delta: DeltaCheck }) {
  if (delta.direction === 'up') return <ArrowUpRight className="h-3 w-3" />;
  if (delta.direction === 'down') return <ArrowDownRight className="h-3 w-3" />;
  return <ArrowRight className="h-3 w-3" />;
}

/** Badge ringkas delta check untuk baris riwayat. */
export function DeltaBadge({ delta }: { delta: DeltaCheck }) {
  return (
    <ToneBadge
      tone={delta.significant ? 'warn' : 'neutral'}
      className="font-mono"
    >
      <DirectionIcon delta={delta} />Δ {formatDeltaPercent(delta)}
    </ToneBadge>
  );
}

/** Panel rinci delta check pada detail order. */
export function DeltaCheckPanel({ delta, unit }: { delta: DeltaCheck; unit?: string | null }) {
  const suffix = unit ? ` ${unit}` : '';
  const sign = delta.absoluteChange > 0 ? '+' : '';
  return (
    <div
      className={
        delta.significant
          ? 'rounded-[var(--radius-control)] border border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)] px-3 py-2 text-xs'
          : 'rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs'
      }
    >
      <p className="flex items-center gap-1.5 font-semibold text-[var(--color-ink-2)]">
        <Activity className="h-3.5 w-3.5" />
        Delta Check
        <DeltaBadge delta={delta} />
      </p>
      <p className="mt-1 text-[var(--color-ink)]">
        <span className="font-mono">{delta.previousValue}{suffix}</span> →{' '}
        <span className="font-mono font-semibold">{delta.currentValue}{suffix}</span>{' '}
        <span className="text-[var(--color-muted)]">
          ({sign}
          {Number(delta.absoluteChange.toFixed(2))}
          {suffix})
        </span>
      </p>
      <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
        Dibanding {delta.previousOrderNumber} · {formatDateTime(delta.previousDate)} · ambang{' '}
        {delta.threshold}%
      </p>
      {delta.significant && (
        <p className="mt-1 font-semibold text-[var(--color-warn)]">
          Perubahan melebihi ambang. Pertimbangkan perburukan klinis atau kemungkinan
          kesalahan pra-analitik (salah identitas / salah tabung) sebelum menindaklanjuti.
        </p>
      )}
    </div>
  );
}
