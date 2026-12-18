'use client';

import React, { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCheck,
  ChevronDown,
  ClipboardCopy,
  Clock,
  Download,
  FileText,
  Lock,
  Microscope,
  Pencil,
  Printer,
  Search,
  TestTube2,
  X,
} from 'lucide-react';
import { evaluateTatStatus } from '@/lib/clinical';
import { cn, formatDateTime } from '@/lib/utils';
import {
  buildResultSummary,
  formatReferenceRange,
  isCriticalFlag,
  PATHOLOGY_LABEL,
} from '../_lib/format';
import { cancelLabOrder, editLabOrder, recordDokterAudit } from '../_lib/data';
import { useReviewedResults } from '../_hooks/useReviewedResults';
import { computeDeltaCheck, formatDeltaPercent } from '../_lib/delta';
import type { LabOrder, LoincTest, OrderPriority } from '@/types/simrs';
import type { OrderRecord, PathologyFilter } from '../_lib/types';
import { FlagBadge, PriorityBadge, StatusBadge, ToneBadge } from './Badges';
import { DeltaBadge, DeltaCheckPanel } from './DeltaCheck';
import { OrderTimeline } from './OrderTimeline';
import { SynopticTable } from './SynopticTable';
import { TrendChart } from './TrendChart';

type StatusFilter = 'all' | 'unreviewed' | 'pending' | 'final' | 'critical';
type SortKey = 'newest' | 'oldest' | 'priority' | 'critical';
type RangeFilter = 'all' | 'today' | '7d' | '30d';

const RANGE_DAYS: Record<Exclude<RangeFilter, 'all'>, number> = { today: 0, '7d': 7, '30d': 30 };

/** Batas awal (ms) rentang tanggal; 'today' dihitung dari pukul 00:00 lokal. */
function rangeStart(range: RangeFilter, nowMs: number): number | null {
  if (range === 'all') return null;
  const start = new Date(nowMs);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - RANGE_DAYS[range]);
  return start.getTime();
}

const PAGE_SIZE = 8;

const PRIORITY_RANK = { stat: 0, urgent: 1, routine: 2 } as const;

function sortOrders(list: OrderRecord[], key: SortKey): OrderRecord[] {
  const byDate = (o: OrderRecord) => new Date(o.created_at).getTime();
  const sorted = [...list];
  switch (key) {
    case 'oldest':
      return sorted.sort((a, b) => byDate(a) - byDate(b));
    case 'priority':
      return sorted.sort(
        (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || byDate(b) - byDate(a)
      );
    case 'critical':
      return sorted.sort(
        (a, b) =>
          Number(isCriticalFlag(b.result?.abnormal_flag)) -
            Number(isCriticalFlag(a.result?.abnormal_flag)) || byDate(b) - byDate(a)
      );
    default:
      return sorted.sort((a, b) => byDate(b) - byDate(a));
  }
}

const TAT_TONE = {
  completed: 'accent',
  on_track: 'neutral',
  warning: 'warn',
  overdue: 'critical',
} as const;

function toCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Riwayat order & hasil lab pasien dengan filter lanjutan, badge Critical
 * Value merah mencolok, rincian sinoptik PA, grafik tren PK, dan pelacak
 * status order end-to-end.
 */
const CANCEL_REASON_PRESETS = [
  'Salah pilih pemeriksaan',
  'Duplikasi order',
  'Perubahan rencana klinis',
  'Pasien pulang / menolak tindakan',
] as const;

export function ResultHistory({
  orders,
  catalog,
  expandedId,
  onExpand,
  onPrint,
  actorName,
  actorRole,
  canManageOrders = false,
  onOrderMutated,
}: {
  orders: OrderRecord[];
  catalog: LoincTest[];
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  onPrint: (orderId: string) => void;
  actorName: string;
  actorRole: string;
  canManageOrders?: boolean;
  onOrderMutated?: (updated: LabOrder, persisted: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PathologyFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('all');
  const [rangeSince, setRangeSince] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editLoinc, setEditLoinc] = useState('');
  const [editPriority, setEditPriority] = useState<OrderPriority>('routine');
  const [editNotes, setEditNotes] = useState('');
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [mutatingOrder, setMutatingOrder] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const { reviewedAt, isUnreviewed, markReviewed } = useReviewedResults(actorName);

  const openEditForm = (order: OrderRecord) => {
    setCancellingOrderId(null);
    setActionBanner(null);
    setEditingOrderId(order.id);
    setEditLoinc(order.loinc_code);
    setEditPriority(order.priority);
    setEditNotes(order.clinical_notes ?? '');
  };

  const openCancelForm = (order: OrderRecord) => {
    setEditingOrderId(null);
    setActionBanner(null);
    setCancellingOrderId(order.id);
    setCancelReason('');
  };

  const handleSaveEdit = async (order: OrderRecord) => {
    setMutatingOrder(true);
    setActionBanner(null);

    if (order.isLocal) {
      const nextTest = catalog.find((c) => c.code === editLoinc) ?? order.loinc_test;
      onOrderMutated?.(
        {
          ...order,
          loinc_code: editLoinc,
          loinc_test: nextTest,
          priority: editPriority,
          clinical_notes: editNotes.trim() || null,
        },
        false
      );
      setEditingOrderId(null);
      setActionBanner({
        type: 'success',
        text: `Order ${order.order_number} berhasil diperbarui.`,
      });
      setMutatingOrder(false);
      return;
    }

    const res = await editLabOrder({
      orderId: order.id,
      loinc_code: editLoinc,
      priority: editPriority,
      clinical_notes: editNotes.trim(),
      actor_name: actorName,
      actor_role: actorRole,
    });
    setMutatingOrder(false);
    if (!res.ok || !res.order) {
      setActionBanner({
        type: 'error',
        text: res.error ?? 'Gagal menyimpan perubahan order.',
      });
      return;
    }
    setEditingOrderId(null);
    setActionBanner({
      type: 'success',
      text: `Order ${order.order_number} berhasil diperbarui dan tercatat di Audit Trail.`,
    });
    onOrderMutated?.(res.order, res.source === 'supabase');
  };

  const handleConfirmCancel = async (order: OrderRecord) => {
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      setActionBanner({
        type: 'error',
        text: 'Masukkan alasan pembatalan order (minimal 3 karakter).',
      });
      return;
    }
    setMutatingOrder(true);
    setActionBanner(null);

    if (order.isLocal) {
      const stamp = `[DIBATALKAN oleh ${actorName}: ${trimmed}]`;
      onOrderMutated?.(
        {
          ...order,
          status: 'rejected',
          clinical_notes: order.clinical_notes
            ? `${order.clinical_notes} | ${stamp}`
            : stamp,
        },
        false
      );
      setCancellingOrderId(null);
      setCancelReason('');
      setActionBanner({
        type: 'success',
        text: `Order ${order.order_number} telah dibatalkan.`,
      });
      setMutatingOrder(false);
      return;
    }

    const res = await cancelLabOrder({
      orderId: order.id,
      reason: trimmed,
      actor_name: actorName,
      actor_role: actorRole,
    });
    setMutatingOrder(false);
    if (!res.ok || !res.order) {
      setActionBanner({
        type: 'error',
        text: res.error ?? 'Gagal membatalkan order.',
      });
      return;
    }
    setCancellingOrderId(null);
    setCancelReason('');
    setActionBanner({
      type: 'success',
      text: `Order ${order.order_number} dibatalkan dan tercatat di Audit Trail.`,
    });
    onOrderMutated?.(res.order, res.source === 'supabase');
  };

  const handleMarkReviewed = (targets: OrderRecord[]) => {
    const pending = targets.filter(isUnreviewed);
    if (pending.length === 0) return;
    markReviewed(pending);
    for (const order of pending) {
      void recordDokterAudit({
        actorName,
        actorRole,
        action: 'RESULT_REVIEWED',
        resourceType: 'DiagnosticReport',
        resourceId: order.result?.fhir_diagnostic_report_id ?? order.id,
        metadata: {
          order_number: order.order_number,
          loinc_code: order.loinc_code,
          result_version: order.result?.version,
          abnormal_flag: order.result?.abnormal_flag,
        },
      });
    }
  };

  const copySummary = async (order: OrderRecord) => {
    try {
      const delta = computeDeltaCheck(order, orders);
      const deltaLine = delta
        ? `\nDelta check: ${delta.previousValue} → ${delta.currentValue} (${formatDeltaPercent(delta)}) vs ${delta.previousOrderNumber}${delta.significant ? ' — melebihi ambang, konfirmasi klinis' : ''}`
        : '';
      await navigator.clipboard.writeText(buildResultSummary(order) + deltaLine);
      setCopiedId(order.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setCopiedId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = orders.filter((o) => {
      if (rangeSince !== null && new Date(o.created_at).getTime() < rangeSince) return false;
      if (typeFilter !== 'all' && o.loinc_test?.pathology_type !== typeFilter) return false;
      if (mineOnly && o.doctor_name !== actorName) return false;
      if (statusFilter === 'unreviewed' && !isUnreviewed(o)) return false;
      if (statusFilter === 'pending' && ['final', 'amended', 'rejected'].includes(o.status))
        return false;
      if (statusFilter === 'final' && !['final', 'amended'].includes(o.status)) return false;
      if (statusFilter === 'critical' && !isCriticalFlag(o.result?.abnormal_flag)) return false;
      if (!q) return true;
      return [
        o.order_number,
        o.patient?.full_name,
        o.patient?.mrn,
        o.loinc_code,
        o.loinc_test?.test_name,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
    return sortOrders(matches, sortKey);
  }, [orders, query, typeFilter, statusFilter, mineOnly, actorName, sortKey, rangeSince, isUnreviewed]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const criticalCount = orders.filter((o) => isCriticalFlag(o.result?.abnormal_flag)).length;
  const unreviewedCount = orders.filter(isUnreviewed).length;
  const filteredUnreviewed = filtered.filter(isUnreviewed);

  const exportCsv = () => {
    const header = [
      'order_number',
      'tanggal',
      'mrn',
      'pasien',
      'loinc',
      'pemeriksaan',
      'prioritas',
      'status',
      'hasil',
      'flag',
      'delta',
      'dokter_pengirim',
    ];
    const rows = filtered.map((o) => [
      o.order_number,
      o.created_at,
      o.patient?.mrn,
      o.patient?.full_name,
      o.loinc_code,
      o.loinc_test?.test_name,
      o.priority,
      o.status,
      o.result?.result_value,
      o.result?.abnormal_flag,
      (() => {
        const d = computeDeltaCheck(o, orders);
        return d ? formatDeltaPercent(d) : '';
      })(),
      o.doctor_name,
    ]);
    const csv = [header, ...rows].map((r) => r.map(toCsvCell).join(',')).join('\n');
    const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `riwayat-order-patologi-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card-elevated overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--color-rule)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Riwayat Order &amp; Hasil Lab
            </h2>
            <p className="text-xs text-[var(--color-muted)]">
              {filtered.length} dari {orders.length} order ditampilkan
            </p>
          </div>
          <span className="inline-flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleMarkReviewed(filteredUnreviewed)}
              disabled={filteredUnreviewed.length === 0}
              className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1.5 hover:bg-[var(--color-paper)] cursor-pointer disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Tandai semua ditinjau ({filteredUnreviewed.length})
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1.5 hover:bg-[var(--color-paper)] cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor CSV
            </button>
          </span>
        </div>

        {actionBanner && (
          <div
            role={actionBanner.type === 'error' ? 'alert' : 'status'}
            className={cn(
              'rounded-[var(--radius-control)] border px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2',
              actionBanner.type === 'error'
                ? 'border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] text-[var(--color-critical)]'
                : 'border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
            )}
          >
            <span>{actionBanner.text}</span>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="hover:opacity-75 cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <div className="relative md:col-span-3">
            <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari pasien, No. RM, No. order, LOINC..."
              className="w-full h-9 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] pl-8 pr-3 text-xs"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as PathologyFilter)}
            className="md:col-span-2 h-9 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-2 text-xs"
          >
            <option value="all">Semua jenis patologi</option>
            <option value="clinical">Patologi Klinik</option>
            <option value="anatomical">Patologi Anatomi</option>
          </select>
          <select
            value={rangeFilter}
            onChange={(e) => {
              const next = e.target.value as RangeFilter;
              setRangeFilter(next);
              setRangeSince(rangeStart(next, Date.now()));
              setPage(1);
            }}
            aria-label="Rentang tanggal order"
            className="md:col-span-2 h-9 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-2 text-xs"
          >
            <option value="all">Semua tanggal</option>
            <option value="today">Hari ini</option>
            <option value="7d">7 hari terakhir</option>
            <option value="30d">30 hari terakhir</option>
          </select>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            aria-label="Urutkan riwayat"
            className="md:col-span-3 h-9 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-2 text-xs"
          >
            <option value="newest">Urutkan: Terbaru</option>
            <option value="oldest">Urutkan: Terlama</option>
            <option value="priority">Urutkan: Prioritas (STAT dulu)</option>
            <option value="critical">Urutkan: Critical Value dulu</option>
          </select>
          <label className="md:col-span-2 h-9 inline-flex items-center gap-2 text-xs text-[var(--color-ink-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={mineOnly}
              onChange={(e) => setMineOnly(e.target.checked)}
              className="accent-[var(--color-accent)]"
            />
            Hanya order saya
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'Semua'],
              ['unreviewed', `Belum ditinjau (${unreviewedCount})`],
              ['pending', 'Dalam Proses'],
              ['final', 'Final'],
              ['critical', `Critical Value (${criticalCount})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={cn(
                'px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors',
                statusFilter === value
                  ? value === 'critical'
                    ? 'bg-[var(--color-critical)] text-white border-[var(--color-critical)]'
                    : 'bg-[var(--color-accent)] text-white border-[var(--color-accent)]'
                  : 'bg-white text-[var(--color-ink-2)] border-[var(--color-rule)] hover:border-[var(--color-rule-strong)]'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="px-5 py-10 text-center text-xs text-[var(--color-muted)]">
          Tidak ada order yang cocok dengan filter.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--color-rule)]">
          {visible.map((order) => {
            const expanded = expandedId === order.id;
            const result = order.result;
            const critical = isCriticalFlag(result?.abnormal_flag);
            const anatomical = order.loinc_test?.pathology_type === 'anatomical';
            const tat = evaluateTatStatus(order.created_at, order.priority, order.status);
            const delta = computeDeltaCheck(order, orders);
            const relatedOrders = orders.filter(
              (o) => o.patient_id === order.patient_id && o.loinc_code === order.loinc_code
            );

            return (
              <li
                key={order.id}
                id={`order-${order.id}`}
                className={cn(critical && 'bg-[var(--color-critical-soft)]/60')}
              >
                <button
                  type="button"
                  onClick={() => onExpand(expanded ? null : order.id)}
                  aria-expanded={expanded}
                  className={cn(
                    'w-full px-5 py-3.5 flex items-start gap-3 text-left cursor-pointer hover:bg-[var(--color-paper)]',
                    critical && 'bg-[var(--danger-soft)]/50'
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 h-8 w-8 rounded-md flex items-center justify-center shrink-0',
                      anatomical ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'
                    )}
                  >
                    {anatomical ? (
                      <Microscope className="h-4 w-4" />
                    ) : (
                      <TestTube2 className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-semibold text-[var(--color-ink)]">
                        {order.patient?.full_name ?? 'Pasien'}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--color-muted)]">
                        {order.patient?.mrn}
                      </span>
                      {order.isLocal && <ToneBadge tone="info">Baru (sesi ini)</ToneBadge>}
                      {isUnreviewed(order) && (
                        <ToneBadge tone="accent">
                          <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]" />
                          Hasil baru
                        </ToneBadge>
                      )}
                    </span>
                    <span className="block text-xs text-[var(--color-ink-2)] truncate mt-0.5">
                      <span className="font-mono text-[var(--color-accent)]">{order.loinc_code}</span>{' '}
                      {order.loinc_test?.test_name}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--color-muted)]">
                      <span className="font-mono">{order.order_number}</span>·
                      <span>{formatDateTime(order.created_at)}</span>
                      <PriorityBadge priority={order.priority} />
                      <StatusBadge status={order.status} />
                      <ToneBadge tone={TAT_TONE[tat.state]}>
                        <Clock className="h-3 w-3" />
                        {tat.state === 'completed'
                          ? tat.stateLabel
                          : `${tat.elapsedLabel} / ${tat.targetLabel}`}
                      </ToneBadge>
                    </span>
                  </span>
                  <span className="text-right shrink-0 space-y-1">
                    {result ? (
                      <>
                        <span className="flex justify-end gap-1">
                          {delta && <DeltaBadge delta={delta} />}
                          <FlagBadge flag={result.abnormal_flag} />
                        </span>
                        <span
                          className={cn(
                            'block text-xs font-mono font-semibold tabular-nums max-w-40 truncate',
                            critical ? 'text-[var(--color-critical)]' : 'text-[var(--color-ink)]'
                          )}
                        >
                          {result.result_value}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-[var(--color-muted)]">Menunggu hasil</span>
                    )}
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 text-[var(--color-muted)] ml-auto transition-transform',
                        expanded && 'rotate-180'
                      )}
                    />
                  </span>
                </button>

                {expanded && (
                  <div className="px-5 pb-5 pt-1 space-y-4 bg-white border-t border-dashed border-[var(--color-rule)]">
                    <div className="pt-3">
                      <OrderTimeline order={order} />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <dl className="grid grid-cols-2 gap-3 text-xs content-start">
                        <div>
                          <dt className="text-[var(--color-muted)]">Jenis</dt>
                          <dd className="font-medium mt-0.5">
                            {order.loinc_test
                              ? PATHOLOGY_LABEL[order.loinc_test.pathology_type]
                              : '-'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--color-muted)]">Nilai rujukan</dt>
                          <dd className="font-mono mt-0.5">
                            {formatReferenceRange(order.loinc_test)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--color-muted)]">Spesimen</dt>
                          <dd className="mt-0.5">
                            {order.specimen ? (
                              <span className="font-mono">
                                {order.specimen.barcode} ({order.specimen.status})
                              </span>
                            ) : (
                              order.loinc_test?.specimen_name ?? '-'
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--color-muted)]">SNOMED CT</dt>
                          <dd className="font-mono mt-0.5">
                            {order.specimen?.snomed_code ??
                              order.loinc_test?.snomed_specimen_code ??
                              '-'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--color-muted)]">FHIR ServiceRequest</dt>
                          <dd className="font-mono mt-0.5 break-all">
                            {order.fhir_service_request_id ?? '-'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--color-muted)]">FHIR DiagnosticReport</dt>
                          <dd className="font-mono mt-0.5 break-all">
                            {result?.fhir_diagnostic_report_id ?? '-'}
                          </dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-[var(--color-muted)]">Indikasi klinis</dt>
                          <dd className="mt-0.5 text-[var(--color-ink-2)]">
                            {order.clinical_notes || '-'}
                          </dd>
                        </div>
                        {order.specimen?.rejection_reason && (
                          <div className="col-span-2">
                            <dt className="text-[var(--color-critical)]">Alasan penolakan</dt>
                            <dd className="mt-0.5">{order.specimen.rejection_reason}</dd>
                          </div>
                        )}
                      </dl>

                      <div className="space-y-3">
                        {result ? (
                          <>
                            {critical && (
                              <div className="rounded-[var(--radius-control)] bg-[var(--color-critical)] text-white px-3 py-2 text-xs font-semibold">
                                CRITICAL VALUE — {result.result_value}. Tindak lanjuti segera.
                              </div>
                            )}
                            {anatomical && result.synoptic_data ? (
                              <div className="space-y-1.5">
                                <p className="text-xs font-semibold text-[var(--color-ink-2)]">
                                  Laporan Sinoptik
                                </p>
                                <SynopticTable data={result.synoptic_data} compact />
                              </div>
                            ) : (
                              <TrendChart orders={relatedOrders} test={order.loinc_test} />
                            )}
                            {delta && (
                              <DeltaCheckPanel delta={delta} unit={order.loinc_test?.unit} />
                            )}
                            {result.pathologist_notes && (
                              <div className="rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs">
                                <p className="font-semibold text-[var(--color-ink-2)]">
                                  Catatan Patolog
                                </p>
                                <p className="mt-0.5 text-[var(--color-ink)]">
                                  {result.pathologist_notes}
                                </p>
                              </div>
                            )}
                            <p className="text-[11px] text-[var(--color-muted)]">
                              {result.verified_by
                                ? `Diverifikasi oleh ${result.verified_by} · ${formatDateTime(result.verified_at)}`
                                : 'Belum diverifikasi Dokter Spesialis Patologi (hasil sementara).'}{' '}
                              · Versi {result.version}
                            </p>
                          </>
                        ) : (
                          <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--color-rule-strong)] px-4 py-6 text-center text-xs text-[var(--color-muted)]">
                            Hasil belum tersedia. Status saat ini:{' '}
                            <b>{order.status.replace('_', ' ')}</b>.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Form Inline Edit Order (Khusus Dokter Pengirim saat status masih ordered) */}
                    {canManageOrders && editingOrderId === order.id && (
                      <div className="rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)]/50 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[var(--color-ink)] inline-flex items-center gap-1.5">
                            <Pencil className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                            Edit Order {order.order_number} (sebelum spesimen diterima lab)
                          </p>
                          <button
                            type="button"
                            onClick={() => setEditingOrderId(null)}
                            className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                          >
                            Tutup
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor={`edit-loinc-${order.id}`}
                              className="block text-[11px] font-semibold text-[var(--color-ink-2)] mb-1"
                            >
                              Pemeriksaan (LOINC)
                            </label>
                            <select
                              id={`edit-loinc-${order.id}`}
                              value={editLoinc}
                              onChange={(e) => setEditLoinc(e.target.value)}
                              className="w-full h-9 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-white text-xs text-[var(--color-ink)]"
                            >
                              {catalog.map((t) => (
                                <option key={t.code} value={t.code}>
                                  {t.code} — {t.test_name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor={`edit-prio-${order.id}`}
                              className="block text-[11px] font-semibold text-[var(--color-ink-2)] mb-1"
                            >
                              Prioritas Klinis
                            </label>
                            <select
                              id={`edit-prio-${order.id}`}
                              value={editPriority}
                              onChange={(e) =>
                                setEditPriority(e.target.value as OrderPriority)
                              }
                              className="w-full h-9 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-white text-xs text-[var(--color-ink)]"
                            >
                              <option value="routine">Routine (SLA 4 jam)</option>
                              <option value="urgent">Urgent (SLA 2 jam)</option>
                              <option value="stat">STAT / Cito (SLA 60 mnt)</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-notes-${order.id}`}
                            className="block text-[11px] font-semibold text-[var(--color-ink-2)] mb-1"
                          >
                            Indikasi / Catatan Klinis
                          </label>
                          <input
                            id={`edit-notes-${order.id}`}
                            type="text"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Perbarui indikasi klinis atau diagnosis kerja..."
                            className="w-full h-9 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-white text-xs text-[var(--color-ink)]"
                          />
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingOrderId(null)}
                            className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-white text-xs font-semibold text-[var(--color-ink-2)] cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={mutatingOrder}
                            onClick={() => void handleSaveEdit(order)}
                            className="h-8 px-3.5 rounded-[var(--radius-control)] bg-[var(--color-accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {mutatingOrder ? 'Menyimpan...' : 'Simpan Perubahan'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Form Inline Batalkan Order (Khusus Dokter Pengirim sebelum analisis berjalan) */}
                    {canManageOrders && cancellingOrderId === order.id && (
                      <div className="rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)]/70 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[var(--color-critical)] inline-flex items-center gap-1.5">
                            <Ban className="h-3.5 w-3.5" />
                            Batalkan Order {order.order_number}
                          </p>
                          <button
                            type="button"
                            onClick={() => setCancellingOrderId(null)}
                            className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                          >
                            Tutup
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {CANCEL_REASON_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setCancelReason(preset)}
                              className={cn(
                                'px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer',
                                cancelReason === preset
                                  ? 'bg-[var(--color-critical)] text-white border-[var(--color-critical)]'
                                  : 'bg-white text-[var(--color-ink-2)] border-[var(--color-rule)] hover:border-[var(--color-critical-rule)]'
                              )}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>

                        <div>
                          <label
                            htmlFor={`cancel-reason-${order.id}`}
                            className="block text-[11px] font-semibold text-[var(--color-ink-2)] mb-1"
                          >
                            Alasan Pembatalan (wajib tercatat di Audit Trail)
                          </label>
                          <input
                            id={`cancel-reason-${order.id}`}
                            type="text"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Tuliskan alasan pembatalan order..."
                            className="w-full h-9 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-white text-xs text-[var(--color-ink)]"
                          />
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setCancellingOrderId(null)}
                            className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-white text-xs font-semibold text-[var(--color-ink-2)] cursor-pointer"
                          >
                            Kembali
                          </button>
                          <button
                            type="button"
                            disabled={mutatingOrder || cancelReason.trim().length < 3}
                            onClick={() => void handleConfirmCancel(order)}
                            className="h-8 px-3.5 rounded-[var(--radius-control)] bg-[var(--color-critical)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {mutatingOrder ? 'Membatalkan...' : 'Konfirmasi Batalkan Order'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {canManageOrders && order.status === 'ordered' && (
                        <button
                          type="button"
                          onClick={() => openEditForm(order)}
                          className="h-9 px-3.5 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] text-xs font-semibold text-[var(--color-accent)] inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Order
                        </button>
                      )}
                      {canManageOrders &&
                        (order.status === 'ordered' ||
                          order.status === 'specimen_collected') && (
                          <button
                            type="button"
                            onClick={() => openCancelForm(order)}
                            className="h-9 px-3.5 rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] text-xs font-semibold text-[var(--color-critical)] inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Batalkan Order
                          </button>
                        )}
                      {canManageOrders &&
                        !['ordered', 'specimen_collected', 'rejected'].includes(
                          order.status
                        ) && (
                          <span className="mr-auto text-[11px] text-[var(--color-muted)] inline-flex items-center gap-1">
                            <Lock className="h-3 w-3" />
                            Order terkunci (sudah diproses lab / final)
                          </span>
                        )}
                      {result &&
                        (reviewedAt(order) ? (
                          <span className="mr-auto text-[11px] text-[var(--color-muted)] inline-flex items-center gap-1">
                            <CheckCheck className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                            Ditinjau {formatDateTime(reviewedAt(order))}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleMarkReviewed([order])}
                            className="mr-auto h-9 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            Tandai sudah ditinjau
                          </button>
                        ))}
                      <button
                        type="button"
                        onClick={() => copySummary(order)}
                        className="h-9 px-4 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1.5 hover:bg-[var(--color-paper)] cursor-pointer"
                      >
                        {copiedId === order.id ? (
                          <Check className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === order.id ? 'Tersalin' : 'Salin ke CPPT'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrint(order.id)}
                        disabled={!result}
                        className="h-9 px-4 rounded-[var(--radius-control)] bg-[var(--color-ink)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {result ? (
                          <Printer className="h-3.5 w-3.5" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" />
                        )}
                        Pratinjau &amp; Cetak Laporan
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {pageCount > 1 && (
        <nav
          aria-label="Halaman riwayat"
          className="px-5 py-3 border-t border-[var(--color-rule)] flex items-center justify-between text-xs"
        >
          <span className="text-[var(--color-muted)]">
            Halaman {currentPage} dari {pageCount}
          </span>
          <span className="inline-flex gap-1.5">
            <button
              type="button"
              onClick={() => setPage(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] font-semibold cursor-pointer disabled:opacity-40"
            >
              ← Sebelumnya
            </button>
            <button
              type="button"
              onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
              disabled={currentPage === pageCount}
              className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] font-semibold cursor-pointer disabled:opacity-40"
            >
              Berikutnya →
            </button>
          </span>
        </nav>
      )}
    </div>
  );
}
