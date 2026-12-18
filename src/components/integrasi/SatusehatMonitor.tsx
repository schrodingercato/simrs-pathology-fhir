'use client';

import React, { useEffect, useState } from 'react';
import { formatDateTime } from '@/lib/utils';
import { apiJson, type SatusehatStatusView, type SyncStatsView } from './client';

interface MonitorData {
  status: SatusehatStatusView | null;
  stats: SyncStatsView | null;
}

/**
 * Ringkasan monitoring integrasi SATUSEHAT untuk Unit IT RS: mode koneksi,
 * jumlah kirim sukses / gagal / ditolak, dan waktu kirim sukses terakhir.
 */
export function SatusehatMonitor({ role }: { role: string }) {
  const [data, setData] = useState<MonitorData | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiJson<SatusehatStatusView>('/api/satusehat', role),
      apiJson<{ stats?: SyncStatsView }>('/api/satusehat/history?limit=200', role),
    ]).then(([status, history]) => {
      if (cancelled) return;
      setData({
        status: status.status < 400 ? status.data : null,
        stats: history.status < 400 ? (history.data.stats ?? null) : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [role]);

  const stats = data?.stats;
  const items: Array<[string, string, string?]> = [
    [
      'Koneksi',
      data?.status
        ? data.status.mode === 'live-sandbox'
          ? 'Sandbox Kemenkes'
          : 'Simulator'
        : '...',
    ],
    ['Terkirim', stats ? String(stats.success) : '...'],
    ['Gagal', stats ? String(stats.failed) : '...', stats?.failed ? 'text-[var(--color-critical)]' : undefined],
    ['Ditolak akses', stats ? String(stats.denied) : '...'],
    ['Kirim sukses terakhir', stats?.lastSuccessAt ? formatDateTime(stats.lastSuccessAt) : '-'],
  ];

  return (
    <div className="card-elevated px-4 py-3">
      <p className="text-xs font-semibold text-[var(--color-ink-2)] mb-2">
        Monitoring integrasi SATUSEHAT
      </p>
      <dl className="grid grid-cols-2 sm:grid-cols-5 gap-y-2 gap-x-4">
        {items.map(([label, value, className]) => (
          <div key={label}>
            <dt className="text-[11px] text-[var(--color-muted)]">{label}</dt>
            <dd className={`text-sm font-semibold tabular-nums text-[var(--color-ink)] ${className ?? ''}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
