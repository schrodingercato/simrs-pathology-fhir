'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  ShieldCheck,
  UserCheck,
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
  ORDER_STATUS_BADGE,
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

export function SignOffTab({
  orders,
  results,
  onOrderFinalized,
  onNotify,
}: SignOffTabProps) {
  const { currentRole, identity } = useUserRole();
  const canSignOff = currentRole === 'Dokter Spesialis Patologi';

  const [filter, setFilter] = useState<SignOffFilter>('all');
  const [signingOrderId, setSigningOrderId] = useState<string | null>(null);
  const [notesDraftMap, setNotesDraftMap] = useState<Record<string, string>>(
    {}
  );

  const resultByOrderId = useMemo(
    () => new Map(results.map((r) => [r.order_id, r])),
    [results]
  );

  const filteredOrders = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'rejected');
    return activeOrders.filter((order) => {
      const res = resultByOrderId.get(order.id);
      if (filter === 'ready') {
        return Boolean(res) && order.status !== 'final';
      }
      if (filter === 'final') {
        return order.status === 'final';
      }
      if (filter === 'critical') {
        return isCriticalFlag(res?.abnormal_flag);
      }
      return true;
    });
  }, [orders, resultByOrderId, filter]);

  const handleSignOff = async (order: LabOrder, result: LabResult) => {
    if (!canSignOff) return;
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
          verified_by: identity.actorName,
          verified_at: now,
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
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] px-4 py-3 text-xs text-[var(--color-accent-deep)]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              Akses verifikasi aktif sebagai{' '}
              <strong>{identity.actorName}</strong> (Dokter Spesialis Patologi).
            </span>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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

        <span className="text-xs text-[var(--color-muted)]">
          Menampilkan {filteredOrders.length} pemeriksaan
        </span>
      </div>

      {/* Daftar Order & Hasil untuk Sign-Off */}
      <div className="space-y-4">
        {filteredOrders.map((order) => {
          const result = resultByOrderId.get(order.id);
          const isFinal = order.status === 'final';
          const isCritical = isCriticalFlag(result?.abnormal_flag);
          const canExecuteSignOff =
            canSignOff && Boolean(result) && !isFinal;
          const isSigning = signingOrderId === order.id;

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
                        'px-2.5 py-0.5 rounded-full text-[11px] font-medium border',
                        ORDER_STATUS_BADGE[order.status]
                      )}
                    >
                      {ORDER_STATUS_LABEL[order.status]}
                    </span>
                    {isCritical && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--color-critical)] text-white">
                        <AlertCircle className="h-3 w-3" />
                        NILAI KRITIS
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

                <div className="shrink-0">
                  {isFinal ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Disahkan Final</span>
                    </div>
                  ) : (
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

                  {/* Catatan Verifikasi Patolog */}
                  {canSignOff && !isFinal ? (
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
                  ) : (
                    result.pathologist_notes && (
                      <p className="text-xs text-[var(--color-ink-2)] pt-2 border-t border-[var(--color-rule)]">
                        <span className="font-semibold">Catatan Patolog:</span>{' '}
                        {result.pathologist_notes}
                      </p>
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
    </div>
  );
}
