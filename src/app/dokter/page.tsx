'use client';

import React, { useState } from 'react';
import {
  ClipboardList,
  FileCheck2,
  Printer,
  Send,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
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
 * File ini adalah kerangka awal siap kembang. Anggota 1 bebas memodifikasi
 * dan menambah komponen di dalam folder `src/app/dokter/` saja.
 */
export default function DokterPortalPage() {
  const { currentRole, identity } = useUserRole();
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
      `[Starter Preview] Order LOINC ${selectedLoinc} (${priority.toUpperCase()}) oleh ${identity.actorName}. Anggota 1 akan menghubungkan form ini ke POST /api/orders.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Sandbox Notice */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-full">
            <Stethoscope className="h-3.5 w-3.5" />
            Sandbox Anggota 1 • src/app/dokter/
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-2">
            Portal Dokter Pengirim (CPOE Patologi)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Pembuatan permintaan pemeriksaan patologi berbasis LOINC, pemantauan
            hasil pasien, dan pencetakan laporan diagnostik.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
          <p className="text-slate-500">Masuk sebagai:</p>
          <p className="font-bold text-slate-900">{identity.actorName}</p>
          <p className="text-teal-700 font-medium">{currentRole}</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('cpoe')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors',
            activeTab === 'cpoe'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          )}
        >
          <ClipboardList className="h-4 w-4" />
          Form Order CPOE Patologi
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors',
            activeTab === 'history'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          )}
        >
          <FileCheck2 className="h-4 w-4" />
          Riwayat Hasil Lab Pasien
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('print')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors',
            activeTab === 'print'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          )}
        >
          <Printer className="h-4 w-4" />
          Cetak Laporan PDF
        </button>
      </div>

      {/* Tab 1: Form Order CPOE */}
      {activeTab === 'cpoe' && (
        <form
          onSubmit={handleStarterSubmit}
          className="rounded-2xl bg-white/90 border border-slate-200/80 p-6 shadow-2xs space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Permintaan Pemeriksaan Patologi Baru (CPOE)
              </h2>
              <p className="text-xs text-slate-500">
                Kerangka form siap dihubungkan ke endpoint{' '}
                <code className="font-mono text-teal-700">POST /api/orders</code>
              </p>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
              FHIR R4 ServiceRequest
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pilih Pasien (Nomor RM)
              </label>
              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              >
                {MOCK_PATIENTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.mrn} — {p.full_name} ({p.gender === 'male' ? 'L' : 'P'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Prioritas Klinis
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as 'routine' | 'urgent' | 'stat')
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="routine">Routine (Reguler)</option>
                <option value="urgent">Urgent (Segera)</option>
                <option value="stat">STAT (Cito / Gawat Darurat)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Katalog Pemeriksaan Standar LOINC
            </label>
            <select
              value={selectedLoinc}
              onChange={(e) => setSelectedLoinc(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            >
              {MOCK_LOINC_CATALOG.map((item) => (
                <option key={item.code} value={item.code}>
                  [{item.pathology_type.toUpperCase()}] LOINC {item.code} —{' '}
                  {item.test_name}
                </option>
              ))}
            </select>
            {selectedLoincObj && (
              <p className="text-xs text-slate-500 mt-1.5">
                Spesimen standar:{' '}
                <span className="font-semibold text-slate-700">
                  {selectedLoincObj.specimen_name}
                </span>{' '}
                (SNOMED CT:{' '}
                <span className="font-mono">
                  {selectedLoincObj.snomed_specimen_code}
                </span>
                )
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Indikasi & Catatan Klinis
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tuliskan diagnosis kerja, gejala klinis, atau lokasi biopsi jaringan..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          {previewMessage && (
            <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-xs text-teal-900 font-medium">
              {previewMessage}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors"
            >
              <Send className="h-4 w-4" />
              Kirim Order CPOE
            </button>
          </div>
        </form>
      )}

      {/* Tab 2: Riwayat Hasil Lab Pasien */}
      {activeTab === 'history' && (
        <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Riwayat Hasil Pemeriksaan Pasien
              </h2>
              <p className="text-xs text-slate-500">
                Data starter siap disambungkan ke query Supabase / GET /api/orders
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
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
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-teal-700">
                        {order.order_number}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {order.patient?.full_name}
                      </span>
                      {isCritical && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          <ShieldAlert className="h-3 w-3" />
                          CRITICAL VALUE
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {order.loinc_test?.test_name} (LOINC {order.loinc_code})
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Order dibuat: {formatDateTime(order.created_at)}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-sm font-bold text-slate-900">
                      {result ? result.result_value : 'Menunggu Hasil Lab'}
                    </p>
                    <p className="text-xs text-slate-500 capitalize">
                      Status Order: {order.status.replace('_', ' ')}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Cetak Laporan PDF */}
      {activeTab === 'print' && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Pratinjau Laporan Hasil Patologi (Siap Cetak PDF)
              </h2>
              <p className="text-xs text-slate-500">
                Gunakan tombol Cetak untuk mencetak atau menyimpan sebagai PDF
                melalui dialog browser.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" />
              Cetak / Simpan PDF
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 p-5 bg-slate-50/50 space-y-3 text-sm">
            <div className="flex justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="font-bold text-slate-900">
                  RS PENDIDIKAN SIMRS PATOLOGI
                </p>
                <p className="text-xs text-slate-500">
                  Laporan Diagnostik Berstandar HL7 FHIR R4 & LOINC
                </p>
              </div>
              <div className="text-right text-xs">
                <p className="font-mono font-semibold">ORD-PAT-2026-0001</p>
                <p className="text-slate-500">RM-2026-001 • Budi Santoso</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Pemeriksaan (LOINC 10839-9)</p>
                <p className="font-semibold text-slate-900">
                  Troponin I.cardiac
                </p>
              </div>
              <div>
                <p className="text-slate-500">Hasil Pengukuran</p>
                <p className="font-bold text-rose-700">
                  1.85 ng/mL (CRITICAL HIGH)
                </p>
              </div>
              <div>
                <p className="text-slate-500">Penanggung Jawab</p>
                <p className="font-semibold text-slate-900">
                  dr. Maya Indriani, Sp.PK
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
