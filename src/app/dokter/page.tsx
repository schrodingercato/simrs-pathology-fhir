'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { CheckCircle2, Printer, Send, User } from 'lucide-react';
import { ReportQrCode } from '@/components/ReportQrCode';
import { useUserRole } from '@/components/RoleProvider';
import {
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_LOINC_CATALOG,
  MOCK_PATIENTS,
} from '@/lib/mock-data';
import { cn, formatDateTime } from '@/lib/utils';

type DokterTab = 'workspace' | 'print';
type PrintSample = 'clinical' | 'anatomical';

function calculateAge(birthDate: string): number {
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return 0;
  const diff = Date.now() - dob.getTime();
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
}

/**
 * SANDBOX ANGGOTA 1: PORTAL DOKTER PENGIRIM (src/app/dokter/)
 * ----------------------------------------------------------------------------
 * Anggota 1 bebas mengembangkan komponen dan fitur di dalam `src/app/dokter/`.
 */
export default function DokterPortalPage() {
  const { identity } = useUserRole();
  const [activeTab, setActiveTab] = useState<DokterTab>('workspace');
  const [printSample, setPrintSample] = useState<PrintSample>('clinical');
  const [selectedPatientId, setSelectedPatientId] = useState(
    MOCK_PATIENTS[0].id
  );
  const [selectedLoinc, setSelectedLoinc] = useState(MOCK_LOINC_CATALOG[0].code);
  const [priority, setPriority] = useState<'routine' | 'urgent' | 'stat'>(
    'routine'
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<string | null>(null);

  const selectedPatient =
    MOCK_PATIENTS.find((p) => p.id === selectedPatientId) ?? MOCK_PATIENTS[0];
  const selectedLoincObj =
    MOCK_LOINC_CATALOG.find((item) => item.code === selectedLoinc) ??
    MOCK_LOINC_CATALOG[0];

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitFeedback(null);
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_id: selectedPatientId,
          doctor_name: identity.actorName,
          loinc_code: selectedLoinc,
          clinical_notes: notes,
          priority,
        }),
      });
      const json = (await response.json()) as {
        data?: { order_number?: string };
        error?: string;
      };
      if (!response.ok) {
        setSubmitFeedback(json.error ?? 'Gagal mengirim order.');
      } else {
        setSubmitFeedback(
          `Order ${json.data?.order_number ?? ''} berhasil dikirim untuk ${selectedPatient.full_name}.`
        );
        setNotes('');
      }
    } catch {
      setSubmitFeedback('Terjadi kesalahan jaringan saat mengirim order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-ink)]">
            Portal Dokter Pengirim
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            Buat permintaan pemeriksaan patologi dan tinjau hasil pasien.
          </p>
        </div>

        <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('workspace')}
            className={cn(
              'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'workspace'
                ? 'bg-[var(--color-accent)] text-white'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            )}
          >
            Order &amp; Riwayat
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('print')}
            className={cn(
              'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'print'
                ? 'bg-[var(--color-accent)] text-white'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            )}
          >
            Cetak Laporan
          </button>
        </div>
      </div>

      {activeTab === 'workspace' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Kolom Kiri (60% / 7 cols): Form Order CPOE */}
          <form
            onSubmit={handleSubmitOrder}
            className="lg:col-span-7 card-elevated p-6 space-y-5"
          >
            <div className="border-b border-[var(--color-rule)] pb-3.5">
              <h2 className="text-base font-bold text-[var(--color-ink)]">
                Buat Order Pemeriksaan
              </h2>
              <p className="text-xs text-[var(--color-muted)] mt-0.5">
                Lengkapi data klinis sebelum mengirim permintaan ke laboratorium.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Pasien
                </label>
                <select
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                >
                  {MOCK_PATIENTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.mrn} — {p.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Prioritas Klinis
                </label>
                <select
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as 'routine' | 'urgent' | 'stat')
                  }
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                >
                  <option value="routine">Routine (SLA 4 jam)</option>
                  <option value="urgent">Urgent (SLA 2 jam)</option>
                  <option value="stat">STAT / Cito (SLA 60 mnt)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Jenis Pemeriksaan (LOINC)
              </label>
              <select
                value={selectedLoinc}
                onChange={(e) => setSelectedLoinc(e.target.value)}
                className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
              >
                {MOCK_LOINC_CATALOG.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} — {item.test_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Catatan &amp; Indikasi Klinis
              </label>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tuliskan diagnosis kerja, gejala utama, atau lokasi jaringan biopsi..."
                className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)]"
              />
            </div>

            {submitFeedback && (
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-accent)] bg-[var(--color-accent-soft)] border border-[var(--color-accent-border)] px-3.5 py-2.5 rounded-[var(--radius-control)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{submitFeedback}</span>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Mengirim...' : 'Kirim Order'}
              </button>
            </div>
          </form>

          {/* Kolom Kanan (40% / 5 cols): Identitas Pasien & Riwayat Terbaru */}
          <div className="lg:col-span-5 space-y-5">
            <div className="card-elevated p-5 space-y-4">
              <div className="flex items-center gap-3 border-b border-[var(--color-rule)] pb-3">
                <div className="h-9 w-9 rounded-full bg-[var(--color-paper-2)] text-[var(--color-ink-2)] flex items-center justify-center shrink-0">
                  <User className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[var(--color-ink)]">
                    Identitas Pasien Aktif
                  </h2>
                  <p className="text-xs font-mono text-[var(--color-muted)]">
                    {selectedPatient.mrn}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[var(--color-muted)]">Nama lengkap</dt>
                  <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                    {selectedPatient.full_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--color-muted)]">Usia / JK</dt>
                  <dd className="font-medium text-[var(--color-ink)] mt-0.5">
                    {calculateAge(selectedPatient.birth_date)} th (
                    {selectedPatient.gender === 'male' ? 'Laki-laki' : 'Perempuan'}
                    )
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--color-muted)]">Golongan darah</dt>
                  <dd className="font-mono font-semibold text-[var(--color-ink)] mt-0.5">
                    {selectedPatient.blood_type ?? '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--color-muted)]">Spesimen tes</dt>
                  <dd className="font-medium text-[var(--color-ink)] mt-0.5">
                    {selectedLoincObj.specimen_name}
                  </dd>
                </div>
              </dl>

              <div className="rounded-[var(--radius-control)] bg-[var(--color-paper)] border border-[var(--color-rule)] px-3 py-2 text-xs text-[var(--color-muted)] flex items-center justify-between">
                <span>Kode Spesimen SNOMED CT</span>
                <span className="font-mono font-semibold text-[var(--color-ink)]">
                  {selectedLoincObj.snomed_specimen_code}
                </span>
              </div>
            </div>

            <div className="card-elevated overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[var(--color-rule)]">
                <h2 className="text-sm font-bold text-[var(--color-ink)]">
                  Riwayat Order Terbaru
                </h2>
              </div>
              <div className="divide-y divide-[var(--color-rule)]">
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
                      className="px-5 py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--color-ink)] truncate">
                          {order.patient?.full_name}
                        </p>
                        <p className="text-xs text-[var(--color-muted)] truncate mt-0.5">
                          {order.loinc_test?.test_name}
                        </p>
                        <p className="text-[11px] text-[var(--color-muted)] mt-0.5">
                          {formatDateTime(order.created_at)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={cn(
                            'inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                            isCritical
                              ? 'bg-[var(--color-critical-soft)] text-[var(--color-critical)] border-[var(--color-critical-rule)]'
                              : 'bg-[var(--color-paper)] text-[var(--color-ink-2)] border-[var(--color-rule)]'
                          )}
                        >
                          {isCritical
                            ? 'Critical Value'
                            : result
                              ? 'Selesai'
                              : order.status.replace('_', ' ')}
                        </span>
                        {result && (
                          <p className="text-xs font-mono font-semibold text-[var(--color-ink)] mt-1 tabular-nums">
                            {result.result_value}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'print' && (
        <div className="space-y-4 max-w-3xl">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1">
              <button
                type="button"
                onClick={() => setPrintSample('clinical')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer',
                  printSample === 'clinical'
                    ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                    : 'text-[var(--color-muted)]'
                )}
              >
                Contoh Patologi Klinik
              </button>
              <button
                type="button"
                onClick={() => setPrintSample('anatomical')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer',
                  printSample === 'anatomical'
                    ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                    : 'text-[var(--color-muted)]'
                )}
              >
                Contoh Patologi Anatomi (Slide H&amp;E)
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-4 rounded-[var(--radius-control)] bg-[var(--color-ink)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak / Simpan PDF
            </button>
          </div>

          <div className="relative card-elevated p-6 sm:p-8 pl-8 sm:pl-10 space-y-6 bg-white overflow-hidden">
            {/* Aksen garis kop surat medis (mengikuti template kop-rs) */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1.5 bg-[var(--color-accent)]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-2.5 w-px bg-[var(--color-accent)]/40"
            />

            {/* Kop Surat Resmi RS */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-[var(--color-accent)] pb-4">
              <div className="flex items-start gap-3.5">
                <div className="h-14 w-14 rounded-lg border border-[var(--color-rule)] bg-white overflow-hidden flex items-center justify-center shrink-0">
                  <Image
                    src="/images/logo-rs.jpg"
                    alt="Logo RS Pendidikan SIMRS Patologi"
                    width={56}
                    height={56}
                    className="object-contain p-1"
                  />
                </div>
                <div>
                  <p className="text-base font-bold text-[var(--color-ink)] leading-tight">
                    RS PENDIDIKAN SIMRS PATOLOGI
                  </p>
                  <p className="text-xs font-semibold text-[var(--color-accent)] mt-0.5">
                    Departemen Patologi &amp; Laboratorium Diagnostik
                  </p>
                  <p className="text-[11px] text-[var(--color-muted)] mt-1">
                    Jl. Kesehatan No. 45, Jakarta • ISO 15189 • KARS Accredited
                  </p>
                </div>
              </div>

              <div className="sm:text-right text-xs">
                <p className="font-bold text-[var(--color-accent)]">
                  LAPORAN DIAGNOSTIK PATOLOGI
                </p>
                <p className="font-mono font-semibold text-[var(--color-ink)] mt-1">
                  {printSample === 'clinical'
                    ? 'ORD-PAT-2026-0001'
                    : 'ORD-PAT-2026-0002'}
                </p>
                <p className="font-mono text-[var(--color-muted)]">
                  {printSample === 'clinical' ? 'RM-2026-001' : 'RM-2026-002'}
                </p>
              </div>
            </div>

            {printSample === 'clinical' ? (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-[var(--color-muted)]">Pasien</dt>
                  <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                    Budi Santoso (RM-2026-001)
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--color-muted)]">
                    Dokter pengirim
                  </dt>
                  <dd className="text-[var(--color-ink)] mt-0.5">
                    dr. Aditya Pratama, Sp.JP
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--color-muted)]">
                    Pemeriksaan (LOINC 10839-9)
                  </dt>
                  <dd className="text-[var(--color-ink)] mt-0.5">
                    Troponin I.cardiac (Serum SST)
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--color-muted)]">
                    Hasil &amp; Nilai Rujukan (0.00 - 0.04 ng/mL)
                  </dt>
                  <dd className="font-mono font-bold text-[var(--color-critical)] mt-0.5">
                    1.85 ng/mL (CRITICAL HIGH)
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="space-y-4">
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <dt className="text-xs text-[var(--color-muted)]">Pasien</dt>
                    <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                      Siti Aminah Wijaya (RM-2026-002)
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--color-muted)]">
                      Pemeriksaan (LOINC 22637-3)
                    </dt>
                    <dd className="text-[var(--color-ink)] mt-0.5">
                      Biopsi Jaringan Payudara (Histopatologi)
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[var(--color-muted)]">
                      Kesimpulan Sinoptik
                    </dt>
                    <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                      Invasive Carcinoma of No Special Type (NST) — Nottingham Grade 2 (Score 6/9), ukuran 2.4 cm. Rekomendasi panel IHK: ER, PR, HER2, Ki-67.
                    </dd>
                  </div>
                </dl>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--color-ink-2)]">
                    Dokumentasi Mikroskopis (Pulasan H&amp;E)
                  </p>
                  <div className="relative h-52 w-full rounded-lg overflow-hidden border border-[var(--color-rule)]">
                    <Image
                      src="/images/histopathology-breast.jpg"
                      alt="Dokumentasi mikroskopis histopatologi payudara"
                      fill
                      sizes="(max-width: 768px) 100vw, 680px"
                      className="object-cover"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Footer Verifikasi QR + Stempel Resmi + Penandatangan */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 border-t border-[var(--color-rule)] pt-5">
              <div className="flex items-center gap-3">
                <ReportQrCode
                  value={`SIMRS-VERIFIED:${
                    printSample === 'clinical'
                      ? 'ORD-PAT-2026-0001'
                      : 'ORD-PAT-2026-0002'
                  }`}
                />
                <div className="text-xs text-[var(--color-muted)]">
                  <p className="font-semibold text-[var(--color-ink)]">
                    Verifikasi Elektronik Sah
                  </p>
                  <p>Pindai QR untuk validasi FHIR DiagnosticReport</p>
                  <p className="text-[10px] mt-1">
                    KARS Accredited • Confidential Medical Report
                  </p>
                </div>
              </div>

              <div className="relative flex items-center gap-4 sm:justify-end">
                <Image
                  src="/images/stempel-patologi.jpg"
                  alt="Stempel Resmi Laboratorium Patologi"
                  width={92}
                  height={92}
                  className="object-contain mix-blend-multiply opacity-85 -rotate-6 select-none"
                />
                <div className="text-right text-xs">
                  <p className="text-[var(--color-muted)]">Penanggung Jawab</p>
                  <p className="font-bold text-[var(--color-ink)] mt-7">
                    dr. Maya Indriani, Sp.PK
                  </p>
                  <p className="text-[var(--color-muted)]">
                    Dokter Spesialis Patologi
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
