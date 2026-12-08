'use client';

import React, { useState } from 'react';
import { Printer, Send } from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import {
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_LOINC_CATALOG,
  MOCK_PATIENTS,
} from '@/lib/mock-data';
import { cn, formatDateTime } from '@/lib/utils';

type DokterTab = 'cpoe' | 'history' | 'print';

/**
 * SANDBOX ANGGOTA 1: PORTAL DOKTER PENGIRIM (src/app/dokter/)
 * ----------------------------------------------------------------------------
 * Anggota 1 bebas mengembangkan komponen dan fitur di dalam `src/app/dokter/`.
 */
export default function DokterPortalPage() {
  const { identity } = useUserRole();
  const [activeTab, setActiveTab] = useState<DokterTab>('cpoe');
  const [selectedPatientId, setSelectedPatientId] = useState(
    MOCK_PATIENTS[0].id
  );
  const [selectedLoinc, setSelectedLoinc] = useState(MOCK_LOINC_CATALOG[0].code);
  const [priority, setPriority] = useState<'routine' | 'urgent' | 'stat'>(
    'routine'
  );
  const [notes, setNotes] = useState('');
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);

  const selectedLoincObj = MOCK_LOINC_CATALOG.find(
    (item) => item.code === selectedLoinc
  );

  const handleStarterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPreviewMessage(
      `Pratinjau order LOINC ${selectedLoinc} (${priority}) oleh ${identity.actorName} siap dihubungkan ke POST /api/orders.`
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-ink)]">
          Portal Dokter Pengirim
        </h1>
        <p className="text-sm text-[var(--color-muted)] mt-1">
          Buat permintaan pemeriksaan patologi, tinjau hasil pasien, dan cetak laporan.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[var(--color-rule)]">
        <button
          type="button"
          onClick={() => setActiveTab('cpoe')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
            activeTab === 'cpoe'
              ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
              : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          )}
        >
          Order baru
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
            activeTab === 'history'
              ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
              : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          )}
        >
          Riwayat hasil
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('print')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
            activeTab === 'print'
              ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
              : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          )}
        >
          Cetak laporan
        </button>
      </div>

      {activeTab === 'cpoe' && (
        <form
          onSubmit={handleStarterSubmit}
          className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] p-6 space-y-5 max-w-2xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
                Pasien
              </label>
              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className="w-full h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {MOCK_PATIENTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.mrn} — {p.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
                Prioritas
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as 'routine' | 'urgent' | 'stat')
                }
                className="w-full h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm"
              >
                <option value="routine">Routine</option>
                <option value="urgent">Urgent</option>
                <option value="stat">STAT (Cito)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
              Jenis pemeriksaan (LOINC)
            </label>
            <select
              value={selectedLoinc}
              onChange={(e) => setSelectedLoinc(e.target.value)}
              className="w-full h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm"
            >
              {MOCK_LOINC_CATALOG.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code} — {item.test_name}
                </option>
              ))}
            </select>
            {selectedLoincObj && (
              <p className="text-xs text-[var(--color-muted)] mt-1.5">
                Spesimen: {selectedLoincObj.specimen_name} (SNOMED{' '}
                <span className="font-mono">
                  {selectedLoincObj.snomed_specimen_code}
                </span>
                )
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
              Catatan klinis
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Diagnosis kerja atau indikasi pemeriksaan..."
              className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2.5 text-sm"
            />
          </div>

          {previewMessage && (
            <p className="text-xs font-medium text-[var(--color-accent-deep)] bg-[var(--color-accent-soft)] px-3.5 py-2.5 rounded-[var(--radius-control)]">
              {previewMessage}
            </p>
          )}

          <button
            type="submit"
            className="h-11 px-5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Send className="h-4 w-4" />
            Kirim order pemeriksaan
          </button>
        </form>
      )}

      {activeTab === 'history' && (
        <div className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] divide-y divide-[var(--color-rule)]">
          {MOCK_LAB_ORDERS.map((order) => {
            const result = MOCK_LAB_RESULTS.find(
              (r) => r.order_id === order.id
            );
            const isCritical =
              result?.abnormal_flag === 'critical_high' ||
              result?.abnormal_flag === 'critical_low';

            return (
              <div
                key={order.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[var(--color-ink)]">
                    {order.patient?.full_name}
                  </p>
                  <p className="text-xs text-[var(--color-muted)] mt-0.5">
                    {order.loinc_test?.test_name} ({formatDateTime(order.created_at)})
                  </p>
                </div>
                <div className="sm:text-right">
                  <p
                    className={`text-sm font-mono font-semibold ${
                      isCritical
                        ? 'text-[var(--color-critical)]'
                        : 'text-[var(--color-ink)]'
                    }`}
                  >
                    {result ? result.result_value : 'Menunggu hasil'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'print' && (
        <div className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] p-6 space-y-5 max-w-2xl">
          <div className="flex items-center justify-between border-b border-[var(--color-rule)] pb-4">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Pratinjau laporan diagnostik
            </h2>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print h-9 px-3.5 rounded-[var(--radius-control)] bg-[var(--color-ink)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak PDF
            </button>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Pasien</dt>
              <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                Budi Santoso (RM-2026-001)
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Pemeriksaan</dt>
              <dd className="text-[var(--color-ink)] mt-0.5">
                Troponin I.cardiac (LOINC 10839-9)
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Hasil</dt>
              <dd className="font-mono font-semibold text-[var(--color-critical)] mt-0.5">
                1.85 ng/mL (Critical high)
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Penanggung jawab</dt>
              <dd className="text-[var(--color-ink)] mt-0.5">
                dr. Maya Indriani, Sp.PK
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
