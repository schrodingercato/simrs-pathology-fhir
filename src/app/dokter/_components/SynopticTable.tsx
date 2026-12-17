import React from 'react';
import type { SynopticPathologyData } from '@/types/simrs';
import { cn } from '@/lib/utils';
import { synopticLabel, synopticValue } from '../_lib/format';

const HIDDEN_KEYS = new Set(['slide_image_data_url', 'slide_caption']);

const ORDERED_KEYS = [
  'histologic_type',
  'nottingham_grade',
  'tumor_size_cm',
  'margins',
  'lymph_node_status',
  'ptnm_stage',
  'bethesda_category',
  'ihc_panel_recommended',
];

/**
 * Menampilkan rincian laporan sinoptik Patologi Anatomi (kolom JSONB
 * `synoptic_data`) dalam bentuk tabel terstruktur ala CAP protocol.
 */
export function SynopticTable({
  data,
  compact = false,
}: {
  data: SynopticPathologyData;
  compact?: boolean;
}) {
  const keys = [
    ...ORDERED_KEYS.filter((k) => k in data && !HIDDEN_KEYS.has(k)),
    ...Object.keys(data).filter(
      (k) => !ORDERED_KEYS.includes(k) && !HIDDEN_KEYS.has(k)
    ),
  ];

  if (keys.length === 0) {
    return (
      <p className="text-xs text-[var(--color-muted)]">Data sinoptik belum diisi.</p>
    );
  }

  return (
    <table className="w-full text-xs border border-[var(--color-rule)] rounded-[var(--radius-control)] overflow-hidden">
      <tbody className="divide-y divide-[var(--color-rule)]">
        {keys.map((key) => {
          const value = data[key];
          const isIhc = key === 'ihc_panel_recommended' && Array.isArray(value);
          return (
            <tr key={key} className="align-top">
              <th
                scope="row"
                className={cn(
                  'text-left font-semibold text-[var(--color-ink-2)] bg-[var(--color-paper)] w-2/5',
                  compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
                )}
              >
                {synopticLabel(key)}
              </th>
              <td
                className={cn(
                  'text-[var(--color-ink)]',
                  compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
                )}
              >
                {isIhc ? (
                  <span className="flex flex-wrap gap-1">
                    {(value as unknown[]).map((marker) => (
                      <span
                        key={String(marker)}
                        className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 font-mono text-[10px] font-semibold"
                      >
                        {String(marker)}
                      </span>
                    ))}
                  </span>
                ) : (
                  synopticValue(key, value)
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
