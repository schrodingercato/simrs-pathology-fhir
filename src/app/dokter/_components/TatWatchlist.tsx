import React from 'react';
import { Timer } from 'lucide-react';
import { evaluateTatStatus } from '@/lib/clinical';
import { cn } from '@/lib/utils';
import type { OrderRecord } from '../_lib/types';
import { PriorityBadge } from './Badges';

/**
 * Daftar pantau Turnaround Time: order dokter yang belum selesai dan
 * sudah mendekati atau melewati SLA (STAT 60 mnt, Urgent 2 jam, Routine 4 jam).
 * Membantu dokter menindaklanjuti sampel yang tertahan di laboratorium.
 */
export function TatWatchlist({
  orders,
  onOpen,
}: {
  orders: OrderRecord[];
  onOpen: (orderId: string) => void;
}) {
  const watched = orders
    .map((order) => ({
      order,
      tat: evaluateTatStatus(order.created_at, order.priority, order.status),
    }))
    .filter(({ tat }) => tat.state === 'overdue' || tat.state === 'warning')
    .sort(
      (a, b) =>
        b.tat.elapsedMinutes / b.tat.targetMinutes - a.tat.elapsedMinutes / a.tat.targetMinutes
    );

  if (watched.length === 0) return null;

  return (
    <div className="card-elevated p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Timer className="h-4 w-4 text-[var(--color-warn)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">
          Pantauan TAT — {watched.length} order perlu ditindaklanjuti
        </h2>
      </div>
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {watched.map(({ order, tat }) => {
          const ratio = Math.min(1, tat.elapsedMinutes / tat.targetMinutes);
          const overdue = tat.state === 'overdue';
          return (
            <li key={order.id}>
              <button
                type="button"
                onClick={() => onOpen(order.id)}
                className={cn(
                  'w-full text-left rounded-[var(--radius-control)] border px-3 py-2 space-y-1.5 cursor-pointer',
                  overdue
                    ? 'border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)]'
                    : 'border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)]'
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--color-ink)] truncate">
                    {order.patient?.full_name} · {order.loinc_test?.test_name ?? order.loinc_code}
                  </span>
                  <PriorityBadge priority={order.priority} />
                </span>
                <span
                  className="block h-1.5 rounded-full bg-white overflow-hidden"
                  aria-hidden="true"
                >
                  <span
                    className={cn(
                      'block h-full rounded-full',
                      overdue ? 'bg-[var(--color-critical)]' : 'bg-[var(--color-warn)]'
                    )}
                    style={{ width: `${Math.round(ratio * 100)}%` }}
                  />
                </span>
                <span
                  className={cn(
                    'block text-[11px] font-semibold',
                    overdue ? 'text-[var(--color-critical)]' : 'text-[var(--color-warn)]'
                  )}
                >
                  {tat.stateLabel}: {tat.elapsedLabel} dari target {tat.targetLabel}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
