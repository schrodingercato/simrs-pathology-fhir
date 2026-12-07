'use client';

import React, { useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  FlaskConical,
  Microscope,
  ShieldCheck,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { MOCK_LAB_ORDERS, MOCK_SPECIMENS } from '@/lib/mock-data';
import { cn } from '@/lib/utils';

type LabTab = 'specimen' | 'entry' | 'signoff';

/**
 * SANDBOX ANGGOTA 2: WORKBENCH LABORATORIUM & PATOLOGI (src/app/lab/)
 * ----------------------------------------------------------------------------
 * File ini adalah kerangka awal siap kembang. Anggota 2 bebas memodifikasi
 * dan menambah komponen di dalam folder `src/app/lab/` saja.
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
      {/* Header & Sandbox Notice */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-full">
            <FlaskConical className="h-3.5 w-3.5" />
            Sandbox Anggota 2 • src/app/lab/
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-2">
            Workbench Laboratorium & Patologi
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Alur Pre-Analitik (Validasi Barcode Spesimen SNOMED CT), Analitik
            (Input Hasil PK & Synoptic PA), serta Pasca-Analitik (Sign-Off).
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
          <p className="text-slate-500">Petugas Aktif:</p>
          <p className="font-bold text-slate-900">{identity.actorName}</p>
          <p className="text-teal-700 font-medium">{currentRole}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('specimen')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors',
            activeTab === 'specimen'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          )}
        >
          <Barcode className="h-4 w-4" />
          Penerimaan & Validasi Spesimen
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('entry')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors',
            activeTab === 'entry'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          )}
        >
          <Microscope className="h-4 w-4" />
          Input Hasil PK & Synoptic PA
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('signoff')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors',
            activeTab === 'signoff'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          )}
        >
          <ShieldCheck className="h-4 w-4" />
          Validasi & Sign-Off Patologi
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-xs font-medium text-teal-900">
          {feedback}
        </div>
      )}

      {/* Tab 1: Pre-Analitik Spesimen */}
      {activeTab === 'specimen' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-6 shadow-2xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Pemindaian Barcode & Kualitas Spesimen
            </h2>
            <p className="text-xs text-slate-500">
              Siap diintegrasikan dengan{' '}
              <code className="font-mono text-teal-700">
                POST /api/orders/specimens
              </code>
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Barcode Spesimen
              </label>
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Kondisi Spesimen (SNOMED CT Quality Check)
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="acceptable">Acceptable (Layak Periksa)</option>
                <option value="hemolyzed">Hemolyzed (Lisis)</option>
                <option value="insufficient">Insufficient (Volume Kurang)</option>
                <option value="rejected">Rejected (Ditolak)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `[Starter Preview] Barcode ${barcodeInput} divalidasi sebagai "${specimenStatus}" oleh ${identity.actorName}.`
                )
              }
              className="w-full py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors"
            >
              Simpan Status Penerimaan Spesimen
            </button>
          </div>

          <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-6 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Daftar Spesimen Terdaftar
            </h3>
            <div className="space-y-2.5">
              {MOCK_SPECIMENS.map((spec) => (
                <div
                  key={spec.id}
                  className="rounded-xl border border-slate-200 p-3.5 text-xs flex items-center justify-between"
                >
                  <div>
                    <p className="font-mono font-bold text-teal-700">
                      {spec.barcode}
                    </p>
                    <p className="text-slate-600 mt-0.5">
                      SNOMED CT: {spec.snomed_code} • {spec.handled_by}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {spec.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Input Hasil PK & Synoptic PA */}
      {activeTab === 'entry' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-6 shadow-2xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Form Input Patologi Klinik (Kuantitatif)
            </h2>
            <p className="text-xs text-slate-500">
              Dapat memicu simulasi alat analyzer melalui{' '}
              <code className="font-mono text-teal-700">
                POST /api/lis/simulate
              </code>
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nilai Numerik Hemoglobin (g/dL)
              </label>
              <input
                type="number"
                step="0.1"
                value={numericResult}
                onChange={(e) => setNumericResult(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono focus:border-teal-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `[Starter Preview] Draft hasil PK (${numericResult} g/dL) siap dikirim sebagai FHIR DiagnosticReport.`
                )
              }
              className="px-4 py-2.5 rounded-xl bg-sky-700 text-white text-sm font-semibold hover:bg-sky-800"
            >
              Simpan Draft Hasil PK
            </button>
          </div>

          <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-6 shadow-2xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Form Laporan Sinoptik Patologi Anatomi (JSONB)
            </h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nottingham Histologic Grade
              </label>
              <input
                type="text"
                value={synopticGrade}
                onChange={(e) => setSynopticGrade(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFeedback(
                  `[Starter Preview] Synoptic PA "${synopticGrade}" siap disimpan ke kolom synoptic_data (JSONB).`
                )
              }
              className="px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
            >
              Simpan Draft Synoptic PA
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Validasi / Sign-Off Dokter Spesialis Patologi */}
      {activeTab === 'signoff' && (
        <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-6 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Otorisasi & Sign-Off Dokter Spesialis Patologi
              </h2>
              <p className="text-xs text-slate-500">
                Gunakan Simulasi Role Switcher di pojok kanan atas untuk menguji
                hak akses{' '}
                <span className="font-semibold">Dokter Spesialis Patologi</span>.
              </p>
            </div>
            {!canSignOff && (
              <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                Role saat ini ({currentRole}) hanya mode baca
              </span>
            )}
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {MOCK_LAB_ORDERS.map((order) => (
              <div
                key={order.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="font-mono text-xs font-bold text-teal-700">
                    {order.order_number}
                  </p>
                  <p className="text-sm font-semibold text-slate-900">
                    {order.patient?.full_name} — {order.loinc_test?.test_name}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!canSignOff}
                  onClick={() =>
                    setFeedback(
                      `[Starter Preview] Order ${order.order_number} disahkan (FINAL) oleh ${identity.actorName}.`
                    )
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors',
                    canSignOff
                      ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  )}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Sign-Off Final
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
