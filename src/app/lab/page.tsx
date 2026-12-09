'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { CheckCircle2, Printer } from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { SpecimenBarcode } from '@/components/SpecimenBarcode';
import { MOCK_LAB_ORDERS, MOCK_SPECIMENS } from '@/lib/mock-data';
import { cn } from '@/lib/utils';

type LabTab = 'specimen' | 'entry' | 'signoff';

/**
 * SANDBOX ANGGOTA 2: WORKBENCH LABORATORIUM & PATOLOGI (src/app/lab/)
 * ----------------------------------------------------------------------------
 * Anggota 2 bebas mengembangkan komponen dan fitur di dalam `src/app/lab/`.
 */
export default function LabWorkbenchPage() {
  const { currentRole, identity } = useUserRole();
  const [activeTab, setActiveTab] = useState<LabTab>('specimen');
  const [barcodeInput, setBarcodeInput] = useState('SPEC-2026-0002');
  const [specimenStatus, setSpecimenStatus] = useState<
    'acceptable' | 'hemolyzed' | 'insufficient' | 'rejected'
  >('acceptable');
  const [numericResult, setNumericResult] = useState('13.4');
  const [synopticGrade, setSynopticGrade] = useState('Grade 2 (Score 6/9)');
  const [feedback, setFeedback] = useState<string | null>(null);

  const canSignOff = currentRole === 'Dokter Spesialis Patologi';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-ink)]">
            Workbench Laboratorium
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            Validasi spesimen pre-analitik, pencatatan hasil pemeriksaan, dan otorisasi akhir.
          </p>
        </div>

        <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('specimen')}
            className={cn(
              'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'specimen'
                ? 'bg-[var(--color-accent)] text-white'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            )}
          >
            Spesimen
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('entry')}
            className={cn(
              'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'entry'
                ? 'bg-[var(--color-accent)] text-white'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            )}
          >
            Input Hasil
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('signoff')}
            className={cn(
              'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'signoff'
                ? 'bg-[var(--color-accent)] text-white'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            )}
          >
            Sign-Off Patolog
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-accent)] bg-[var(--color-accent-soft)] border border-[var(--color-accent-border)] px-4 py-3 rounded-[var(--radius-control)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {activeTab === 'specimen' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 card-elevated p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Penerimaan Barcode Spesimen
            </h2>

            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Barcode
              </label>
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm font-mono"
              />
            </div>

            {/* Pratinjau Stiker Barcode Tabung */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted)]">
                  Pratinjau Label Tabung Spesimen
                </span>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print text-xs font-semibold text-[var(--color-accent)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak label
                </button>
              </div>
              <SpecimenBarcode
                code={barcodeInput || 'SPEC-2026-0000'}
                snomedCode="122575003"
                subtitle="Instalasi Patologi • Pre-Analitik"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Kondisi Spesimen
              </label>
              <select
                value={specimenStatus}
                onChange={(e) =>
                  setSpecimenStatus(
                    e.target.value as
                      | 'acceptable'
                      | 'hemolyzed'
                      | 'insufficient'
                      | 'rejected'
                  )
                }
                className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm"
              >
                <option value="acceptable">Layak periksa (Acceptable)</option>
                <option value="hemolyzed">Lisis (Hemolyzed)</option>
                <option value="insufficient">Volume kurang</option>
                <option value="rejected">Ditolak</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `Barcode ${barcodeInput} dicatat sebagai "${specimenStatus}" oleh ${identity.actorName}.`
                )
              }
              className="w-full h-10 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold transition-colors cursor-pointer"
            >
              Simpan Validasi Spesimen
            </button>
          </div>

          <div className="lg:col-span-6 card-elevated overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--color-rule)]">
              <h2 className="text-sm font-bold text-[var(--color-ink)]">
                Spesimen Terdaftar
              </h2>
            </div>
            <div className="divide-y divide-[var(--color-rule)]">
              {MOCK_SPECIMENS.map((spec) => (
                <div
                  key={spec.id}
                  onClick={() => setBarcodeInput(spec.barcode)}
                  className="p-4 px-5 flex items-center justify-between text-sm hover:bg-[var(--color-paper)] cursor-pointer transition-colors"
                >
                  <div>
                    <p className="font-mono font-semibold text-[var(--color-ink)]">
                      {spec.barcode}
                    </p>
                    <p className="text-xs text-[var(--color-muted)] mt-0.5">
                      SNOMED {spec.snomed_code} — {spec.handled_by}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--color-accent-soft)] text-[var(--color-accent)] border border-[var(--color-accent-border)]">
                    {spec.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'entry' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="card-elevated p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Patologi Klinik (Kuantitatif)
            </h2>
            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Hemoglobin (g/dL)
              </label>
              <input
                type="number"
                step="0.1"
                value={numericResult}
                onChange={(e) => setNumericResult(e.target.value)}
                className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `Draft hasil PK (${numericResult} g/dL) siap dikirim ke FHIR DiagnosticReport.`
                )
              }
              className="h-10 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold cursor-pointer"
            >
              Simpan Draft PK
            </button>
          </div>

          <div className="card-elevated p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Patologi Anatomi (Sinoptik &amp; Slide H&amp;E)
            </h2>

            <div className="space-y-1.5">
              <div className="relative h-44 w-full rounded-lg overflow-hidden border border-[var(--color-rule)]">
                <Image
                  src="/images/histopathology-breast.jpg"
                  alt="Slide mikroskopis histopatologi biopsi payudara H&E"
                  fill
                  sizes="(max-width: 1024px) 100vw, 480px"
                  className="object-cover"
                />
              </div>
              <p className="text-[11px] text-[var(--color-muted)]">
                Preparat Biopsi Payudara — Pulasan H&amp;E (LOINC 22637-3)
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Nottingham Histologic Grade
              </label>
              <input
                type="text"
                value={synopticGrade}
                onChange={(e) => setSynopticGrade(e.target.value)}
                className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `Draft laporan sinoptik "${synopticGrade}" siap disimpan.`
                )
              }
              className="h-10 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold cursor-pointer"
            >
              Simpan Draft PA
            </button>
          </div>
        </div>
      )}

      {activeTab === 'signoff' && (
        <div className="card-elevated overflow-hidden divide-y divide-[var(--color-rule)]">
          {!canSignOff && (
            <div className="px-5 py-3 bg-[var(--color-warn-soft)] text-xs text-[var(--color-warn)]">
              Ganti peran aktif di pojok kiri bawah ke Dokter Spesialis Patologi untuk melakukan sign-off final.
            </div>
          )}
          {MOCK_LAB_ORDERS.map((order) => (
            <div
              key={order.id}
              className="p-4 px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--color-ink)]">
                  {order.patient?.full_name}
                </p>
                <p className="text-xs text-[var(--color-muted)] mt-0.5">
                  {order.order_number} — {order.loinc_test?.test_name}
                </p>
              </div>
              <button
                type="button"
                disabled={!canSignOff}
                onClick={() =>
                  setFeedback(
                    `Order ${order.order_number} disahkan oleh ${identity.actorName}.`
                  )
                }
                className={cn(
                  'h-9 px-3.5 rounded-[var(--radius-control)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors',
                  canSignOff
                    ? 'bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-deep)] cursor-pointer'
                    : 'bg-[var(--color-paper-2)] text-[var(--color-muted)] cursor-not-allowed'
                )}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Sign-Off Final
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
