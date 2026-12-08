'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ChevronRight, Search, X } from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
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

export function DashboardTabs({
  orders,
  results,
  auditLogs,
  usingFallback,
}: DashboardTabsProps) {
  const { currentRole } = useUserRole();
  const [activeTab, setActiveTab] = useState<'orders' | 'audit'>('orders');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<LabOrder | null>(null);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-ink)]">
            Ringkasan Patologi
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            Antrean pemeriksaan aktif dan hasil klinis yang perlu ditindaklanjuti.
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

      {/* Peringatan Nilai Kritis */}
      {criticalResults.length > 0 && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-critical)]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Perlu perhatian segera (nilai kritis)</span>
          </div>
          {criticalResults.map((res) => {
            const linked = orderById.get(res.order_id);
            return (
              <div
                key={res.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm pt-2 border-t border-[var(--color-critical-rule)]"
              >
                <div>
                  <span className="font-semibold text-[var(--color-ink)]">
                    {linked?.patient?.full_name ?? 'Pasien'}
                  </span>
                  <span className="text-[var(--color-ink-2)] ml-2">
                    {linked?.loinc_test?.test_name ?? linked?.loinc_code}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-[var(--color-critical)] tabular-nums">
                    {res.result_value}
                  </span>
                  {linked && (
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(linked)}
                      className="text-xs font-semibold text-[var(--color-critical)] underline cursor-pointer"
                    >
                      Lihat detail
                    </button>
                  )}
                </div>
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
                    <th className="py-3 px-4">Prioritas</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)] text-sm">
                  {filteredOrders.map((order) => (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedOrder(order)}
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
                  ))}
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

      {/* Modal Detail Order (Progressive Disclosure) */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="w-full max-w-lg card-elevated p-6 space-y-4"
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
                  FHIR ServiceRequest
                </dt>
                <dd className="font-mono text-xs text-[var(--color-ink)] mt-0.5">
                  {selectedOrder.fhir_service_request_id ?? '-'}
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

            {selectedResult && (
              <div className="text-sm border-t border-[var(--color-rule)] pt-3 space-y-1.5">
                <p className="text-xs text-[var(--color-muted)]">
                  Hasil pemeriksaan
                </p>
                <p className="font-mono font-semibold text-[var(--color-ink)]">
                  {selectedResult.result_value} ({selectedResult.abnormal_flag})
                </p>
                {selectedResult.pathologist_notes && (
                  <p className="text-xs text-[var(--color-ink-2)]">
                    {selectedResult.pathologist_notes}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
