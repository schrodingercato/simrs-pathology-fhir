import React from 'react';
import { Droplet, FlaskConical, User } from 'lucide-react';
import type { LoincTest, Patient } from '@/types/simrs';
import {
  calculateAge,
  formatDateOnly,
  genderLabel,
  PATHOLOGY_LABEL,
} from '../_lib/format';
import type { OrderRecord } from '../_lib/types';
import { formatDateTime } from '@/lib/utils';
import { FlagBadge, StatusBadge } from './Badges';

/**
 * Kartu identitas pasien aktif + ringkasan spesimen yang dibutuhkan
 * untuk pemeriksaan terpilih (kode SNOMED CT).
 */
export function PatientCard({
  patient,
  test,
  orders,
}: {
  patient: Patient | null;
  test: LoincTest | null;
  orders: OrderRecord[];
}) {
  if (!patient) {
    return (
      <div className="card-elevated p-5 text-xs text-[var(--color-muted)]">
        Pilih pasien untuk melihat identitas dan riwayat singkat.
      </div>
    );
  }

  const patientOrders = orders.filter((o) => o.patient_id === patient.id);
  const lastResult = patientOrders.find((o) => o.result)?.result ?? null;

  return (
    <div className="card-elevated p-5 space-y-4">
      <div className="flex items-center gap-3 border-b border-[var(--color-rule)] pb-3">
        <div className="h-10 w-10 rounded-full bg-[var(--color-accent-soft)] text-[var(--color-accent)] flex items-center justify-center shrink-0 font-bold text-sm">
          {patient.full_name
            .split(' ')
            .slice(0, 2)
            .map((part) => part.charAt(0))
            .join('')}
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[var(--color-ink)] truncate">
            {patient.full_name}
          </h2>
          <p className="text-xs font-mono text-[var(--color-muted)]">{patient.mrn}</p>
        </div>
        <User className="h-4 w-4 text-[var(--color-muted)] ml-auto shrink-0" />
      </div>

      <dl className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="text-[var(--color-muted)]">Tanggal lahir</dt>
          <dd className="font-medium text-[var(--color-ink)] mt-0.5">
            {formatDateOnly(patient.birth_date)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--color-muted)]">Usia / JK</dt>
          <dd className="font-medium text-[var(--color-ink)] mt-0.5">
            {calculateAge(patient.birth_date)} th · {genderLabel(patient.gender)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--color-muted)]">Golongan darah</dt>
          <dd className="font-mono font-semibold text-[var(--color-ink)] mt-0.5 inline-flex items-center gap-1">
            <Droplet className="h-3 w-3 text-[var(--color-critical)]" />
            {patient.blood_type ?? '-'}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--color-muted)]">Total order</dt>
          <dd className="font-medium text-[var(--color-ink)] mt-0.5">
            {patientOrders.length} pemeriksaan
          </dd>
        </div>
      </dl>

      {lastResult && (
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs">
          <span className="text-[var(--color-muted)]">Hasil terakhir</span>
          <span className="flex items-center gap-2 min-w-0">
            <span className="font-mono font-semibold text-[var(--color-ink)] whitespace-nowrap">
              {lastResult.result_value}
            </span>
            <FlagBadge flag={lastResult.abnormal_flag} />
          </span>
        </div>
      )}

      {patientOrders.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--color-ink-2)]">
            Riwayat pemeriksaan terakhir
          </p>
          <ul className="divide-y divide-[var(--color-rule)] rounded-[var(--radius-control)] border border-[var(--color-rule)]">
            {patientOrders.slice(0, 3).map((o) => (
              <li key={o.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block text-xs text-[var(--color-ink)] truncate">
                    {o.loinc_test?.test_name ?? o.loinc_code}
                  </span>
                  <span className="block text-[10px] text-[var(--color-muted)]">
                    {formatDateTime(o.created_at)}
                  </span>
                </span>
                {o.result ? (
                  <FlagBadge flag={o.result.abnormal_flag} />
                ) : (
                  <StatusBadge status={o.status} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {test && (
        <div className="rounded-[var(--radius-control)] bg-[var(--color-paper)] border border-[var(--color-rule)] px-3 py-2.5 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--color-ink-2)]">
            <FlaskConical className="h-3.5 w-3.5 text-[var(--color-accent)]" />
            Spesimen yang perlu disiapkan
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--color-muted)]">Jenis</span>
            <span className="font-medium text-[var(--color-ink)] text-right">
              {test.specimen_name}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--color-muted)]">SNOMED CT</span>
            <span className="font-mono font-semibold text-[var(--color-ink)]">
              {test.snomed_specimen_code}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--color-muted)]">Kategori</span>
            <span className="font-medium text-[var(--color-ink)]">
              {PATHOLOGY_LABEL[test.pathology_type]}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
