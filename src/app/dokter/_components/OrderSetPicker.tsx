'use client';

import React, { useState } from 'react';
import { Layers, Send } from 'lucide-react';
import type { LoincTest, Patient } from '@/types/simrs';
import { cn } from '@/lib/utils';
import { PRIORITY_META } from '../_lib/format';
import { ORDER_SETS, resolveOrderSetTests, type OrderSet } from '../_lib/orderSets';

/**
 * Pemilih paket order: dokter memilih satu paket lalu mengirim semua
 * pemeriksaan di dalamnya sekaligus untuk pasien aktif.
 */
export function OrderSetPicker({
  patient,
  catalog,
  submitting,
  onSubmitSet,
}: {
  patient: Patient | null;
  catalog: LoincTest[];
  submitting: boolean;
  onSubmitSet: (set: OrderSet, tests: LoincTest[]) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = ORDER_SETS.find((s) => s.id === selectedId) ?? null;
  const selectedTests = selected ? resolveOrderSetTests(selected, catalog) : [];

  return (
    <div className="card-elevated p-5 space-y-3">
      <div className="flex items-center gap-2">
        <Layers className="h-4 w-4 text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Paket Order Cepat</h2>
      </div>
      <p className="text-xs text-[var(--color-muted)]">
        Kirim beberapa pemeriksaan sekaligus untuk{' '}
        <b className="text-[var(--color-ink)]">{patient?.full_name ?? 'pasien terpilih'}</b>.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {ORDER_SETS.map((set) => {
          const available = resolveOrderSetTests(set, catalog).length;
          const active = set.id === selectedId;
          return (
            <button
              key={set.id}
              type="button"
              disabled={available === 0}
              onClick={() => setSelectedId(active ? null : set.id)}
              className={cn(
                'text-left rounded-[var(--radius-control)] border px-3 py-2 transition-colors cursor-pointer disabled:opacity-40',
                active
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                  : 'border-[var(--color-rule)] hover:border-[var(--color-rule-strong)]'
              )}
            >
              <span className="block text-xs font-semibold text-[var(--color-ink)]">
                {set.name}
              </span>
              <span className="block text-[11px] text-[var(--color-muted)] mt-0.5">
                {available} pemeriksaan · {PRIORITY_META[set.suggestedPriority].label}
              </span>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 space-y-2">
          <p className="text-[11px] text-[var(--color-muted)]">{selected.description}</p>
          <ul className="space-y-1">
            {selectedTests.map((t) => (
              <li key={t.code} className="text-xs flex gap-2">
                <span className="font-mono text-[var(--color-accent)] whitespace-nowrap">
                  {t.code}
                </span>
                <span className="text-[var(--color-ink)] truncate">{t.test_name}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={!patient || submitting || selectedTests.length === 0}
            onClick={() => onSubmitSet(selected, selectedTests)}
            className="w-full h-9 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? 'Mengirim paket...' : `Kirim Paket (${selectedTests.length} order)`}
          </button>
        </div>
      )}
    </div>
  );
}
