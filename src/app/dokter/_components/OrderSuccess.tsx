'use client';

import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, X } from 'lucide-react';
import { formatDateTime } from '@/lib/utils';
import { PRIORITY_META } from '../_lib/format';
import type { CreatedOrderInfo } from '../_lib/types';
import { SpecimenLabel } from './SpecimenLabel';

/**
 * Notifikasi sukses setelah order CPOE terkirim: menampilkan nomor order
 * dan ID FHIR ServiceRequest yang bisa disalin.
 */
export function OrderSuccess({
  info,
  onDismiss,
  onViewHistory,
}: {
  info: CreatedOrderInfo;
  onDismiss: () => void;
  onViewHistory: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  };

  const rows: Array<[string, string, boolean]> = [
    ['Nomor Order', info.orderNumber, true],
    ['FHIR ServiceRequest ID', info.fhirServiceRequestId, true],
    ['Pasien', `${info.patientName} (${info.patientMrn})`, false],
    ['Pemeriksaan', `${info.loincCode} — ${info.testName}`, false],
    ['Prioritas', PRIORITY_META[info.priority].label, false],
    ['Waktu', formatDateTime(info.createdAt), false],
  ];

  return (
    <div
      role="status"
      className="card-elevated border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] p-5 space-y-3"
    >
      <div className="flex items-start gap-3">
        <CheckCircle2 className="h-5 w-5 text-[var(--color-accent)] shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-[var(--color-accent-deep)]">
            Order berhasil dikirim ke laboratorium
          </p>
          <p className="text-xs text-[var(--color-ink-2)] mt-0.5">
            {info.source === 'supabase'
              ? 'Tersimpan di database Supabase dan tercatat di audit trail.'
              : 'Mode demo: order disimulasikan dan ditampilkan di riwayat sesi ini.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup notifikasi"
          className="text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        {rows.map(([label, value, copyable]) => (
          <div
            key={label}
            className="rounded-[var(--radius-control)] bg-white/80 border border-[var(--color-accent-border)] px-3 py-2"
          >
            <dt className="text-[var(--color-muted)]">{label}</dt>
            <dd className="mt-0.5 flex items-center justify-between gap-2">
              <span
                className={
                  copyable
                    ? 'font-mono font-semibold text-[var(--color-ink)] truncate'
                    : 'font-medium text-[var(--color-ink)] truncate'
                }
              >
                {value}
              </span>
              {copyable && (
                <button
                  type="button"
                  onClick={() => copy(label, value)}
                  aria-label={`Salin ${label}`}
                  className="text-[var(--color-accent)] hover:text-[var(--color-accent-deep)] cursor-pointer shrink-0"
                >
                  {copied === label ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <SpecimenLabel orders={[info]} />

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onViewHistory}
          className="text-xs font-semibold text-[var(--color-accent)] hover:underline cursor-pointer"
        >
          Lihat di Riwayat Hasil →
        </button>
      </div>
    </div>
  );
}
