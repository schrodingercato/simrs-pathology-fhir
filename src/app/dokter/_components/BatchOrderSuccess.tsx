import React from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type { CreatedOrderInfo } from '../_lib/types';
import { SpecimenLabel } from './SpecimenLabel';

/** Ringkasan hasil pengiriman paket order (beberapa order sekaligus). */
export function BatchOrderSuccess({
  setName,
  created,
  failed,
  onDismiss,
  onViewHistory,
}: {
  setName: string;
  created: CreatedOrderInfo[];
  failed: string[];
  onDismiss: () => void;
  onViewHistory: () => void;
}) {
  return (
    <div
      role="status"
      className="card-elevated border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] p-5 space-y-3"
    >
      <div className="flex items-start gap-3">
        <CheckCircle2 className="h-5 w-5 text-[var(--color-accent)] shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-bold text-[var(--color-accent-deep)]">
            {setName}: {created.length} order terkirim
          </p>
          {created[0] && (
            <p className="text-xs text-[var(--color-ink-2)] mt-0.5">
              Pasien {created[0].patientName} ({created[0].patientMrn})
            </p>
          )}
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

      <table className="w-full text-xs bg-white/80 border border-[var(--color-accent-border)] rounded-[var(--radius-control)]">
        <thead className="text-[var(--color-muted)]">
          <tr>
            <th className="text-left px-3 py-1.5 font-semibold">No. Order</th>
            <th className="text-left px-3 py-1.5 font-semibold">Pemeriksaan</th>
            <th className="text-left px-3 py-1.5 font-semibold">FHIR SR</th>
          </tr>
        </thead>
        <tbody>
          {created.map((info) => (
            <tr key={info.orderNumber} className="border-t border-[var(--color-accent-border)]">
              <td className="px-3 py-1.5 font-mono font-semibold">{info.orderNumber}</td>
              <td className="px-3 py-1.5">{info.testName}</td>
              <td className="px-3 py-1.5 font-mono">{info.fhirServiceRequestId}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {failed.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-[var(--color-critical)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-px" />
          Gagal dikirim: {failed.join('; ')}
        </p>
      )}

      <SpecimenLabel orders={created} />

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
