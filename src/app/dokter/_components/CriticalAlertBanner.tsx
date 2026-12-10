'use client';

import React, { useState } from 'react';
import { BellRing, PhoneCall } from 'lucide-react';
import { formatDateTime } from '@/lib/utils';
import { recordDokterAudit } from '../_lib/data';
import { FLAG_META, isCriticalFlag } from '../_lib/format';
import type { OrderRecord } from '../_lib/types';

/**
 * Banner peringatan prioritas tinggi untuk hasil Critical Value
 * (critical_low / critical_high) sesuai standar pelaporan nilai kritis
 * KARS (lapor ≤ 30 menit + read-back). Dokter dapat menandai
 * "sudah dibaca" agar banner tidak terus muncul pada sesi ini.
 */
export function CriticalAlertBanner({
  orders,
  onOpen,
  actorName,
  actorRole,
}: {
  orders: OrderRecord[];
  onOpen: (orderId: string) => void;
  actorName: string;
  actorRole: string;
}) {
  const [acknowledged, setAcknowledged] = useState<string[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);

  const acknowledge = async (order: OrderRecord) => {
    setSavingId(order.id);
    await recordDokterAudit({
      actorName,
      actorRole,
      action: 'CRITICAL_VALUE_ACKNOWLEDGED',
      resourceType: 'lab_results',
      resourceId: order.result?.fhir_diagnostic_report_id ?? order.result?.id ?? order.id,
      metadata: {
        order_number: order.order_number,
        result_value: order.result?.result_value,
        abnormal_flag: order.result?.abnormal_flag,
        read_back_verified: true,
      },
    });
    setAcknowledged((prev) => [...prev, order.id]);
    setSavingId(null);
  };

  const critical = orders.filter(
    (o) => isCriticalFlag(o.result?.abnormal_flag) && !acknowledged.includes(o.id)
  );

  if (critical.length === 0) return null;

  return (
    <div
      role="alert"
      className="rounded-[var(--radius-card)] border-2 border-[var(--color-critical)] bg-[var(--color-critical-soft)] p-4 space-y-3"
    >
      <div className="flex items-center gap-2">
        <span className="h-8 w-8 rounded-full bg-[var(--color-critical)] text-white flex items-center justify-center shrink-0">
          <BellRing className="h-4 w-4 animate-pulse" />
        </span>
        <div>
          <p className="text-sm font-bold text-[var(--color-critical)]">
            {critical.length} Hasil Critical Value Memerlukan Tindakan Segera
          </p>
          <p className="text-[11px] text-[var(--color-ink-2)]">
            Konfirmasi penerimaan laporan (read-back) sesuai SKP KARS.
          </p>
        </div>
      </div>

      <ul className="space-y-2">
        {critical.map((order) => (
          <li
            key={order.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-[var(--radius-control)] bg-white border border-[var(--color-critical-rule)] px-3 py-2"
          >
            <button
              type="button"
              onClick={() => onOpen(order.id)}
              className="text-left min-w-0 cursor-pointer"
            >
              <p className="text-xs font-semibold text-[var(--color-ink)] truncate">
                {order.patient?.full_name ?? 'Pasien'}{' '}
                <span className="font-mono text-[var(--color-muted)]">
                  ({order.patient?.mrn})
                </span>
              </p>
              <p className="text-[11px] text-[var(--color-muted)] truncate">
                {order.loinc_test?.test_name ?? order.loinc_code} ·{' '}
                <span className="font-mono font-bold text-[var(--color-critical)]">
                  {order.result?.result_value}
                </span>{' '}
                ({order.result ? FLAG_META[order.result.abnormal_flag].label : ''}) ·{' '}
                {formatDateTime(order.result?.verified_at ?? order.created_at)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => acknowledge(order)}
              disabled={savingId === order.id}
              className="h-8 px-3 rounded-[var(--radius-control)] bg-[var(--color-critical)] hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              {savingId === order.id ? 'Mencatat...' : 'Konfirmasi Read-Back'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
