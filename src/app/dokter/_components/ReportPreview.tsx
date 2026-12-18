'use client';

import React from 'react';
import Image from 'next/image';
import { FileWarning, Printer } from 'lucide-react';
import { ReportQrCode } from '@/components/ReportQrCode';
import { cn, formatDateTime } from '@/lib/utils';
import { recordDokterAudit } from '../_lib/data';
import {
  calculateAge,
  FLAG_META,
  formatDateOnly,
  formatReferenceRange,
  genderLabel,
  isCriticalFlag,
  PATHOLOGY_LABEL,
  PRIORITY_META,
} from '../_lib/format';
import type { OrderRecord } from '../_lib/types';
import { SynopticTable } from './SynopticTable';

const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 12mm; }
  html, body { background: #ffffff !important; }
  main { padding: 0 !important; max-width: none !important; }
  /* Kertas A4 lebih sempit dari layar: laporan memakai lebar penuh halaman. */
  .dokter-report-wrap { max-width: none !important; }
  .dokter-report {
    box-shadow: none !important;
    border: none !important;
    border-radius: 0 !important;
    /* Sisakan ruang kiri untuk garis aksen agar teks tidak tertutup / terpotong. */
    padding: 0 0 0 18px !important;
    overflow: visible !important;
  }
  .dokter-report * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  /* Aturan global "header { display: none }" ikut menyembunyikan kop surat. */
  .dokter-report header { display: flex !important; }
  /* Jangan memotong blok di tengah halaman. */
  .dokter-report header,
  .dokter-report tr,
  .dokter-report footer,
  .dokter-report .report-avoid-break { break-inside: avoid; page-break-inside: avoid; }
  .dokter-report h3 { break-after: avoid; page-break-after: avoid; }
}
`;

/**
 * Pratinjau Laporan Diagnostik Patologi resmi (kop RS, identitas pasien,
 * LOINC, nilai rujukan, hasil / sinoptik PA, catatan patolog, penandatangan)
 * yang rapi ketika dicetak atau disimpan sebagai PDF via `window.print()`.
 */
export function ReportPreview({
  orders,
  selectedId,
  onSelect,
  actorName,
  actorRole,
}: {
  orders: OrderRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  actorName: string;
  actorRole: string;
}) {
  const printable = orders.filter((o) => o.result);
  const order = printable.find((o) => o.id === selectedId) ?? printable[0] ?? null;

  const handlePrint = async () => {
    if (!order) return;
    await recordDokterAudit({
      actorName,
      actorRole,
      action: 'PRINT_DIAGNOSTIC_REPORT',
      resourceType: 'lab_results',
      resourceId: order.result?.fhir_diagnostic_report_id ?? order.result?.id ?? order.id,
      metadata: { order_number: order.order_number, version: order.result?.version },
    });
    window.print();
  };

  if (!order || !order.result) {
    return (
      <div className="card-elevated p-10 text-center space-y-2">
        <FileWarning className="h-8 w-8 mx-auto text-[var(--color-muted)]" />
        <p className="text-sm font-semibold text-[var(--color-ink)]">
          Belum ada hasil yang dapat dicetak
        </p>
        <p className="text-xs text-[var(--color-muted)]">
          Laporan tersedia setelah laboratorium mengirim hasil pemeriksaan.
        </p>
      </div>
    );
  }

  const result = order.result;
  const patient = order.patient;
  const test = order.loinc_test;
  const anatomical = test?.pathology_type === 'anatomical';
  const verified = Boolean(result.verified_by);
  const critical = isCriticalFlag(result.abnormal_flag);

  return (
    <div className="dokter-report-wrap space-y-4 max-w-3xl">
      <style>{PRINT_CSS}</style>

      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-64 flex-1">
          <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
            Pilih laporan
          </label>
          <select
            value={order.id}
            onChange={(e) => onSelect(e.target.value)}
            className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm"
          >
            {printable.map((o) => (
              <option key={o.id} value={o.id}>
                {o.order_number} — {o.patient?.full_name} — {o.loinc_test?.test_name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handlePrint}
          className="h-10 px-4 rounded-[var(--radius-control)] bg-[var(--color-ink)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" />
          Cetak / Simpan PDF
        </button>
      </div>

      <article className="dokter-report relative card-elevated p-6 sm:p-8 pl-8 sm:pl-10 space-y-6 bg-white overflow-hidden">
        <div aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[var(--color-accent)]" />
        <div aria-hidden="true" className="absolute inset-y-0 left-2.5 w-px bg-[var(--color-accent)]/40" />

        {!verified && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <span className="text-5xl font-bold text-[var(--color-warn)]/15 -rotate-12 select-none">
              Hasil Sementara
            </span>
          </div>
        )}

        {/* Kop Surat Resmi RS */}
        <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-[var(--color-accent)] pb-4">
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
                Jl. Kesehatan No. 45, Jakarta — ISO 15189, Terakreditasi KARS
              </p>
            </div>
          </div>
          <div className="sm:text-right text-xs">
            <p className="font-bold text-[var(--color-accent)]">
              LAPORAN {anatomical ? 'PATOLOGI ANATOMI' : 'PATOLOGI KLINIK'}
            </p>
            <p className="font-mono font-semibold text-[var(--color-ink)] mt-1">
              {order.order_number}
            </p>
            <p className="font-mono text-[var(--color-muted)]">{patient?.mrn}</p>
          </div>
        </header>

        {/* Identitas pasien & order */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-xs">
          {(
            [
              ['Nama Pasien', patient?.full_name ?? '-'],
              ['No. Rekam Medis', patient?.mrn ?? '-'],
              [
                'Tgl Lahir / Usia',
                patient
                  ? `${formatDateOnly(patient.birth_date)} (${calculateAge(patient.birth_date)} th)`
                  : '-',
              ],
              [
                'Jenis Kelamin / Gol. Darah',
                patient ? `${genderLabel(patient.gender)} / ${patient.blood_type ?? '-'}` : '-',
              ],
              ['Dokter Pengirim', order.doctor_name],
              ['Prioritas', PRIORITY_META[order.priority].label],
              ['Waktu Order', formatDateTime(order.created_at)],
              ['Spesimen Diterima', formatDateTime(order.specimen?.received_at)],
              ['Jenis Spesimen', test?.specimen_name ?? '-'],
              [
                'Kode SNOMED CT',
                order.specimen?.snomed_code ?? test?.snomed_specimen_code ?? '-',
              ],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <span className="w-36 shrink-0 text-[var(--color-muted)]">{label}</span>
              <span className="font-medium text-[var(--color-ink)]">: {value}</span>
            </div>
          ))}
          {order.clinical_notes && (
            <div className="flex gap-2 sm:col-span-2">
              <span className="w-36 shrink-0 text-[var(--color-muted)]">Indikasi Klinis</span>
              <span className="text-[var(--color-ink)]">: {order.clinical_notes}</span>
            </div>
          )}
        </section>

        {/* Hasil pemeriksaan */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold text-[var(--color-ink-2)]">
            Hasil Pemeriksaan — {test ? PATHOLOGY_LABEL[test.pathology_type] : ''}
          </h3>
          <table className="w-full text-xs border border-[var(--color-rule)]">
            <thead className="bg-[var(--color-paper)] text-[var(--color-ink-2)]">
              <tr>
                <th className="text-left px-3 py-2 font-semibold">Kode LOINC</th>
                <th className="text-left px-3 py-2 font-semibold">Pemeriksaan</th>
                <th className="text-left px-3 py-2 font-semibold">Hasil</th>
                <th className="text-left px-3 py-2 font-semibold">Nilai Rujukan</th>
                <th className="text-left px-3 py-2 font-semibold">Flag</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-[var(--color-rule)] align-top">
                <td className="px-3 py-2 font-mono">{order.loinc_code}</td>
                <td className="px-3 py-2">{test?.test_name ?? '-'}</td>
                <td
                  className={cn(
                    'px-3 py-2 font-mono font-bold',
                    critical ? 'text-[var(--color-critical)]' : 'text-[var(--color-ink)]'
                  )}
                >
                  {result.result_value}
                </td>
                <td className="px-3 py-2 font-mono">{formatReferenceRange(test)}</td>
                <td
                  className={cn(
                    'px-3 py-2 font-bold',
                    critical
                      ? 'text-[var(--color-critical)]'
                      : result.abnormal_flag === 'normal'
                        ? 'text-[var(--color-accent)]'
                        : 'text-[var(--color-warn)]'
                  )}
                >
                  {FLAG_META[result.abnormal_flag].short} · {FLAG_META[result.abnormal_flag].label}
                </td>
              </tr>
            </tbody>
          </table>

          {critical && (
            <p className="text-[11px] font-semibold text-[var(--color-critical)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] px-3 py-2">
              NILAI KRITIS — telah dilaporkan kepada dokter pengirim sesuai protokol read-back
              KARS.
            </p>
          )}

          {anatomical && result.synoptic_data && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--color-ink-2)]">
                Laporan Sinoptik (Protokol Terstruktur)
              </p>
              <SynopticTable data={result.synoptic_data} />
            </div>
          )}

          {anatomical &&
            (Boolean(result.synoptic_data?.slide_image_data_url) ||
              order.loinc_code === '22637-3') && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--color-ink-2)]">
                  Dokumentasi Mikroskopis (Preparat Patologi Anatomi)
                </p>
                <div className="report-avoid-break relative h-52 w-full rounded-lg overflow-hidden border border-[var(--color-rule)]">
                  <Image
                    src={
                      result.synoptic_data?.slide_image_data_url ||
                      '/images/histopathology-breast.jpg'
                    }
                    alt="Dokumentasi mikroskopis histopatologi"
                    fill
                    unoptimized={Boolean(
                      result.synoptic_data?.slide_image_data_url?.startsWith(
                        'data:'
                      )
                    )}
                    sizes="(max-width: 768px) 100vw, 680px"
                    className="object-cover"
                  />
                </div>
                {result.synoptic_data?.slide_caption && (
                  <p className="text-[11px] text-[var(--color-muted)]">
                    {result.synoptic_data.slide_caption}
                  </p>
                )}
              </div>
            )}

          {result.pathologist_notes && (
            <div className="text-xs">
              <p className="font-semibold text-[var(--color-ink-2)]">Catatan / Kesimpulan Patolog</p>
              <p className="mt-0.5 text-[var(--color-ink)] leading-relaxed">
                {result.pathologist_notes}
              </p>
            </div>
          )}
        </section>

        {/* Footer verifikasi */}
        <footer className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 border-t border-[var(--color-rule)] pt-5">
          <div className="flex items-center gap-3">
            <ReportQrCode
              value={`SIMRS-VERIFIED:${order.order_number}:${result.fhir_diagnostic_report_id ?? result.id}:v${result.version}`}
            />
            <div className="text-xs text-[var(--color-muted)] space-y-0.5">
              <p className="font-semibold text-[var(--color-ink)]">
                {verified ? 'Verifikasi Elektronik Sah' : 'Belum Diverifikasi'}
              </p>
              <p>FHIR DiagnosticReport: {result.fhir_diagnostic_report_id ?? '-'}</p>
              <p>FHIR ServiceRequest: {order.fhir_service_request_id ?? '-'}</p>
              <p className="text-[11px]">
                Versi laporan {result.version}, dicetak {formatDateTime(new Date().toISOString())}
              </p>
            </div>
          </div>

          <div className="relative flex items-center gap-4 sm:justify-end">
            {verified && (
              <Image
                src="/images/stempel-patologi.jpg"
                alt="Stempel Resmi Laboratorium Patologi"
                width={92}
                height={92}
                className="object-contain mix-blend-multiply opacity-85 -rotate-6 select-none"
              />
            )}
            <div className="text-right text-xs">
              <p className="text-[var(--color-muted)]">
                {verified ? `Jakarta, ${formatDateOnly(result.verified_at)}` : 'Penanggung Jawab'}
              </p>
              <p className="font-bold text-[var(--color-ink)] mt-7">
                {result.verified_by ?? '(menunggu sign-off)'}
              </p>
              <p className="text-[var(--color-muted)]">Dokter Spesialis Patologi</p>
            </div>
          </div>
        </footer>

        <p className="text-[10px] text-center text-[var(--color-muted)]">
          Dokumen ini bersifat rahasia medis. Hasil laboratorium harus diinterpretasikan bersama
          kondisi klinis pasien.
        </p>
      </article>
    </div>
  );
}
