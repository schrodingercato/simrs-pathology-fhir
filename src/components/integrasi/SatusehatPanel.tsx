'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, Send } from 'lucide-react';
import { canAct } from '@/lib/access-matrix';
import { buildSatusehatServiceRequest } from '@/lib/clinical';
import { formatDateTime } from '@/lib/utils';
import type { LabOrder, LabResult } from '@/types/simrs';
import {
  actionLabel,
  actionTone,
  apiJson,
  type PrevalidationView,
  type SatusehatStatusView,
  type SyncHistoryView,
} from './client';

interface SyncResponse {
  ok?: boolean;
  mode?: string;
  httpStatus?: number;
  satusehatResourceId?: string;
  encounterId?: string;
  serviceRequestId?: string | null;
  observationId?: string | null;
  message?: string;
  error?: string;
  duplicate?: boolean;
  lastSync?: SyncHistoryView;
  prevalidation?: PrevalidationView;
}

interface Snapshot {
  key: string;
  status: SatusehatStatusView | null;
  report: PrevalidationView | null;
  history: SyncHistoryView[];
}

const SEVERITY_TEXT: Record<string, { label: string; className: string }> = {
  error: { label: 'Error', className: 'text-[var(--color-critical)]' },
  warning: { label: 'Peringatan', className: 'text-[var(--color-warn)]' },
  information: { label: 'Info', className: 'text-[var(--color-muted)]' },
};

/**
 * Tab FHIR R4 / SATUSEHAT di modal order: pra-validasi payload, kirim ke
 * SATUSEHAT (khusus IT RS), penanganan kirim ganda, riwayat kirim per order,
 * dan payload JSON. Admin SIMRS hanya bisa melihat.
 */
export function SatusehatPanel({
  order,
  result,
  role,
  actorName,
}: {
  order: LabOrder;
  result?: LabResult;
  role: string;
  actorName: string;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<{ status: number; data: SyncResponse } | null>(null);
  const [copied, setCopied] = useState(false);

  const allowedToSend = canAct(role, 'fhir_satusehat');
  const requestKey = `${order.id}#${refreshTick}`;
  const payload = buildSatusehatServiceRequest(order);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiJson<SatusehatStatusView>('/api/satusehat', role),
      apiJson<PrevalidationView>('/api/satusehat/validate', role, {
        method: 'POST',
        body: { order, result: result ?? null },
      }),
      apiJson<{ data?: SyncHistoryView[] }>(
        `/api/satusehat/history?order_number=${encodeURIComponent(order.order_number)}&limit=10`,
        role
      ),
    ]).then(([status, report, history]) => {
      if (cancelled) return;
      setSnapshot({
        key: requestKey,
        status: status.status < 400 ? status.data : null,
        report: report.status < 400 ? report.data : null,
        history: history.data.data ?? [],
      });
    });
    return () => {
      cancelled = true;
    };
  }, [requestKey, order, result, role]);

  const loading = snapshot?.key !== requestKey;
  const report = snapshot?.report;
  const status = snapshot?.status;

  const send = async (force: boolean) => {
    setSending(true);
    try {
      const res = await apiJson<SyncResponse>('/api/satusehat', role, {
        method: 'POST',
        body: { order, result: result ?? null, actorName, actorRole: role, force },
      });
      setOutcome(res);
      setRefreshTick((t) => t + 1);
    } finally {
      setSending(false);
    }
  };

  const copyPayload = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] pb-3">
        <div>
          <p className="text-sm font-semibold text-[var(--color-ink)]">Kirim ke SATUSEHAT</p>
          <p className="text-[var(--color-muted)] mt-0.5">
            {status
              ? `${status.mode === 'live-sandbox' ? 'Sandbox Kemenkes (live)' : 'Mode simulator'} · Organization ${status.organization_id}`
              : 'Memeriksa koneksi...'}
          </p>
        </div>
        {allowedToSend ? (
          <button
            type="button"
            disabled={sending || loading || !report?.ok}
            onClick={() => send(false)}
            className="h-9 px-3.5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? 'Mengirim...' : 'Kirim ke SATUSEHAT'}
          </button>
        ) : (
          <span className="text-[var(--color-muted)]">Hanya lihat · pengiriman oleh Unit IT RS</span>
        )}
      </div>

      <section>
        <p className="font-semibold text-[var(--color-ink-2)] mb-1.5">Pemeriksaan sebelum kirim</p>
        {loading && !report ? (
          <p className="text-[var(--color-muted)]">Memvalidasi payload...</p>
        ) : report ? (
          <>
            {report.issues.length > 0 && (
              <ul className="border border-[var(--color-rule)] rounded-[var(--radius-control)] divide-y divide-[var(--color-rule)]">
                {report.issues.map((issue, i) => {
                  const sev = SEVERITY_TEXT[issue.severity];
                  return (
                    <li key={i} className="px-3 py-2 grid grid-cols-[5.5rem_1fr] gap-2">
                      <span className={`font-semibold ${sev.className}`}>{sev.label}</span>
                      <span>
                        <span className="text-[var(--color-ink)]">{issue.message}</span>
                        <span className="block font-mono text-[10px] text-[var(--color-muted)]">
                          {issue.field}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className={`mt-1.5 ${report.ok ? 'text-[var(--color-ink-2)]' : 'text-[var(--color-critical)]'}`}>
              {report.ok
                ? `Lolos validasi. Urutan kirim: ${report.willSend.join(' → ')}.`
                : `${report.errors} error harus diperbaiki sebelum dikirim.`}
            </p>
          </>
        ) : (
          <p className="text-[var(--color-critical)]">Validasi tidak dapat dijalankan.</p>
        )}
      </section>

      {outcome && (
        <section
          className={`rounded-[var(--radius-control)] border px-3 py-2.5 space-y-1 ${
            outcome.status === 201
              ? 'border-[var(--color-accent-border)] bg-[var(--color-accent-soft)]'
              : outcome.status === 409
                ? 'border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)]'
                : 'border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)]'
          }`}
        >
          <p className="font-semibold text-[var(--color-ink)]">
            HTTP {outcome.data.httpStatus ?? outcome.status}{' '}
            {outcome.status === 201 ? 'Created' : outcome.status === 409 ? 'Conflict' : ''}
          </p>
          {outcome.status === 201 ? (
            <>
              <p className="text-[var(--color-ink-2)]">{outcome.data.message}</p>
              <dl className="grid grid-cols-[8rem_1fr] gap-x-2 font-mono text-[11px]">
                {outcome.data.encounterId && (
                  <>
                    <dt className="text-[var(--color-muted)]">Encounter</dt>
                    <dd className="break-all">{outcome.data.encounterId}</dd>
                  </>
                )}
                <dt className="text-[var(--color-muted)]">ServiceRequest</dt>
                <dd className="break-all">
                  {outcome.data.serviceRequestId ?? outcome.data.satusehatResourceId}
                </dd>
                {outcome.data.observationId && (
                  <>
                    <dt className="text-[var(--color-muted)]">Observation</dt>
                    <dd className="break-all">{outcome.data.observationId}</dd>
                  </>
                )}
              </dl>
            </>
          ) : (
            <p className="text-[var(--color-ink-2)]">{outcome.data.error ?? outcome.data.message}</p>
          )}
          {outcome.status === 409 && allowedToSend && (
            <button
              type="button"
              disabled={sending}
              onClick={() => send(true)}
              className="mt-1 h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-warn-rule)] bg-white font-semibold text-[var(--color-warn)] cursor-pointer disabled:opacity-50"
            >
              Tetap kirim ulang (koreksi data)
            </button>
          )}
        </section>
      )}

      <section>
        <p className="font-semibold text-[var(--color-ink-2)] mb-1.5">Riwayat kirim order ini</p>
        {snapshot && snapshot.history.length === 0 ? (
          <p className="text-[var(--color-muted)]">Belum pernah dikirim ke SATUSEHAT.</p>
        ) : (
          <table className="w-full">
            <tbody>
              {snapshot?.history.map((h) => {
                const tone = actionTone(h.action);
                return (
                  <tr key={h.id} className="border-b border-[var(--color-rule)] last:border-0">
                    <td className="py-1.5 pr-3 font-mono tabular-nums whitespace-nowrap text-[var(--color-ink-2)]">
                      {formatDateTime(h.at)}
                    </td>
                    <td
                      className={`py-1.5 pr-3 ${
                        tone === 'bad'
                          ? 'text-[var(--color-critical)]'
                          : tone === 'good'
                            ? 'text-emerald-700'
                            : 'text-[var(--color-ink)]'
                      }`}
                    >
                      {actionLabel(h.action)}
                    </td>
                    <td className="py-1.5 pr-3 font-mono">{h.httpStatus ?? '-'}</td>
                    <td className="py-1.5 text-[var(--color-muted)]">{h.actorName}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <details className="group">
        <summary className="cursor-pointer font-semibold text-[var(--color-ink-2)] select-none">
          Payload ServiceRequest (HL7 FHIR R4, profil SATUSEHAT)
        </summary>
        <div className="mt-2 relative">
          <button
            type="button"
            onClick={copyPayload}
            className="absolute right-2 top-2 h-7 px-2 rounded bg-slate-700 text-slate-100 inline-flex items-center gap-1 cursor-pointer hover:bg-slate-600"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Tersalin' : 'Salin'}
          </button>
          <pre className="rounded-[var(--radius-control)] bg-slate-900 text-slate-100 p-4 font-mono text-[11px] overflow-x-auto leading-relaxed">
            {JSON.stringify(payload, null, 2)}
          </pre>
        </div>
      </details>
    </div>
  );
}
