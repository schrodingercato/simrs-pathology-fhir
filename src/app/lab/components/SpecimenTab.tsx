'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Clock,
  Printer,
  Search,
  TestTube2,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { SpecimenBarcode } from '@/components/SpecimenBarcode';
import { evaluateTatStatus } from '@/lib/clinical';
import { isEligibleSpecimen } from '@/app/api/lis/eligibility-client';
import { isSupabaseConfigured } from '@/lib/supabase';
import { cn, formatDateTime } from '@/lib/utils';
import type {
  LabOrder,
  OrderStatus,
  Specimen,
  SpecimenStatus,
} from '@/types/simrs';
import {
  defaultSpecimenBarcodeForOrder,
  ORDER_STATUS_BADGE,
  ORDER_STATUS_LABEL,
  PRIORITY_BADGE,
  SPECIMEN_STATUS_BADGE,
  SPECIMEN_STATUS_OPTIONS,
} from './lab-helpers';

export const workbenchDemoSpecimens = new Map<string, Specimen>();

interface SpecimenTabProps {
  orders: LabOrder[];
  specimens: Specimen[];
  onSpecimenRecorded: (specimen: Specimen, nextOrderStatus: OrderStatus) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function SpecimenTab({
  orders,
  specimens,
  onSpecimenRecorded,
  onNotify,
}: SpecimenTabProps) {
  const { identity } = useUserRole();

  const preAnalyticOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.status === 'ordered' || order.status === 'specimen_collected' || order.status === 'rejected'
      ),
    [orders]
  );

  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    () => preAnalyticOrders[0]?.id ?? ''
  );
  const [barcodeInput, setBarcodeInput] = useState<string>(() => {
    const firstOrder = preAnalyticOrders[0];
    if (!firstOrder) return 'SPEC-2026-0003';
    const existing = specimens.find((s) => s.order_id === firstOrder.id);
    return existing?.barcode ?? defaultSpecimenBarcodeForOrder(firstOrder);
  });
  const [specimenStatus, setSpecimenStatus] =
    useState<SpecimenStatus>('acceptable');
  const [rejectionReason, setRejectionReason] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const effectiveSelectedOrderId = selectedOrderId;

  const selectedOrder =
    preAnalyticOrders.find((o) => o.id === effectiveSelectedOrderId) ?? null;

  const filteredQueue = useMemo(() => {
    if (!searchQuery.trim()) return preAnalyticOrders;
    const q = searchQuery.toLowerCase();
    return preAnalyticOrders.filter(
      (o) =>
        o.order_number.toLowerCase().includes(q) ||
        (o.patient?.full_name ?? '').toLowerCase().includes(q) ||
        (o.patient?.mrn ?? '').toLowerCase().includes(q) ||
        (o.loinc_test?.test_name ?? o.loinc_code).toLowerCase().includes(q)
    );
  }, [preAnalyticOrders, searchQuery]);

  const handleSelectOrder = (order: LabOrder) => {
    setSelectedOrderId(order.id);
    setValidationError(null);
    setSpecimenStatus('acceptable');
    setRejectionReason('');
    const usedBarcode = specimens.some((s) => s.order_id === order.id);
    setBarcodeInput(usedBarcode ? '' : defaultSpecimenBarcodeForOrder(order));
  };

  const handleBarcodeChange = (value: string) => {
    setBarcodeInput(value);
    setValidationError(null);
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return;

    const matchedSpecimen = specimens.find(
      (s) => s.barcode.toLowerCase() === trimmed
    );
    if (matchedSpecimen) {
      const matchedOrder = preAnalyticOrders.find(
        (o) => o.id === matchedSpecimen.order_id
      );
      if (matchedOrder) {
        handleSelectOrder(matchedOrder);
        setBarcodeInput(value);
        return;
      }
    }

    const matchedOrderByNumber = preAnalyticOrders.find(
      (o) => o.order_number.toLowerCase() === trimmed
    );
    if (matchedOrderByNumber) {
      handleSelectOrder(matchedOrderByNumber);
      setBarcodeInput(value);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!selectedOrder) {
      setValidationError('Pilih order pemeriksaan dari antrean terlebih dahulu.');
      return;
    }

    if (!barcodeInput.trim()) {
      setValidationError('Scan atau masukkan nomor barcode spesimen.');
      return;
    }

    if (specimenStatus !== 'acceptable' && !rejectionReason.trim()) {
      setValidationError(
        'Alasan penolakan wajib diisi untuk spesimen yang tidak layak.'
      );
      return;
    }

    const snomedCode = selectedOrder.loinc_test?.snomed_specimen_code ?? '122575003';

    setSubmitting(true);
    try {
      const response = await fetch('/api/orders/specimens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: selectedOrder.id,
          barcode: barcodeInput.trim(),
          snomed_code: snomedCode,
          status: specimenStatus,
          rejection_reason:
            specimenStatus === 'acceptable'
              ? undefined
              : rejectionReason.trim() || undefined,
          handled_by: identity.actorName,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        const message = response.status === 401
          ? 'Autentikasi diperlukan untuk mencatat spesimen. Isian tetap tersedia.'
          : 'Akun ini tidak memiliki izin mencatat spesimen. Isian tetap tersedia.';
        setValidationError(message);
        onNotify('error', message);
        return;
      }
      const json = (await response.json()) as {
        data?: Specimen;
        order_status?: OrderStatus;
        source?: string;
        error?: string;
        detail?: string;
      };

      if (!response.ok || !json.data || !json.order_status) {
        const msg = json.error ?? json.detail ?? 'Gagal menyimpan validasi spesimen.';
        setValidationError(msg);
        onNotify('error', msg);
        return;
      }

      if (json.source === 'mock-fallback') {
        workbenchDemoSpecimens.set(json.data.id, json.data);
      }
      onSpecimenRecorded(json.data, json.order_status);
      setBarcodeInput('');
      setRejectionReason('');
      const destination = json.source === 'mock-fallback'
        ? 'tercatat untuk sesi demo ini'
        : 'tersimpan di Supabase';
      onNotify(
        'success',
        `Spesimen ${json.data.barcode} ${destination} dengan kualitas ${json.data.status}. ${isEligibleSpecimen(json.data, snomedCode) ? 'Spesimen layak untuk analitik.' : 'Spesimen ini diblokir dari analitik.'} Status order ${ORDER_STATUS_LABEL[json.order_status]}.`
      );
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat mengirim validasi spesimen.';
      setValidationError(msg);
      onNotify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const activeSnomedCode =
    selectedOrder?.loinc_test?.snomed_specimen_code ?? '122575003';
  const activeSpecimenName =
    selectedOrder?.loinc_test?.specimen_name ?? 'Spesimen Patologi';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Kolom Kiri (7 cols): Antrean Order Pre-Analitik + Spesimen Terdaftar */}
      <div className="lg:col-span-7 space-y-6">
        <div className="card-elevated overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--color-rule)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--color-ink)]">
                Antrean Order Pre-Analitik ({preAnalyticOrders.length})
              </h2>
              <p className="text-xs text-[var(--color-muted)] mt-0.5">
                Pilih order baru, order yang sudah menerima spesimen, atau order ditolak untuk pengambilan ulang.
              </p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="h-3.5 w-3.5 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari pasien, RM, order..."
                className="w-full h-9 pl-8 pr-3 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] text-xs text-[var(--color-ink)]"
              />
            </div>
          </div>

          <div className="divide-y divide-[var(--color-rule)]">
            {filteredQueue.map((order) => {
              const isSelected = order.id === selectedOrder?.id;
              const tat = evaluateTatStatus(
                order.created_at,
                order.priority,
                order.status
              );
              const linkedSpecimen = specimens.find(
                (s) => s.order_id === order.id
              );

              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => handleSelectOrder(order)}
                  className={cn(
                    'w-full text-left px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-[var(--color-accent-soft)]/70'
                      : 'hover:bg-[var(--color-paper)]'
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[var(--color-ink)]">
                        {order.order_number}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-md text-[11px] font-medium border capitalize',
                          PRIORITY_BADGE[order.priority]
                        )}
                      >
                        {order.priority}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[11px] font-medium border',
                          ORDER_STATUS_BADGE[order.status]
                        )}
                      >
                        {ORDER_STATUS_LABEL[order.status]}
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-[var(--color-ink)] truncate">
                      {order.patient?.full_name ?? 'Pasien'}{' '}
                      <span className="font-mono text-xs font-normal text-[var(--color-muted)]">
                        ({order.patient?.mrn ?? '-'})
                      </span>
                    </p>
                    <p className="text-xs text-[var(--color-ink-2)] truncate">
                      {order.loinc_code} —{' '}
                      {order.loinc_test?.test_name ?? 'Pemeriksaan Patologi'}
                    </p>
                    <p className="text-[11px] text-[var(--color-muted)]">
                      Spesimen: {order.loinc_test?.specimen_name ?? '-'} (SNOMED{' '}
                      <span className="font-mono">
                        {order.loinc_test?.snomed_specimen_code ?? '-'}
                      </span>
                      )
                    </p>
                  </div>

                  <div className="sm:text-right shrink-0 space-y-1">
                    <div className="inline-flex items-center gap-1 text-xs text-[var(--color-muted)] tabular-nums">
                      <Clock className="h-3 w-3" />
                      <span>
                        {tat.elapsedLabel} / {tat.targetLabel}
                      </span>
                    </div>
                    {linkedSpecimen && (
                      <p className="text-[11px] font-mono font-semibold text-[var(--color-accent)]">
                        {linkedSpecimen.barcode}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}

            {filteredQueue.length === 0 && (
              <div className="px-5 py-10 text-center text-xs text-[var(--color-muted)]">
                Tidak ada order pre-analitik yang sesuai.
              </div>
            )}
          </div>
        </div>

        {/* Daftar Spesimen Terdaftar */}
        <div className="card-elevated overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--color-rule)] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">
              Riwayat Spesimen Terdaftar ({specimens.length})
            </h2>
            <span className="text-[11px] text-[var(--color-muted)]">
              Klik untuk pratinjau barcode
            </span>
          </div>
          <div className="divide-y divide-[var(--color-rule)]">
            {specimens.map((spec) => {
              const linkedOrder = orders.find((o) => o.id === spec.order_id);
              return (
                <div
                  key={spec.id}
                  onClick={() => {
                    setBarcodeInput(spec.barcode);
                    if (
                      linkedOrder &&
                      (linkedOrder.status === 'ordered' ||
                        linkedOrder.status === 'specimen_collected')
                    ) {
                      handleSelectOrder(linkedOrder);
                      setBarcodeInput(spec.barcode);
                    }
                  }}
                  className="p-4 px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm hover:bg-[var(--color-paper)] cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-[var(--color-ink)]">
                      {spec.barcode}
                    </p>
                    <p className="text-xs text-[var(--color-muted)] mt-0.5">
                      <span className="font-mono">
                        {linkedOrder?.order_number ?? spec.order_id}
                      </span>{' '}
                      (SNOMED <span className="font-mono">{spec.snomed_code}</span>) —{' '}
                      {spec.handled_by ?? '-'}
                    </p>
                    {spec.rejection_reason && (
                      <p className="text-xs text-[var(--color-critical)] mt-1">
                        Alasan: {spec.rejection_reason}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-[var(--color-muted)] tabular-nums">
                      {formatDateTime(spec.received_at)}
                    </span>
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-xs font-medium border capitalize',
                        SPECIMEN_STATUS_BADGE[spec.status]
                      )}
                    >
                      Kualitas {spec.status}
                    </span>
                    <span className="text-xs font-medium text-[var(--color-ink-2)]">
                      {isEligibleSpecimen(spec, linkedOrder?.loinc_test?.snomed_specimen_code) ? 'Layak analitik' : 'Analitik diblokir'}
                    </span>
                  </div>
                </div>
              );
            })}
            {specimens.length === 0 && (
              <div className="px-5 py-8 text-center text-xs text-[var(--color-muted)]">
                Belum ada spesimen tercatat.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Kolom Kanan (5 cols): Form Scan/Input Barcode & Validasi Spesimen */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 card-elevated p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] pb-3.5">
          <div>
            <h2 className="text-base font-bold text-[var(--color-ink)] flex items-center gap-2">
              <TestTube2 className="h-4 w-4 text-[var(--color-accent)]" />
              Validasi Barcode Spesimen
            </h2>
            <p className="text-xs text-[var(--color-muted)] mt-0.5">
              Petugas aktif: <span className="font-semibold text-[var(--color-ink)]">{identity.actorName}</span>
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
            Order Target (Antrean Pre-Analitik)
          </label>
          <select
            value={selectedOrder?.id ?? ''}
            onChange={(e) => {
              const found = preAnalyticOrders.find(
                (o) => o.id === e.target.value
              );
              if (found) handleSelectOrder(found);
            }}
            className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
          >
            {preAnalyticOrders.length === 0 ? (
              <option value="">Tidak ada order pre-analitik</option>
            ) : (
              preAnalyticOrders.map((order) => (
                <option key={order.id} value={order.id}>
                  {order.order_number} — {order.patient?.full_name ?? 'Pasien'} ({order.status})
                </option>
              ))
            )}
          </select>
        </div>

        {selectedOrder && (
          <div className="rounded-[var(--radius-control)] bg-[var(--color-paper)] border border-[var(--color-rule)] px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--color-muted)]">Jenis Spesimen</span>
              <span className="font-semibold text-[var(--color-ink)] text-right">
                {activeSpecimenName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--color-muted)]">Kode SNOMED CT</span>
              <span className="font-mono font-semibold text-[var(--color-accent)]">
                {activeSnomedCode}
              </span>
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="specimen-barcode-input"
            className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5"
          >
            Scan / Input Barcode Spesimen
          </label>
          <div className="relative">
            <Barcode className="h-4 w-4 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="specimen-barcode-input"
              type="text"
              value={barcodeInput}
              onChange={(e) => handleBarcodeChange(e.target.value)}
              placeholder="Contoh: SPEC-2026-0003"
              className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] pl-9 pr-3 text-sm font-mono text-[var(--color-ink)]"
            />
          </div>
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
              className="no-print text-xs font-semibold text-[var(--color-accent)] inline-flex items-center gap-1 cursor-pointer hover:underline"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak label
            </button>
          </div>
          <SpecimenBarcode
            code={barcodeInput.trim() || 'SPEC-2026-0000'}
            snomedCode={activeSnomedCode}
            subtitle={
              selectedOrder
                ? `${selectedOrder.patient?.mrn ?? '-'} / ${selectedOrder.order_number}`
                : 'Instalasi Patologi — Pre-Analitik'
            }
          />
        </div>

        <div>
          <label
            htmlFor="specimen-status-select"
            className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5"
          >
            Kualitas Spesimen
          </label>
          <select
            id="specimen-status-select"
            value={specimenStatus}
            onChange={(e) => {
              setSpecimenStatus(e.target.value as SpecimenStatus);
              setValidationError(null);
            }}
            className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
          >
            {SPECIMEN_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {specimenStatus !== 'acceptable' && (
          <div>
            <label
              htmlFor="specimen-rejection-reason"
              className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5"
            >
              Alasan penolakan <span className="text-[var(--color-critical)]">(wajib)</span>
            </label>
            <textarea
              id="specimen-rejection-reason"
              aria-invalid={Boolean(validationError && !rejectionReason.trim())}
              rows={3}
              required
              value={rejectionReason}
              onChange={(e) => {
                setRejectionReason(e.target.value);
                setValidationError(null);
              }}
              placeholder={
                specimenStatus === 'rejected'
                  ? 'Tuliskan alasan penolakan spesimen (mis. tabung bocor, identitas tidak sesuai, sampel membeku)...'
                  : 'Catatan kondisi spesimen (mis. hemolisis ringan, volume < 1 mL)...'
              }
              className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
            />
          </div>
        )}

        {validationError && (
          <div role="alert" className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] px-3 py-2.5 text-xs text-[var(--color-critical)]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        <p className="text-xs text-[var(--color-muted)]">
          {isSupabaseConfigured ? 'Validasi dicatat di Supabase.' : 'Validasi dicatat untuk sesi demo ini.'}
        </p>
        <button
          type="submit"
          disabled={submitting || !selectedOrder}
          className="w-full h-10 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <CheckCircle2 className="h-4 w-4" />
          {submitting
            ? 'Menyimpan ke API...'
            : specimenStatus === 'rejected'
              ? 'Tolak & Catat Spesimen'
              : 'Simpan Validasi Spesimen'}
        </button>
      </form>
    </div>
  );
}
