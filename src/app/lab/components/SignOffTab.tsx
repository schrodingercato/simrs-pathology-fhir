'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  FileEdit,
  History,
  Lock,
  ShieldCheck,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { recordAuditLog } from '@/lib/audit';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn, formatDateTime } from '@/lib/utils';
import type { LabOrder, LabResult } from '@/types/simrs';
import {
  ABNORMAL_FLAG_BADGE,
  ABNORMAL_FLAG_LABEL,
  isCriticalFlag,
  ORDER_STATUS_LABEL,
  PRIORITY_BADGE,
} from './lab-helpers';

interface SignOffTabProps {
  orders: LabOrder[];
  results: LabResult[];
  onOrderFinalized: (orderId: string, updatedResult: LabResult) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type SignOffFilter = 'all' | 'ready' | 'final' | 'critical';
type PathologyFilter = 'all' | 'clinical' | 'anatomical';
type ClinicalPrivilege = 'PK' | 'PA';

function detectClinicalPrivilege(actorName: string): ClinicalPrivilege | null {
  const normalized = actorName.replace(/\s+/g, '').toLowerCase();
  if (normalized.includes('sp.pk')) return 'PK';
  if (normalized.includes('sp.pa')) return 'PA';
  return null;
}

interface ChecklistItem {
  key: string;
  label: string;
  complete: boolean;
}

interface SignOffChecklistSummary {
  isAnatomical: boolean;
  items: ChecklistItem[];
  completedCount: number;
  percentage: number;
  allComplete: boolean;
  missingLabels: string[];
}

interface SlideLightboxState {
  src: string;
  caption?: string;
  title: string;
}

type RevisionType = 'addendum' | 'correction';

interface AmendTargetState {
  order: LabOrder;
  result: LabResult;
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value && value.trim().length > 0);
}

function evaluateSignOffChecklist(
  order: LabOrder,
  result: LabResult
): SignOffChecklistSummary {
  const isAnatomical =
    order.loinc_test?.pathology_type === 'anatomical' ||
    Boolean(result.synoptic_data);

  const items: ChecklistItem[] = isAnatomical
    ? [
        {
          key: 'histologic_type',
          label: 'Histologic Type',
          complete: hasText(result.synoptic_data?.histologic_type),
        },
        {
          key: 'nottingham_grade',
          label: 'Nottingham Grade',
          complete: hasText(result.synoptic_data?.nottingham_grade),
        },
        {
          key: 'tumor_size_cm',
          label: 'Tumor Size (cm)',
          complete:
            result.synoptic_data?.tumor_size_cm !== undefined &&
            result.synoptic_data?.tumor_size_cm !== null &&
            String(result.synoptic_data.tumor_size_cm).trim() !== '' &&
            !Number.isNaN(Number(result.synoptic_data.tumor_size_cm)),
        },
        {
          key: 'margins',
          label: 'Surgical Margins',
          complete: hasText(result.synoptic_data?.margins),
        },
        {
          key: 'ptnm_stage',
          label: 'pTNM Stage',
          complete: hasText(result.synoptic_data?.ptnm_stage),
        },
      ]
    : [
        {
          key: 'result_value',
          label: 'Nilai Hasil',
          complete: hasText(result.result_value),
        },
        {
          key: 'abnormal_flag',
          label: 'Flag Interpretasi',
          complete: hasText(result.abnormal_flag),
        },
      ];

  const completedCount = items.filter((item) => item.complete).length;
  const percentage =
    items.length > 0 ? Math.round((completedCount / items.length) * 100) : 100;
  const missingLabels = items
    .filter((item) => !item.complete)
    .map((item) => item.label);

  return {
    isAnatomical,
    items,
    completedCount,
    percentage,
    allComplete: completedCount === items.length,
    missingLabels,
  };
}

export function SignOffTab({
  orders,
  results,
  onOrderFinalized,
  onNotify,
}: SignOffTabProps) {
  const { currentRole, identity } = useUserRole();
  const canSignOff = currentRole === 'Dokter Spesialis Patologi';
  const clinicalPrivilege = detectClinicalPrivilege(identity.actorName);

  const [filter, setFilter] = useState<SignOffFilter>('all');
  const [pathologyFilter, setPathologyFilter] = useState<PathologyFilter>('all');
  const [signingOrderId, setSigningOrderId] = useState<string | null>(null);
  const [notesDraftMap, setNotesDraftMap] = useState<Record<string, string>>(
    {}
  );
  const [criticalAckMap, setCriticalAckMap] = useState<Record<string, boolean>>(
    {}
  );
  const [lightbox, setLightbox] = useState<SlideLightboxState | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [amendedOrderIds, setAmendedOrderIds] = useState<Set<string>>(
    () => new Set()
  );
  const [amendTarget, setAmendTarget] = useState<AmendTargetState | null>(null);
  const [amendType, setAmendType] = useState<RevisionType>('addendum');
  const [amendReason, setAmendReason] = useState('');
  const [amendContent, setAmendContent] = useState('');
  const [amendAck, setAmendAck] = useState(false);
  const [savingAmend, setSavingAmend] = useState(false);

  useEffect(() => {
    if (!lightbox && !amendTarget) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (lightbox) setLightbox(null);
        if (amendTarget && !savingAmend) setAmendTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightbox, amendTarget, savingAmend]);

  const resultByOrderId = useMemo(
    () => new Map(results.map((r) => [r.order_id, r])),
    [results]
  );

  const filteredOrders = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'rejected');
    return activeOrders.filter((order) => {
      if (pathologyFilter !== 'all') {
        if (order.loinc_test?.pathology_type !== pathologyFilter) {
          return false;
        }
      }

      const res = resultByOrderId.get(order.id);
      const isOrderFinalized =
        order.status === 'final' ||
        order.status === 'amended' ||
        amendedOrderIds.has(order.id);
      if (filter === 'ready') {
        return Boolean(res) && !isOrderFinalized;
      }
      if (filter === 'final') {
        return isOrderFinalized;
      }
      if (filter === 'critical') {
        return isCriticalFlag(res?.abnormal_flag);
      }
      return true;
    });
  }, [orders, resultByOrderId, filter, pathologyFilter, amendedOrderIds]);

  const getPrivilegeError = (order: LabOrder): string | null => {
    if (!clinicalPrivilege) {
      return 'Gelar spesialis tidak terdeteksi. Login dengan nama yang mencantumkan Sp.PK atau Sp.PA.';
    }
    const orderType = order.loinc_test?.pathology_type;
    if (orderType === 'anatomical' && clinicalPrivilege !== 'PA') {
      return 'Di luar kewenangan klinis Anda. Pemeriksaan PA harus disahkan Dokter Sp.PA';
    }
    if (orderType === 'clinical' && clinicalPrivilege !== 'PK') {
      return 'Di luar kewenangan klinis Anda. Pemeriksaan PK harus disahkan Dokter Sp.PK';
    }
    if (!orderType) {
      return 'Jenis pemeriksaan patologi tidak diketahui.';
    }
    return null;
  };

  const handleSignOff = async (order: LabOrder, result: LabResult) => {
    if (!canSignOff) return;
    if (getPrivilegeError(order) || !clinicalPrivilege) return;
    const checklist = evaluateSignOffChecklist(order, result);
    const isCritical = isCriticalFlag(result.abnormal_flag);
    if (!checklist.allComplete) return;
    if (isCritical && !criticalAckMap[order.id]) return;

    setSigningOrderId(order.id);

    const now = new Date().toISOString();
    const finalNotes =
      notesDraftMap[order.id] !== undefined
        ? notesDraftMap[order.id].trim() || null
        : result.pathologist_notes;

    try {
      let updatedResult: LabResult = {
        ...result,
        pathologist_notes: finalNotes,
        verified_by: identity.actorName,
        verified_at: now,
      };

      if (isSupabaseConfigured) {
        const { data: resData, error: resError } = await supabase
          .from('lab_results')
          .update({
            verified_by: identity.actorName,
            verified_at: now,
            pathologist_notes: finalNotes,
          })
          .eq('id', result.id)
          .select()
          .single();

        if (resError) {
          onNotify(
            'error',
            `Gagal memperbarui verifikasi lab_results: ${resError.message}`
          );
          return;
        }

        const { error: orderError } = await supabase
          .from('lab_orders')
          .update({ status: 'final' })
          .eq('id', order.id);

        if (orderError) {
          onNotify(
            'error',
            `Gagal memperbarui status lab_orders menjadi final: ${orderError.message}`
          );
          return;
        }

        if (resData) {
          updatedResult = resData as LabResult;
        }
      }

      await recordAuditLog({
        actorName: identity.actorName,
        actorRole: currentRole,
        action: 'FINALIZE_DIAGNOSTIC_REPORT',
        resourceType: 'lab_results',
        resourceId:
          updatedResult.fhir_diagnostic_report_id ?? updatedResult.id,
        metadata: {
          order_id: order.id,
          order_number: order.order_number,
          loinc_code: order.loinc_code,
          result_value: updatedResult.result_value,
          abnormal_flag: updatedResult.abnormal_flag,
          clinical_privilege: clinicalPrivilege,
          verified_by: identity.actorName,
          verified_at: now,
          ...(isCritical ? { critical_acknowledged: true } : {}),
        },
      });

      onOrderFinalized(order.id, updatedResult);
      onNotify(
        'success',
        `Laporan ${order.order_number} (${order.patient?.full_name ?? 'Pasien'}) telah disahkan FINAL oleh ${identity.actorName}.`
      );
    } catch {
      onNotify('error', 'Terjadi kesalahan saat melakukan Sign-Off Final.');
    } finally {
      setSigningOrderId(null);
    }
  };

  const openAmendModal = (order: LabOrder, result: LabResult) => {
    if (!canSignOff || getPrivilegeError(order)) return;
    setAmendTarget({ order, result });
    setAmendType('addendum');
    setAmendReason('');
    setAmendContent('');
    setAmendAck(false);
  };

  const canSubmitAmend =
    canSignOff &&
    Boolean(amendTarget) &&
    Boolean(clinicalPrivilege) &&
    !(amendTarget ? getPrivilegeError(amendTarget.order) : null) &&
    amendReason.trim().length >= 10 &&
    amendContent.trim().length > 0 &&
    amendAck &&
    !savingAmend;

  const handleSaveAmendment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendTarget || !canSignOff) return;
    if (!clinicalPrivilege || getPrivilegeError(amendTarget.order)) return;
    if (amendReason.trim().length < 10 || !amendContent.trim() || !amendAck) {
      return;
    }

    const { order, result } = amendTarget;
    const oldVersion = result.version ?? 1;
    const newVersion = oldVersion + 1;
    const now = new Date().toISOString();
    const prefix = amendType === 'addendum' ? 'ADDENDUM' : 'KOREKSI';
    const noteLine = `[${prefix} v${newVersion} - ${formatDateTime(now)} - ${identity.actorName}]: ${amendContent.trim()}`;
    const updatedNotes = result.pathologist_notes?.trim()
      ? `${result.pathologist_notes.trim()}\n${noteLine}`
      : noteLine;

    setSavingAmend(true);
    try {
      let updatedResult: LabResult = {
        ...result,
        version: newVersion,
        pathologist_notes: updatedNotes,
        verified_by: identity.actorName,
        verified_at: now,
      };

      if (isSupabaseConfigured) {
        const { data: resData, error: resError } = await supabase
          .from('lab_results')
          .update({
            version: newVersion,
            pathologist_notes: updatedNotes,
            verified_by: identity.actorName,
            verified_at: now,
          })
          .eq('id', result.id)
          .select()
          .single();

        if (resError) {
          onNotify(
            'error',
            `Gagal menyimpan revisi lab_results: ${resError.message}`
          );
          return;
        }

        const { error: orderError } = await supabase
          .from('lab_orders')
          .update({ status: 'amended' })
          .eq('id', order.id);

        if (orderError) {
          onNotify(
            'error',
            `Gagal memperbarui status lab_orders menjadi amended: ${orderError.message}`
          );
          return;
        }

        if (resData) {
          updatedResult = resData as LabResult;
        }
      }

      await recordAuditLog({
        actorName: identity.actorName,
        actorRole: currentRole,
        action: 'AMEND_DIAGNOSTIC_REPORT',
        resourceType: 'lab_results',
        resourceId:
          updatedResult.fhir_diagnostic_report_id ?? updatedResult.id,
        metadata: {
          order_id: order.id,
          order_number: order.order_number,
          revision_type: amendType,
          reason: amendReason.trim(),
          old_version: oldVersion,
          new_version: newVersion,
          clinical_privilege: clinicalPrivilege,
          verified_by: identity.actorName,
          verified_at: now,
        },
      });

      setAmendedOrderIds((prev) => {
        const next = new Set(prev);
        next.add(order.id);
        return next;
      });
      onOrderFinalized(order.id, updatedResult);
      setAmendTarget(null);
      onNotify(
        'success',
        `Laporan ${order.order_number} berhasil direvisi (${prefix} v${newVersion}) oleh ${identity.actorName}.`
      );
    } catch {
      onNotify('error', 'Terjadi kesalahan saat menyimpan revisi laporan.');
    } finally {
      setSavingAmend(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Role Guard Banner */}
      {!canSignOff ? (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)] px-4 py-3 text-xs text-[var(--color-warn)]">
          <Lock className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Otorisasi Terbatas — Peran aktif saat ini: {currentRole}
            </p>
            <p className="mt-0.5">
              Tombol <strong>Sign-Off Final</strong> hanya diizinkan untuk{' '}
              <strong>Dokter Spesialis Patologi</strong>. Ganti peran aktif di pojok kiri bawah sidebar untuk mengesahkan laporan diagnostik.
            </p>
          </div>
        </div>
      ) : !clinicalPrivilege ? (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] px-4 py-3 text-xs text-[var(--color-critical)]">
          <Lock className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Akses verifikasi sebagai {identity.actorName} ({currentRole})
            </p>
            <p className="mt-0.5">
              Gelar spesialis tidak terdeteksi. Login dengan nama yang mencantumkan Sp.PK atau Sp.PA.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] px-4 py-3 text-xs text-[var(--color-accent-deep)]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              Akses verifikasi aktif sebagai{' '}
              <strong>{identity.actorName}</strong> (Dokter Spesialis Patologi).
            </span>
          </div>
          <span className="font-semibold px-2.5 py-0.5 rounded-full bg-white/80 border border-[var(--color-accent-border)] text-[var(--color-accent-deep)]">
            Kewenangan klinis:{' '}
            {clinicalPrivilege === 'PK'
              ? 'Patologi Klinik (Sp.PK)'
              : 'Patologi Anatomi (Sp.PA)'}
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1 text-xs">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'ready', label: 'Siap Sign-Off' },
                { id: 'final', label: 'Sudah Final' },
                { id: 'critical', label: 'Nilai Kritis' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={cn(
                  'px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer',
                  filter === item.id
                    ? 'bg-[var(--color-accent)] text-white'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1 text-xs">
            {(
              [
                { id: 'all', label: 'Semua Jenis' },
                { id: 'clinical', label: 'PK' },
                { id: 'anatomical', label: 'PA' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPathologyFilter(item.id)}
                className={cn(
                  'px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer',
                  pathologyFilter === item.id
                    ? 'bg-[var(--color-ink)] text-white'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <span className="text-xs text-[var(--color-muted)]">
          Menampilkan {filteredOrders.length} pemeriksaan
        </span>
      </div>

      {/* Daftar Order & Hasil untuk Sign-Off */}
      <div className="space-y-4">
        {filteredOrders.map((order) => {
          const result = resultByOrderId.get(order.id);
          const isAmended =
            order.status === 'amended' || amendedOrderIds.has(order.id);
          const isFinal = order.status === 'final' || isAmended;
          const reportVersion = result?.version ?? 1;
          const isCritical = isCriticalFlag(result?.abnormal_flag);
          const isAnatomicalOrder =
            order.loinc_test?.pathology_type === 'anatomical' ||
            Boolean(result?.synoptic_data);
          const checklist = result
            ? evaluateSignOffChecklist(order, result)
            : null;
          const isCriticalAcknowledged =
            !isCritical || Boolean(criticalAckMap[order.id]);
          const privilegeError = canSignOff ? getPrivilegeError(order) : null;
          const hasClinicalPrivilege = privilegeError === null;
          const canExecuteSignOff =
            canSignOff &&
            hasClinicalPrivilege &&
            Boolean(result) &&
            !isFinal &&
            Boolean(checklist?.allComplete) &&
            isCriticalAcknowledged;
          const canExecuteAmend =
            canSignOff && hasClinicalPrivilege && Boolean(result) && isFinal;
          const isSigning = signingOrderId === order.id;

          let signOffBlockedReason: string | null = null;
          if (!isFinal) {
            if (!canSignOff) {
              signOffBlockedReason = 'Khusus peran Dokter Spesialis Patologi.';
            } else if (privilegeError) {
              signOffBlockedReason = privilegeError;
            } else if (!result) {
              signOffBlockedReason = 'Hasil analitik belum tersedia.';
            } else if (checklist && !checklist.allComplete) {
              signOffBlockedReason = `Checklist belum lengkap (${checklist.percentage}%): ${checklist.missingLabels.join(', ')}.`;
            } else if (isCritical && !isCriticalAcknowledged) {
              signOffBlockedReason =
                'Konfirmasi pelaporan Nilai Kritis (Read-Back) wajib dicentang.';
            }
          }

          const pathologyType = order.loinc_test?.pathology_type;
          const pathologyLabel =
            pathologyType === 'clinical'
              ? 'PK'
              : pathologyType === 'anatomical'
                ? 'PA'
                : 'Jenis tidak diketahui';
          const pathologyTitle =
            pathologyType === 'clinical'
              ? 'Patologi Klinik'
              : pathologyType === 'anatomical'
                ? 'Patologi Anatomi'
                : 'Jenis tidak diketahui';
          const priorityBadgeClass =
            order.priority === 'routine'
              ? 'bg-[var(--color-paper)] text-[var(--color-muted)] border-[var(--color-rule)]'
              : PRIORITY_BADGE[order.priority];

          const slideImageUrl = result?.synoptic_data?.slide_image_data_url;
          const slideCaption = result?.synoptic_data?.slide_caption;

          return (
            <div
              key={order.id}
              className={cn(
                'card-elevated p-5 space-y-4',
                isCritical &&
                  'border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)]/25'
              )}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--color-ink)]">
                      {order.order_number}
                    </span>
                    {isCritical && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--color-critical)] text-white">
                        <AlertCircle className="h-3 w-3" />
                        NILAI KRITIS
                      </span>
                    )}
                    <span
                      title={pathologyTitle}
                      className="px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-[var(--color-paper)] text-[var(--color-ink-2)] border-[var(--color-rule)]"
                    >
                      {pathologyLabel}
                    </span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[11px] font-medium border capitalize',
                        priorityBadgeClass
                      )}
                    >
                      {order.priority}
                    </span>
                    {!isFinal && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium border bg-[var(--color-paper)] text-[var(--color-ink-2)] border-[var(--color-rule)]">
                        {ORDER_STATUS_LABEL[order.status]}
                      </span>
                    )}
                  </div>

                  <p className="text-base font-bold text-[var(--color-ink)]">
                    {order.patient?.full_name ?? 'Pasien'}{' '}
                    <span className="font-mono text-xs font-normal text-[var(--color-muted)]">
                      ({order.patient?.mrn ?? '-'})
                    </span>
                  </p>
                  <p className="text-xs text-[var(--color-ink-2)]">
                    <span className="font-mono">LOINC {order.loinc_code}</span> —{' '}
                    {order.loinc_test?.test_name ?? 'Pemeriksaan Patologi'} (DPJP:{' '}
                    {order.doctor_name})
                  </p>
                </div>

                <div className="shrink-0 flex flex-col sm:items-end gap-1.5">
                  {isFinal ? (
                    <div className="flex flex-col sm:items-end gap-1.5">
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        {isAmended ? (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                            <History className="h-3.5 w-3.5" />
                            <span>Revisi (V{reportVersion})</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>Final (V{reportVersion})</span>
                          </div>
                        )}
                        {result && (
                          <button
                            type="button"
                            disabled={!canExecuteAmend}
                            onClick={() => openAmendModal(order, result)}
                            className={cn(
                              'h-9 px-3.5 rounded-[var(--radius-control)] text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors',
                              canExecuteAmend
                                ? 'border-[var(--color-rule-strong)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-paper)] cursor-pointer'
                                : 'border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-muted)] cursor-not-allowed'
                            )}
                          >
                            {!canExecuteAmend && <Lock className="h-3.5 w-3.5" />}
                            {canExecuteAmend && <FileEdit className="h-3.5 w-3.5" />}
                            <span>Revisi Laporan (Amended)</span>
                          </button>
                        )}
                      </div>
                      {canSignOff && privilegeError && (
                        <p className="text-[11px] text-[var(--color-critical)] max-w-[280px] sm:text-right leading-snug">
                          {privilegeError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!canExecuteSignOff || isSigning}
                        onClick={() => result && handleSignOff(order, result)}
                        className={cn(
                          'h-9 px-4 rounded-[var(--radius-control)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors',
                          canExecuteSignOff
                            ? 'bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-deep)] cursor-pointer'
                            : 'bg-[var(--color-paper-2)] text-[var(--color-muted)] cursor-not-allowed'
                        )}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isSigning ? 'Mengesahkan...' : 'Sign-Off Final'}
                      </button>
                      {signOffBlockedReason && (
                        <p className="text-[11px] text-[var(--color-critical)] max-w-[260px] sm:text-right leading-snug">
                          {signOffBlockedReason}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              {result ? (
                <div className="rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-medium text-[var(--color-muted)]">
                        Hasil Pemeriksaan
                      </span>
                      <p className="text-sm font-mono font-bold text-[var(--color-ink)] mt-0.5">
                        {result.result_value}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-xs border self-start sm:self-center',
                        ABNORMAL_FLAG_BADGE[result.abnormal_flag]
                      )}
                    >
                      {ABNORMAL_FLAG_LABEL[result.abnormal_flag]}
                    </span>
                  </div>

                  {/* Ringkasan Synoptic PA jika ada */}
                  {result.synoptic_data && (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-[var(--color-rule)] text-xs">
                      {result.synoptic_data.histologic_type && (
                        <div>
                          <dt className="text-[var(--color-muted)]">
                            Histologic Type
                          </dt>
                          <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                            {result.synoptic_data.histologic_type}
                          </dd>
                        </div>
                      )}
                      {result.synoptic_data.nottingham_grade && (
                        <div>
                          <dt className="text-[var(--color-muted)]">
                            Nottingham Grade
                          </dt>
                          <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                            {result.synoptic_data.nottingham_grade}
                          </dd>
                        </div>
                      )}
                      {result.synoptic_data.tumor_size_cm !== undefined && (
                        <div>
                          <dt className="text-[var(--color-muted)]">
                            Tumor Size
                          </dt>
                          <dd className="font-mono font-semibold text-[var(--color-ink)] mt-0.5">
                            {result.synoptic_data.tumor_size_cm} cm
                          </dd>
                        </div>
                      )}
                      {result.synoptic_data.margins && (
                        <div>
                          <dt className="text-[var(--color-muted)]">
                            Surgical Margins
                          </dt>
                          <dd className="font-medium text-[var(--color-ink)] mt-0.5">
                            {result.synoptic_data.margins}
                          </dd>
                        </div>
                      )}
                      {result.synoptic_data.ptnm_stage && (
                        <div>
                          <dt className="text-[var(--color-muted)]">
                            pTNM Stage
                          </dt>
                          <dd className="font-mono font-semibold text-[var(--color-ink)] mt-0.5">
                            {result.synoptic_data.ptnm_stage}
                          </dd>
                        </div>
                      )}
                      {result.synoptic_data.ihc_panel_recommended &&
                        result.synoptic_data.ihc_panel_recommended.length > 0 && (
                          <div>
                            <dt className="text-[var(--color-muted)]">
                              IHC Panel
                            </dt>
                            <dd className="font-mono font-medium text-[var(--color-ink)] mt-0.5">
                              {result.synoptic_data.ihc_panel_recommended.join(
                                ', '
                              )}
                            </dd>
                          </div>
                        )}
                    </dl>
                  )}

                  {/* Foto Preparat PA + Lightbox */}
                  {isAnatomicalOrder && (
                    <div className="pt-2 border-t border-[var(--color-rule)]">
                      {slideImageUrl ? (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setZoomLevel(1);
                              setLightbox({
                                src: slideImageUrl,
                                caption: slideCaption,
                                title: `${order.order_number} - ${order.patient?.full_name ?? 'Pasien'}`,
                              });
                            }}
                            className="group relative h-24 w-36 shrink-0 rounded-[var(--radius-control)] overflow-hidden border border-[var(--color-rule-strong)] bg-[var(--color-paper)] cursor-pointer text-left"
                            aria-label="Perbesar foto preparat PA"
                          >
                            <Image
                              src={slideImageUrl}
                              alt={
                                slideCaption ||
                                'Foto preparat mikroskopis Patologi Anatomi'
                              }
                              fill
                              unoptimized={slideImageUrl.startsWith('data:')}
                              sizes="144px"
                              className="object-cover"
                            />
                            <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                              <ZoomIn className="h-3 w-3" />
                              Perbesar
                            </span>
                          </button>
                          <div className="space-y-1 text-xs">
                            <p className="font-semibold text-[var(--color-ink)]">
                              Foto Preparat Patologi Anatomi
                            </p>
                            <p className="text-[var(--color-ink-2)]">
                              {slideCaption ||
                                'Klik thumbnail untuk memperbesar preparat mikroskopis.'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)] px-3 py-2 text-xs text-[var(--color-warn)]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>Foto preparat belum diunggah oleh Analis</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Checklist Kelengkapan Sebelum Sign-Off (Gaya CAP Synoptic) */}
                  {checklist && (
                    <div className="rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)]">
                          <ClipboardList className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                          <span>
                            {checklist.isAnatomical
                              ? 'Checklist Kelengkapan Sinoptik (CAP)'
                              : 'Checklist Kelengkapan Hasil PK'}
                          </span>
                        </div>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border tabular-nums',
                            checklist.allComplete
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-[var(--color-critical-soft)] text-[var(--color-critical)] border-[var(--color-critical-rule)]'
                          )}
                        >
                          {checklist.completedCount}/{checklist.items.length} ({checklist.percentage}%)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {checklist.items.map((item) => (
                          <div
                            key={item.key}
                            className="flex items-center gap-2 text-xs"
                          >
                            {item.complete ? (
                              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                                <Check className="h-3 w-3" />
                              </span>
                            ) : (
                              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-100 text-rose-700 shrink-0">
                                <X className="h-3 w-3" />
                              </span>
                            )}
                            <span
                              className={cn(
                                item.complete
                                  ? 'text-[var(--color-ink)] font-medium'
                                  : 'text-[var(--color-critical)] font-semibold'
                              )}
                            >
                              {item.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Pengingat Nilai Kritis (KARS SKP / Read-Back) */}
                  {isCritical && (
                    <div className="rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-start gap-2 text-[var(--color-critical)]">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">
                            Pengingat Nilai Kritis (KARS SKP / Protokol Read-Back)
                          </p>
                          <p className="mt-0.5 text-[var(--color-ink-2)]">
                            Hasil berada pada ambang kritis dan wajib dikomunikasikan segera kepada DPJP ({order.doctor_name}).
                          </p>
                        </div>
                      </div>

                      {!isFinal && (
                        <label className="flex items-start gap-2 text-[var(--color-ink)] font-medium cursor-pointer select-none pt-1 border-t border-[var(--color-critical-rule)]">
                          <input
                            type="checkbox"
                            checked={Boolean(criticalAckMap[order.id])}
                            onChange={(e) =>
                              setCriticalAckMap((prev) => ({
                                ...prev,
                                [order.id]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 h-4 w-4 rounded border-[var(--color-critical-rule)] accent-[var(--color-critical)]"
                          />
                          <span>
                            Saya memahami hasil ini kritis dan akan/telah dilaporkan ke DPJP dengan protokol Read-Back.
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {/* Catatan Verifikasi Patolog */}
                  {canSignOff && hasClinicalPrivilege && !isFinal ? (
                    <div className="pt-2 border-t border-[var(--color-rule)]">
                      <label className="block text-[11px] font-semibold text-[var(--color-ink-2)] mb-1">
                        Catatan Verifikasi Patolog (sebelum Sign-Off Final)
                      </label>
                      <textarea
                        rows={2}
                        value={
                          notesDraftMap[order.id] ??
                          result.pathologist_notes ??
                          ''
                        }
                        onChange={(e) =>
                          setNotesDraftMap((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                        placeholder="Tambahkan catatan akhir patolog jika diperlukan..."
                        className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-1.5 text-xs text-[var(--color-ink)]"
                      />
                    </div>
                  ) : !isFinal ? (
                    <div className="pt-2 border-t border-[var(--color-rule)] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink-2)]">
                          <Lock className="h-3 w-3 text-[var(--color-muted)]" />
                          <span>Catatan Verifikasi Patolog</span>
                        </span>
                        <span className="text-[11px] text-[var(--color-muted)]">
                          Hanya dapat diedit oleh dokter sesuai kewenangan klinis
                        </span>
                      </div>
                      <div className="rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2 text-xs text-[var(--color-ink-2)] whitespace-pre-line leading-relaxed">
                        {result.pathologist_notes || 'Belum ada catatan patolog.'}
                      </div>
                    </div>
                  ) : (
                    result.pathologist_notes && (
                      <div className="text-xs text-[var(--color-ink-2)] pt-2 border-t border-[var(--color-rule)] space-y-1">
                        <p className="font-semibold text-[var(--color-ink)]">
                          Catatan Patolog:
                        </p>
                        <p className="whitespace-pre-line leading-relaxed">
                          {result.pathologist_notes}
                        </p>
                      </div>
                    )
                  )}

                  {result.verified_by && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--color-rule)] text-[11px] text-[var(--color-muted)]">
                      <span>
                        Diverifikasi oleh:{' '}
                        <strong className="text-[var(--color-ink)]">
                          {result.verified_by}
                        </strong>
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatDateTime(result.verified_at)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--color-rule-strong)] bg-[var(--color-paper)] px-4 py-3 text-xs text-[var(--color-muted)]">
                  Belum ada hasil analitik untuk order ini. Lengkapi penerimaan spesimen dan input hasil pada tab <strong>Input Hasil PK &amp; PA</strong> sebelum melakukan Sign-Off Final.
                </div>
              )}
            </div>
          );
        })}

        {filteredOrders.length === 0 && (
          <div className="card-elevated p-8 text-center text-xs text-[var(--color-muted)]">
            Tidak ada pemeriksaan pada filter ini.
          </div>
        )}
      </div>

      {/* Modal Revisi Laporan (Amended / Addendum) */}
      {amendTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => {
            if (!savingAmend) setAmendTarget(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Revisi Laporan Diagnostik (Amended)"
        >
          <form
            onSubmit={handleSaveAmendment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto card-elevated p-6 space-y-4 bg-[var(--color-surface)]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[var(--color-ink)] flex items-center gap-2">
                  <FileEdit className="h-4 w-4 text-[var(--color-accent)]" />
                  <span>Revisi Laporan Diagnostik (Amended)</span>
                </h2>
                <p className="text-xs text-[var(--color-muted)] mt-0.5">
                  <span className="font-mono font-semibold text-[var(--color-ink)]">
                    {amendTarget.order.order_number}
                  </span>{' '}
                  — {amendTarget.order.patient?.full_name ?? 'Pasien'} (Versi saat ini: v
                  {amendTarget.result.version ?? 1} → v
                  {(amendTarget.result.version ?? 1) + 1})
                </p>
              </div>
              <button
                type="button"
                disabled={savingAmend}
                onClick={() => setAmendTarget(null)}
                className="p-1.5 rounded-[var(--radius-control)] text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] cursor-pointer disabled:opacity-50"
                aria-label="Tutup modal revisi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[var(--color-ink-2)]">
                Jenis Revisi Laporan
              </label>
              <div className="grid grid-cols-1 gap-2">
                <label
                  className={cn(
                    'flex items-start gap-2.5 rounded-[var(--radius-control)] border p-3 text-xs cursor-pointer transition-colors',
                    amendType === 'addendum'
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                      : 'border-[var(--color-rule)] bg-[var(--color-paper)]'
                  )}
                >
                  <input
                    type="radio"
                    name="amend-type"
                    value="addendum"
                    checked={amendType === 'addendum'}
                    onChange={() => setAmendType('addendum')}
                    className="mt-0.5 accent-[var(--color-accent)]"
                  />
                  <div>
                    <p className="font-semibold text-[var(--color-ink)]">
                      Addendum (informasi tambahan, misal hasil IHC)
                    </p>
                    <p className="text-[var(--color-muted)] mt-0.5">
                      Menambahkan informasi klinis atau panel imunohistokimia lanjutan tanpa mengubah hasil awal.
                    </p>
                  </div>
                </label>

                <label
                  className={cn(
                    'flex items-start gap-2.5 rounded-[var(--radius-control)] border p-3 text-xs cursor-pointer transition-colors',
                    amendType === 'correction'
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                      : 'border-[var(--color-rule)] bg-[var(--color-paper)]'
                  )}
                >
                  <input
                    type="radio"
                    name="amend-type"
                    value="correction"
                    checked={amendType === 'correction'}
                    onChange={() => setAmendType('correction')}
                    className="mt-0.5 accent-[var(--color-accent)]"
                  />
                  <div>
                    <p className="font-semibold text-[var(--color-ink)]">
                      Koreksi (perubahan diagnosis/hasil)
                    </p>
                    <p className="text-[var(--color-muted)] mt-0.5">
                      Merevisi interpretasi atau diagnosis patologi setelah tinjauan ulang spesimen/slide.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="amend-reason-input"
                  className="block text-xs font-semibold text-[var(--color-ink-2)]"
                >
                  Alasan Revisi <span className="text-[var(--color-critical)]">*</span>
                </label>
                <span
                  className={cn(
                    'text-[11px] font-mono tabular-nums',
                    amendReason.trim().length >= 10
                      ? 'text-emerald-700'
                      : 'text-[var(--color-muted)]'
                  )}
                >
                  {amendReason.trim().length}/10 min karakter
                </span>
              </div>
              <input
                id="amend-reason-input"
                type="text"
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                placeholder="Contoh: Hasil pemeriksaan imunohistokimia ER/PR/HER2 telah selesai..."
                className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-xs text-[var(--color-ink)]"
              />
              {amendReason.trim().length > 0 && amendReason.trim().length < 10 && (
                <p className="text-[11px] text-[var(--color-critical)] mt-1">
                  Alasan revisi minimal 10 karakter.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="amend-content-input"
                className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5"
              >
                Isi {amendType === 'addendum' ? 'Addendum' : 'Koreksi'} untuk Catatan Patolog{' '}
                <span className="text-[var(--color-critical)]">*</span>
              </label>
              <textarea
                id="amend-content-input"
                rows={4}
                value={amendContent}
                onChange={(e) => setAmendContent(e.target.value)}
                placeholder={
                  amendType === 'addendum'
                    ? 'Contoh: ER positif kuat (90%), PR positif (70%), HER2 negatif (skor 1+), Ki-67 25%.'
                    : 'Tuliskan rincian koreksi diagnosis atau hasil pemeriksaan...'
                }
                className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]"
              />
            </div>

            <label className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)] p-3 text-xs text-[var(--color-ink)] font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={amendAck}
                onChange={(e) => setAmendAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[var(--color-warn-rule)] accent-[var(--color-accent)]"
              />
              <span>
                Saya memahami DPJP ({amendTarget.order.doctor_name}) akan menerima notifikasi bahwa laporan direvisi.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--color-rule)]">
              <button
                type="button"
                disabled={savingAmend}
                onClick={() => setAmendTarget(null)}
                className="h-9 px-3.5 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!canSubmitAmend}
                className={cn(
                  'h-9 px-4 rounded-[var(--radius-control)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors',
                  canSubmitAmend
                    ? 'bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-deep)] cursor-pointer'
                    : 'bg-[var(--color-paper-2)] text-[var(--color-muted)] cursor-not-allowed'
                )}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {savingAmend ? 'Menyimpan Revisi...' : 'Simpan Revisi (Amended)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Lightbox Foto Preparat PA */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Foto Preparat PA"
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] card-elevated overflow-hidden flex flex-col bg-[var(--color-surface)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--color-rule)] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--color-ink)] truncate">
                  {lightbox.title}
                </p>
                {lightbox.caption && (
                  <p className="text-xs text-[var(--color-muted)] truncate">
                    {lightbox.caption}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setZoomLevel((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
                  }
                  disabled={zoomLevel <= 0.5}
                  className="h-8 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  aria-label="Perkecil gambar"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                  <span>Zoom Out</span>
                </button>
                <span className="px-2 text-xs font-mono font-semibold text-[var(--color-ink)] tabular-nums">
                  {Math.round(zoomLevel * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setZoomLevel((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
                  }
                  disabled={zoomLevel >= 3}
                  className="h-8 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  aria-label="Perbesar gambar"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  <span>Zoom In</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="h-8 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)] text-xs font-semibold text-[var(--color-ink)] inline-flex items-center gap-1 cursor-pointer ml-1"
                  aria-label="Tutup lightbox"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-950/90 p-6 flex items-center justify-center min-h-[360px]">
              <div
                style={{ transform: `scale(${zoomLevel})`, transformOrigin: 'center center' }}
                className="transition-transform duration-150"
              >
                <Image
                  src={lightbox.src}
                  alt={lightbox.caption || 'Foto preparat mikroskopis PA'}
                  width={900}
                  height={640}
                  unoptimized={lightbox.src.startsWith('data:')}
                  className="max-h-[65vh] w-auto object-contain rounded border border-slate-700"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
