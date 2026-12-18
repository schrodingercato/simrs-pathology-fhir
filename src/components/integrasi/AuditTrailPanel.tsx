'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { canAct, roleHeaders } from '@/lib/access-matrix';
import { formatDateTime } from '@/lib/utils';
import type { AuditLog } from '@/types/simrs';
import { actionLabel, actionTone, apiJson } from './client';

const PAGE_SIZE = 15;

interface Filters {
  q: string;
  action: string;
  role: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: Filters = { q: '', action: '', role: '', from: '', to: '' };

interface AuditResponse {
  source?: 'supabase' | 'mock-fallback';
  total?: number;
  data?: AuditLog[];
  facets?: { actions: Array<{ action: string; count: number }>; roles: string[] };
  error?: string;
}

interface Loaded {
  key: string;
  rows: AuditLog[];
  total: number;
  source: string;
  error: string | null;
}

const FIELD =
  'h-8 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-2 text-xs text-[var(--color-ink)]';

function buildQuery(f: Filters, offset: number, withFacets: boolean): string {
  const params = new URLSearchParams();
  if (f.q.trim()) params.set('q', f.q.trim());
  if (f.action) params.set('action', f.action);
  if (f.role) params.set('role', f.role);
  if (f.from) params.set('from', f.from);
  if (f.to) params.set('to', f.to);
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String(offset));
  if (withFacets) params.set('facets', '1');
  return params.toString();
}

/**
 * Tab Jejak Audit untuk Unit IT RS: filter, paginasi dari server, rincian
 * metadata, dan ekspor CSV (khusus IT RS). Peran lain dengan akses lihat
 * (Admin SIMRS, Dokter Sp. Patologi) hanya bisa membaca.
 */
export function AuditTrailPanel({ role, actorName }: { role: string; actorName: string }) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [debouncedQ, setDebouncedQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [facets, setFacets] = useState<AuditResponse['facets']>();
  const [openId, setOpenId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const canExport = canAct(role, 'audit_trail');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(filters.q), 350);
    return () => window.clearTimeout(timer);
  }, [filters.q]);

  const effective = useMemo(() => ({ ...filters, q: debouncedQ }), [filters, debouncedQ]);
  const requestKey = `${buildQuery(effective, offset, false)}#${refreshTick}`;

  useEffect(() => {
    let cancelled = false;
    apiJson<AuditResponse>(
      `/api/audit?${buildQuery(effective, offset, !facets)}`,
      role
    ).then(({ status, data }) => {
      if (cancelled) return;
      if (data.facets) setFacets(data.facets);
      setLoaded({
        key: requestKey,
        rows: data.data ?? [],
        total: data.total ?? 0,
        source: data.source ?? '-',
        error: status >= 400 ? (data.error ?? `HTTP ${status}`) : null,
      });
    });
    return () => {
      cancelled = true;
    };
    // facets sengaja tidak dijadikan dependensi: cukup diambil sekali.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, role]);

  const loading = loaded?.key !== requestKey;
  const rows = loaded?.rows ?? [];
  const total = loaded?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.floor(offset / PAGE_SIZE) + 1;

  const setFilter = (patch: Partial<Filters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setOffset(0);
  };

  const hasFilter = Object.values(filters).some(Boolean);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams(buildQuery(effective, 0, false));
      params.delete('limit');
      params.delete('offset');
      params.set('actor', actorName);
      const res = await fetch(`/api/audit/export?${params.toString()}`, {
        headers: roleHeaders(role),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `jejak-audit-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      setRefreshTick((t) => t + 1);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="card-elevated">
      <div className="px-4 py-3 border-b border-[var(--color-rule)] space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-[var(--color-ink)]">
            Jejak audit sistem
            <span className="ml-2 text-xs font-normal text-[var(--color-muted)]">
              {loading ? 'memuat...' : `${total} entri`}
              {loaded?.source === 'mock-fallback' && ' · data contoh'}
            </span>
          </p>
          {canExport ? (
            <button
              type="button"
              onClick={exportCsv}
              disabled={exporting || total === 0}
              className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] text-xs font-medium text-[var(--color-ink-2)] inline-flex items-center gap-1.5 hover:bg-[var(--color-paper-2)] cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Menyiapkan...' : 'Ekspor CSV'}
            </button>
          ) : (
            <span className="text-xs text-[var(--color-muted)]">
              Hanya lihat · ekspor oleh Unit IT RS
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            value={filters.q}
            onChange={(e) => setFilter({ q: e.target.value })}
            placeholder="Cari aktor, ID resource, aksi"
            aria-label="Cari jejak audit"
            className={`${FIELD} w-full sm:w-56`}
          />
          <select
            value={filters.action}
            onChange={(e) => setFilter({ action: e.target.value })}
            aria-label="Filter aksi"
            className={FIELD}
          >
            <option value="">Semua aksi</option>
            <option value="SATUSEHAT_*">Semua aksi SATUSEHAT</option>
            {facets?.actions.map((a) => (
              <option key={a.action} value={a.action}>
                {actionLabel(a.action)} ({a.count})
              </option>
            ))}
          </select>
          <select
            value={filters.role}
            onChange={(e) => setFilter({ role: e.target.value })}
            aria-label="Filter peran"
            className={FIELD}
          >
            <option value="">Semua peran</option>
            {facets?.roles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1 text-xs text-[var(--color-muted)]">
            Dari
            <input
              type="date"
              value={filters.from}
              onChange={(e) => setFilter({ from: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className="inline-flex items-center gap-1 text-xs text-[var(--color-muted)]">
            s/d
            <input
              type="date"
              value={filters.to}
              onChange={(e) => setFilter({ to: e.target.value })}
              className={FIELD}
            />
          </label>
          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                setFilters(EMPTY_FILTERS);
                setOffset(0);
              }}
              className="h-8 px-2 text-xs text-[var(--color-accent)] hover:underline cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {loaded?.error ? (
        <p className="px-4 py-8 text-center text-sm text-[var(--color-critical)]">{loaded.error}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[var(--color-muted)] border-b border-[var(--color-rule)]">
                <th className="px-4 py-2 font-medium whitespace-nowrap">Waktu</th>
                <th className="px-4 py-2 font-medium">Aktor</th>
                <th className="px-4 py-2 font-medium">Aksi</th>
                <th className="px-4 py-2 font-medium">Resource</th>
              </tr>
            </thead>
            <tbody className={loading ? 'opacity-50' : undefined}>
              {rows.length === 0 && !loading && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[var(--color-muted)]">
                    Tidak ada entri yang cocok.
                  </td>
                </tr>
              )}
              {rows.map((log) => {
                const tone = actionTone(log.action);
                const open = openId === log.id;
                return (
                  <React.Fragment key={log.id}>
                    <tr
                      onClick={() => setOpenId(open ? null : log.id)}
                      className="border-b border-[var(--color-rule)] align-top cursor-pointer hover:bg-[var(--color-paper-2)]"
                    >
                      <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap text-[var(--color-ink-2)]">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="block text-[var(--color-ink)]">{log.actor_name}</span>
                        <span className="text-[var(--color-muted)]">{log.actor_role}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={
                            tone === 'bad'
                              ? 'text-[var(--color-critical)] font-medium'
                              : tone === 'good'
                                ? 'text-emerald-700 font-medium'
                                : 'text-[var(--color-ink)]'
                          }
                        >
                          {actionLabel(log.action)}
                        </span>
                        <span className="block font-mono text-[10px] text-[var(--color-muted)]">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono break-all text-[var(--color-ink-2)]">
                        <span className="text-[var(--color-muted)]">{log.resource_type}/</span>
                        {log.resource_id}
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                        <td colSpan={4} className="px-4 py-2.5">
                          <p className="text-[var(--color-muted)] mb-1">
                            Metadata · ID log <span className="font-mono">{log.id}</span>
                          </p>
                          <pre className="font-mono text-[11px] whitespace-pre-wrap break-all text-[var(--color-ink)]">
                            {JSON.stringify(log.metadata, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 && (
        <div className="px-4 py-2.5 flex items-center justify-between text-xs text-[var(--color-muted)]">
          <span>
            Halaman {page} dari {pageCount}
          </span>
          <span className="inline-flex gap-1">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              className="h-7 px-2.5 rounded border border-[var(--color-rule-strong)] cursor-pointer disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              className="h-7 px-2.5 rounded border border-[var(--color-rule-strong)] cursor-pointer disabled:opacity-40"
            >
              Berikutnya
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
