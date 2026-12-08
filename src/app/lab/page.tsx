'use client';

import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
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
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-ink)]">
          Workbench Laboratorium
        </h1>
        <p className="text-sm text-[var(--color-muted)] mt-1">
          Validasi spesimen pre-analitik, pencatatan hasil pemeriksaan, dan otorisasi akhir.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[var(--color-rule)]">
        <button
          type="button"
          onClick={() => setActiveTab('specimen')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
            activeTab === 'specimen'
              ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
              : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          )}
        >
          Spesimen
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('entry')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
            activeTab === 'entry'
              ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
              : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          )}
        >
          Input hasil
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('signoff')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
            activeTab === 'signoff'
              ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
              : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          )}
        >
          Sign-off patolog
        </button>
      </div>

      {feedback && (
        <p className="text-xs font-medium text-[var(--color-accent-deep)] bg-[var(--color-accent-soft)] px-4 py-3 rounded-[var(--radius-control)]">
          {feedback}
        </p>
      )}

      {activeTab === 'specimen' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Penerimaan barcode spesimen
            </h2>

            <div>
              <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
                Barcode
              </label>
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                className="w-full h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
                Kondisi spesimen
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
                className="w-full h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm"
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
              className="w-full h-11 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold transition-colors cursor-pointer"
            >
              Simpan validasi spesimen
            </button>
          </div>

          <div className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] divide-y divide-[var(--color-rule)]">
            {MOCK_SPECIMENS.map((spec) => (
              <div
                key={spec.id}
                className="p-4 flex items-center justify-between text-sm"
              >
                <div>
                  <p className="font-mono font-semibold text-[var(--color-ink)]">
                    {spec.barcode}
                  </p>
                  <p className="text-xs text-[var(--color-muted)] mt-0.5">
                    SNOMED {spec.snomed_code} — {spec.handled_by}
                  </p>
                </div>
                <span className="text-xs font-medium text-[var(--color-accent-deep)]">
                  {spec.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'entry' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Patologi Klinik (kuantitatif)
            </h2>
            <div>
              <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
                Hemoglobin (g/dL)
              </label>
              <input
                type="number"
                step="0.1"
                value={numericResult}
                onChange={(e) => setNumericResult(e.target.value)}
                className="w-full h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `Draft hasil PK (${numericResult} g/dL) siap dikirim ke FHIR DiagnosticReport.`
                )
              }
              className="h-10 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] text-[var(--color-accent-ink)] text-sm font-semibold cursor-pointer"
            >
              Simpan draft PK
            </button>
          </div>

          <div className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Patologi Anatomi (sinoptik)
            </h2>
            <div>
              <label className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5">
                Nottingham histologic grade
              </label>
              <input
                type="text"
                value={synopticGrade}
                onChange={(e) => setSynopticGrade(e.target.value)}
                className="w-full h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] px-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `Draft laporan sinoptik "${synopticGrade}" siap disimpan.`
                )
              }
              className="h-10 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] text-[var(--color-accent-ink)] text-sm font-semibold cursor-pointer"
            >
              Simpan draft PA
            </button>
          </div>
        </div>
      )}

      {activeTab === 'signoff' && (
        <div className="bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] divide-y divide-[var(--color-rule)]">
          {!canSignOff && (
            <div className="px-4 py-3 bg-[var(--color-warn-soft)] text-xs text-[var(--color-warn)]">
              Ganti peran aktif ke Dokter Spesialis Patologi untuk melakukan sign-off final.
            </div>
          )}
          {MOCK_LAB_ORDERS.map((order) => (
            <div
              key={order.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                Sign-off final
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
