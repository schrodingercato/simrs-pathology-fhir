'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  PhoneCall,
  Search,
  Send,
  X,
} from 'lucide-react';
import { PracticeDashboard } from '@/components/PracticeDashboard';
import { useUserRole } from '@/components/RoleProvider';
import {
  buildSatusehatServiceRequest,
  evaluateTatStatus,
} from '@/lib/clinical';
import { formatDateTime } from '@/lib/utils';
import type { AuditLog, LabOrder, LabResult } from '@/types/simrs';

interface DashboardTabsProps {
  orders: LabOrder[];
  results: LabResult[];
  auditLogs: AuditLog[];
  usingFallback: boolean;
}

const STATUS_LABEL: Record<string, string> = {
  ordered: 'Menunggu spesimen',
  specimen_collected: 'Spesimen diterima',
  in_progress: 'Sedang diperiksa',
  preliminary: 'Hasil awal',
  final: 'Final',
  amended: 'Revisi',
  rejected: 'Ditolak',
};

const STATUS_BADGE: Record<string, string> = {
  ordered: 'bg-sky-50 text-sky-700 border-sky-200',
  specimen_collected: 'bg-teal-50 text-teal-700 border-teal-200',
  in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
  preliminary: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  final: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amended: 'bg-slate-100 text-slate-700 border-slate-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
};

const PRIORITY_BADGE: Record<string, string> = {
  stat: 'bg-[var(--color-critical-soft)] text-[var(--color-critical)] border-[var(--color-critical-rule)]',
  urgent:
    'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[var(--color-warn-rule)]',
  routine:
    'bg-[var(--color-paper-2)] text-[var(--color-ink-2)] border-[var(--color-rule)]',
};

const TAT_STYLE: Record<string, string> = {
  completed: 'text-[var(--color-muted)]',
  on_track: 'text-emerald-700',
  warning: 'text-[var(--color-warn)] font-semibold',
  overdue: 'text-[var(--color-critical)] font-semibold',
};

interface ReadBackState {
  recipient: string;
  recordedAt: string;
}

interface SatusehatSyncResult {
  mode: string;
  satusehatResourceId: string;
  message?: string;
}

export function DashboardTabs({
  orders,
  results,
  auditLogs,
  usingFallback,
}: DashboardTabsProps) {
  const { mode, currentRole, identity } = useUserRole();
  const [activeTab, setActiveTab] = useState<'orders' | 'audit'>('orders');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<LabOrder | null>(null);
  const [modalTab, setModalTab] = useState<'clinical' | 'fhir'>('clinical');

  // State Read-Back Nilai Kritis (Standar KARS/JCI)
  const [readBackMap, setReadBackMap] = useState<Record<string, ReadBackState>>(
    {}
  );
  const [activeReadBackOrderId, setActiveReadBackOrderId] = useState<
    string | null
  >(null);
  const [readBackRecipient, setReadBackRecipient] = useState('');
  const [readBackConfirmed, setReadBackConfirmed] = useState(false);
  const [savingReadBack, setSavingReadBack] = useState(false);

  // State SATUSEHAT Sync per order
  const [syncMap, setSyncMap] = useState<Record<string, SatusehatSyncResult>>(
    {}
  );
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);

  const pendingCount = orders.filter((o) =>
    ['ordered', 'specimen_collected', 'in_progress', 'preliminary'].includes(
      o.status
    )
  ).length;
  const finalCount = orders.filter((o) => o.status === 'final').length;
  const criticalResults = results.filter(
    (r) =>
      r.abnormal_flag === 'critical_high' || r.abnormal_flag === 'critical_low'
  );

  const orderById = new Map(orders.map((o) => [o.id, o]));
  const resultByOrderId = new Map(results.map((r) => [r.order_id, r]));

  const filteredOrders = orders.filter((order) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      order.patient?.full_name.toLowerCase().includes(q) ||
      order.patient?.mrn.toLowerCase().includes(q) ||
      order.order_number.toLowerCase().includes(q) ||
      (order.loinc_test?.test_name ?? order.loinc_code)
        .toLowerCase()
        .includes(q)
    );
  });

  const primaryCta =
    currentRole === 'Dokter Pengirim'
      ? { href: '/dokter', label: 'Buat order pemeriksaan' }
      : { href: '/lab', label: 'Buka antrean laboratorium' };

  const selectedResult = selectedOrder
    ? resultByOrderId.get(selectedOrder.id)
    : undefined;

  const openOrderModal = (order: LabOrder) => {
    setSelectedOrder(order);
    setModalTab('clinical');
  };

  const handleConfirmReadBack = async (order: LabOrder, result: LabResult) => {
    if (!readBackRecipient.trim() || !readBackConfirmed) return;
    setSavingReadBack(true);
    try {
      await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorName: identity.actorName,
          actorRole: currentRole,
          action: 'CRITICAL_VALUE_READBACK',
          resourceType: 'lab_results',
          resourceId: result.fhir_diagnostic_report_id ?? result.id,
          metadata: {
            order_number: order.order_number,
            result_value: result.result_value,
            reported_to: readBackRecipient.trim(),
            read_back_verified: true,
          },
        }),
      });
      setReadBackMap((prev) => ({
        ...prev,
        [order.id]: {
          recipient: readBackRecipient.trim(),
          recordedAt: new Date().toISOString(),
        },
      }));
      setActiveReadBackOrderId(null);
      setReadBackRecipient('');
      setReadBackConfirmed(false);
    } finally {
      setSavingReadBack(false);
    }
  };

  const handleSyncSatusehat = async (order: LabOrder) => {
    setSyncingOrderId(order.id);
    try {
      const linkedResult = resultByOrderId.get(order.id);
      const res = await fetch('/api/satusehat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order,
          result: linkedResult,
          actorName: identity.actorName,
          actorRole: currentRole,
        }),
      });
      const json = (await res.json()) as {
        mode?: string;
        satusehatResourceId?: string;
        message?: string;
      };
      if (res.ok && json.satusehatResourceId) {
        setSyncMap((prev) => ({
          ...prev,
          [order.id]: {
            mode: json.mode ?? 'simulator',
            satusehatResourceId: json.satusehatResourceId ?? '-',
            message: json.message,
          },
        }));
      }
    } finally {
      setSyncingOrderId(null);
    }
  };

  if (mode === 'practice') {
    return <PracticeDashboard />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-ink)]">
            Ringkasan Patologi
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            Antrean pemeriksaan aktif, pemantauan SLA (TAT), dan tindak lanjut nilai kritis.
          </p>
        </div>

        <Link
          href={primaryCta.href}
          className="h-10 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
        >
          {primaryCta.label}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      {usingFallback && (
        <div className="rounded-[var(--radius-control)] border border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)] px-4 py-3 text-xs text-[var(--color-warn)]">
          Menampilkan data simulasi karena data awal Supabase belum terisi atau belum terhubung.
        </div>
      )}

      {/* 3 Metrik Ringkas */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card-elevated p-5">
          <p className="text-xs font-medium text-[var(--color-muted)]">
            Menunggu diproses
          </p>
          <p className="text-3xl font-bold tabular-nums text-[var(--color-ink)] mt-1.5">
            {pendingCount}
          </p>
        </div>
        <div className="card-elevated p-5">
          <p className="text-xs font-medium text-[var(--color-muted)]">
            Nilai kritis
          </p>
          <p
            className={`text-3xl font-bold tabular-nums mt-1.5 ${
              criticalResults.length > 0
                ? 'text-[var(--color-critical)]'
                : 'text-[var(--color-ink)]'
            }`}
          >
            {criticalResults.length}
          </p>
        </div>
        <div className="card-elevated p-5">
          <p className="text-xs font-medium text-[var(--color-muted)]">
            Selesai (final)
          </p>
          <p className="text-3xl font-bold tabular-nums text-[var(--color-ink)] mt-1.5">
            {finalCount}
          </p>
        </div>
      </section>

      {/* Peringatan Nilai Kritis + Protokol Read-Back KARS/JCI */}
      {criticalResults.length > 0 && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-critical)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Perlu perhatian segera (nilai kritis)</span>
            </div>
            <span className="text-[11px] font-medium text-[var(--color-critical)]">
              Protokol Read-Back KARS/JCI
            </span>
          </div>

          {criticalResults.map((res) => {
            const linked = orderById.get(res.order_id);
            const readBack = linked ? readBackMap[linked.id] : undefined;
            const isFormOpen = linked && activeReadBackOrderId === linked.id;

            return (
              <div
                key={res.id}
                className="space-y-3 pt-2.5 border-t border-[var(--color-critical-rule)]"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-semibold text-[var(--color-ink)]">
                      {linked?.patient?.full_name ?? 'Pasien'}
                    </span>
                    <span className="text-[var(--color-ink-2)] ml-2">
                      {linked?.loinc_test?.test_name ?? linked?.loinc_code}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono font-semibold text-[var(--color-critical)] tabular-nums">
                      {res.result_value}
                    </span>

                    {linked && !readBack && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReadBackOrderId(
                            isFormOpen ? null : linked.id
                          );
                          setReadBackRecipient(linked.doctor_name);
                          setReadBackConfirmed(false);
                        }}
                        className="h-8 px-3 rounded-md bg-[var(--color-critical)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        Catat Read-Back DPJP
                      </button>
                    )}

                    {readBack && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Dilaporkan ke {readBack.recipient}
                      </span>
                    )}

                    {linked && (
                      <button
                        type="button"
                        onClick={() => openOrderModal(linked)}
                        className="text-xs font-semibold text-[var(--color-critical)] underline cursor-pointer"
                      >
                        Detail
                      </button>
                    )}
                  </div>
                </div>

                {isFormOpen && linked && (
                  <div className="rounded-lg bg-white border border-[var(--color-critical-rule)] p-3.5 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-[var(--color-ink-2)] mb-1">
                          Nama DPJP / Perawat Penerima Telepon
                        </label>
                        <input
                          type="text"
                          value={readBackRecipient}
                          onChange={(e) => setReadBackRecipient(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-md border border-[var(--color-rule-strong)] text-xs text-[var(--color-ink)]"
                        />
                      </div>
                      <label className="flex items-center gap-2 self-end pb-1.5 text-[var(--color-ink-2)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={readBackConfirmed}
                          onChange={(e) =>
                            setReadBackConfirmed(e.target.checked)
                          }
                          className="rounded border-slate-300"
                        />
                        <span>
                          Penerima telah membacakan ulang (read-back) hasil kritis
                        </span>
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveReadBackOrderId(null)}
                        className="h-8 px-3 rounded-md border border-[var(--color-rule)] text-[var(--color-ink-2)] font-medium cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={
                          savingReadBack ||
                          !readBackConfirmed ||
                          !readBackRecipient.trim()
                        }
                        onClick={() => handleConfirmReadBack(linked, res)}
                        className="h-8 px-3.5 rounded-md bg-[var(--color-accent)] text-white font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {savingReadBack
                          ? 'Menyimpan...'
                          : 'Simpan ke Audit Trail'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Tab & Pencarian */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--color-rule)] pb-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3.5 py-2 rounded-[var(--radius-control)] text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] font-semibold'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              Antrean pemeriksaan ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-3.5 py-2 rounded-[var(--radius-control)] text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'audit'
                  ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] font-semibold'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              Jejak audit ({auditLogs.length})
            </button>
          </div>

          {activeTab === 'orders' && (
            <div className="relative w-full sm:w-64">
              <Search className="h-4 w-4 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari pasien, RM, atau tes..."
                className="w-full h-9 pl-9 pr-3 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
              />
            </div>
          )}
        </div>

        {activeTab === 'orders' && (
          <div className="card-elevated overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-medium text-[var(--color-muted)]">
                    <th className="py-3 px-4">Pasien</th>
                    <th className="py-3 px-4">Pemeriksaan</th>
                    <th className="py-3 px-4">Prioritas &amp; TAT</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)] text-sm">
                  {filteredOrders.map((order) => {
                    const tat = evaluateTatStatus(
                      order.created_at,
                      order.priority,
                      order.status
                    );
                    return (
                      <tr
                        key={order.id}
                        onClick={() => openOrderModal(order)}
                        className="hover:bg-[var(--color-paper)] cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[var(--color-ink)]">
                            {order.patient?.full_name ?? 'Pasien'}
                          </p>
                          <p className="text-xs font-mono text-[var(--color-muted)] mt-0.5">
                            {order.patient?.mrn ?? '-'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="text-[var(--color-ink)] font-medium">
                            {order.loinc_test?.test_name ?? order.loinc_code}
                          </p>
                          <p className="text-xs text-[var(--color-muted)] mt-0.5">
                            {order.doctor_name}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-xs font-medium border capitalize ${
                              PRIORITY_BADGE[order.priority] ??
                              PRIORITY_BADGE.routine
                            }`}
                          >
                            {order.priority}
                          </span>
                          <p
                            className={`text-xs mt-1 inline-flex items-center gap-1 ml-2 tabular-nums ${
                              TAT_STYLE[tat.state]
                            }`}
                          >
                            <Clock className="h-3 w-3" />
                            {tat.state === 'completed'
                              ? 'Selesai'
                              : `${tat.elapsedLabel} / ${tat.targetLabel}`}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                              STATUS_BADGE[order.status] ??
                              'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {STATUS_LABEL[order.status] ?? order.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredOrders.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-8 text-center text-xs text-[var(--color-muted)]"
                      >
                        Tidak ada order yang cocok dengan pencarian Anda.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="card-elevated divide-y divide-[var(--color-rule)]">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div>
                  <p className="font-medium text-[var(--color-ink)]">
                    {log.actor_name}
                  </p>
                  <p className="text-xs text-[var(--color-muted)]">
                    {log.actor_role} — {log.action} ({log.resource_id})
                  </p>
                </div>
                <span className="text-xs font-mono text-[var(--color-muted)] tabular-nums">
                  {formatDateTime(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Detail Order (Progressive Disclosure: Ringkasan Klinis + FHIR/SATUSEHAT Inspector) */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto card-elevated p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--color-rule)] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--color-ink)]">
                  {selectedOrder.patient?.full_name ?? 'Detail Pemeriksaan'}
                </h2>
                <p className="text-xs font-mono text-[var(--color-muted)] mt-0.5">
                  {selectedOrder.order_number} /{' '}
                  {selectedOrder.patient?.mrn ?? '-'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-lg text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] cursor-pointer"
                aria-label="Tutup detail"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 border-b border-[var(--color-rule)] pb-2">
              <button
                type="button"
                onClick={() => setModalTab('clinical')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  modalTab === 'clinical'
                    ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                Ringkasan Klinis
              </button>
              <button
                type="button"
                onClick={() => setModalTab('fhir')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  modalTab === 'fhir'
                    ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                FHIR R4 / SATUSEHAT
              </button>
            </div>

            {modalTab === 'clinical' && (
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-[var(--color-muted)]">
                      Pemeriksaan
                    </dt>
                    <dd className="font-medium text-[var(--color-ink)] mt-0.5">
                      {selectedOrder.loinc_test?.test_name ??
                        selectedOrder.loinc_code}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--color-muted)]">
                      Kode LOINC
                    </dt>
                    <dd className="font-mono text-[var(--color-ink)] mt-0.5">
                      {selectedOrder.loinc_code}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--color-muted)]">
                      Dokter pengirim
                    </dt>
                    <dd className="text-[var(--color-ink)] mt-0.5">
                      {selectedOrder.doctor_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--color-muted)]">
                      Target SLA (TAT)
                    </dt>
                    <dd className="text-[var(--color-ink)] mt-0.5">
                      {
                        evaluateTatStatus(
                          selectedOrder.created_at,
                          selectedOrder.priority,
                          selectedOrder.status
                        ).stateLabel
                      }{' '}
                      (
                      {
                        evaluateTatStatus(
                          selectedOrder.created_at,
                          selectedOrder.priority,
                          selectedOrder.status
                        ).targetLabel
                      }
                      )
                    </dd>
                  </div>
                </dl>

                {selectedOrder.clinical_notes && (
                  <div className="text-sm border-t border-[var(--color-rule)] pt-3">
                    <p className="text-xs text-[var(--color-muted)] mb-1">
                      Catatan klinis
                    </p>
                    <p className="text-[var(--color-ink-2)]">
                      {selectedOrder.clinical_notes}
                    </p>
                  </div>
                )}

                {selectedOrder.loinc_test?.pathology_type === 'anatomical' && (
                  <div className="border-t border-[var(--color-rule)] pt-3 space-y-2">
                    <p className="text-xs font-semibold text-[var(--color-ink-2)]">
                      Pratinjau Slide Histopatologi (Pulasan H&amp;E)
                    </p>
                    <div className="relative h-48 w-full rounded-lg overflow-hidden border border-[var(--color-rule)]">
                      <Image
                        src={
                          selectedResult?.synoptic_data?.slide_image_data_url ||
                          '/images/histopathology-breast.jpg'
                        }
                        alt="Slide histopatologi jaringan pulasan H&E"
                        fill
                        unoptimized={Boolean(
                          selectedResult?.synoptic_data?.slide_image_data_url?.startsWith(
                            'data:'
                          )
                        )}
                        sizes="(max-width: 768px) 100vw, 600px"
                        className="object-cover"
                      />
                    </div>
                    <p className="text-[11px] text-[var(--color-muted)]">
                      {selectedResult?.synoptic_data?.slide_caption ||
                        'Preparat mikroskopis H&E pembesaran menengah.'}
                    </p>
                  </div>
                )}

                {selectedResult && (
                  <div className="text-sm border-t border-[var(--color-rule)] pt-3 space-y-1.5">
                    <p className="text-xs text-[var(--color-muted)]">
                      Hasil pemeriksaan
                    </p>
                    <p className="font-mono font-semibold text-[var(--color-ink)]">
                      {selectedResult.result_value} (
                      {selectedResult.abnormal_flag})
                    </p>
                    {selectedResult.pathologist_notes && (
                      <p className="text-xs text-[var(--color-ink-2)]">
                        {selectedResult.pathologist_notes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {modalTab === 'fhir' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--color-ink)]">
                      Profil HL7 FHIR R4 SATUSEHAT Kemenkes RI
                    </p>
                    <p className="text-xs text-[var(--color-muted)]">
                      Resource ServiceRequest siap dikirim ke endpoint FHIR R4.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={syncingOrderId === selectedOrder.id}
                    onClick={() => handleSyncSatusehat(selectedOrder)}
                    className="h-9 px-3.5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {syncingOrderId === selectedOrder.id
                      ? 'Mengirim...'
                      : 'Kirim ke SATUSEHAT'}
                  </button>
                </div>

                {syncMap[selectedOrder.id] && (
                  <div className="rounded-lg bg-[var(--color-accent-soft)] border border-[var(--color-accent-border)] px-3.5 py-2.5 text-xs text-[var(--color-accent-deep)] space-y-0.5">
                    <p className="font-semibold">
                      Sinkronisasi berhasil ({syncMap[selectedOrder.id].mode}) —
                      ID:{' '}
                      <span className="font-mono">
                        {syncMap[selectedOrder.id].satusehatResourceId}
                      </span>
                    </p>
                    {syncMap[selectedOrder.id].message && (
                      <p className="text-[11px]">
                        {syncMap[selectedOrder.id].message}
                      </p>
                    )}
                  </div>
                )}

                <pre className="rounded-lg bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                  {JSON.stringify(
                    buildSatusehatServiceRequest(selectedOrder),
                    null,
                    2
                  )}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
