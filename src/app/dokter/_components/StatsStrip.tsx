import React from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Hourglass, Stethoscope } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isCriticalFlag } from '../_lib/format';
import type { OrderRecord } from '../_lib/types';

/** Ringkasan statistik order untuk dokter pengirim (KPI tiles). */
export function StatsStrip({
  orders,
  actorName,
  loading,
}: {
  orders: OrderRecord[];
  actorName: string;
  loading: boolean;
}) {
  const stats = [
    {
      label: 'Total Order',
      value: orders.length,
      icon: ClipboardList,
      tone: 'text-[var(--color-ink)]',
    },
    {
      label: 'Order Saya',
      value: orders.filter((o) => o.doctor_name === actorName).length,
      icon: Stethoscope,
      tone: 'text-sky-700',
    },
    {
      label: 'Dalam Proses',
      value: orders.filter((o) => !['final', 'amended', 'rejected'].includes(o.status)).length,
      icon: Hourglass,
      tone: 'text-[var(--color-warn)]',
    },
    {
      label: 'Hasil Final',
      value: orders.filter((o) => o.status === 'final' || o.status === 'amended').length,
      icon: CheckCircle2,
      tone: 'text-[var(--color-accent)]',
    },
    {
      label: 'Critical Value',
      value: orders.filter((o) => isCriticalFlag(o.result?.abnormal_flag)).length,
      icon: AlertTriangle,
      tone: 'text-[var(--color-critical)]',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 no-print">
      {stats.map(({ label, value, icon: Icon, tone }) => (
        <div key={label} className="card-elevated px-4 py-3 flex items-center gap-3">
          <Icon className={cn('h-5 w-5 shrink-0', tone)} />
          <div>
            <p className="text-[11px] text-[var(--color-muted)]">{label}</p>
            <p className={cn('text-lg font-bold tabular-nums leading-tight', tone)}>
              {loading ? '–' : value}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
