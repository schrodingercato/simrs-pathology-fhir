'use client';

import React, { useEffect } from 'react';
import { Tag } from 'lucide-react';
import { SpecimenBarcode } from '@/components/SpecimenBarcode';
import { formatDateTime } from '@/lib/utils';
import { PRIORITY_META } from '../_lib/format';
import type { CreatedOrderInfo } from '../_lib/types';

const PRINT_ATTR = 'data-print-specimen-label';

const LABEL_PRINT_CSS = `
@media print {
  body[${PRINT_ATTR}] * { visibility: hidden !important; }
  body[${PRINT_ATTR}] .specimen-label-sheet,
  body[${PRINT_ATTR}] .specimen-label-sheet * { visibility: visible !important; }
  body[${PRINT_ATTR}] .specimen-label-sheet {
    position: absolute; left: 0; top: 0; display: flex !important;
    flex-wrap: wrap; gap: 4mm; padding: 4mm; background: #fff;
  }
}
`;

/**
 * Label stiker tabung spesimen (barcode + identitas pasien) untuk order yang
 * baru dibuat. Tombol "Cetak Label" hanya mencetak lembar label, bukan
 * seluruh halaman.
 */
export function SpecimenLabel({ orders }: { orders: CreatedOrderInfo[] }) {
  useEffect(() => {
    const clear = () => document.body.removeAttribute(PRINT_ATTR);
    window.addEventListener('afterprint', clear);
    return () => {
      window.removeEventListener('afterprint', clear);
      clear();
    };
  }, []);

  if (orders.length === 0) return null;

  const handlePrint = () => {
    document.body.setAttribute(PRINT_ATTR, 'true');
    window.print();
  };

  return (
    <div className="space-y-2">
      <style>{LABEL_PRINT_CSS}</style>
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1">
          <Tag className="h-3.5 w-3.5 text-[var(--color-accent)]" />
          Label Tabung Spesimen ({orders.length})
        </p>
        <button
          type="button"
          onClick={handlePrint}
          className="h-7 px-3 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-white text-[11px] font-semibold text-[var(--color-accent)] hover:bg-[var(--color-accent-soft)] cursor-pointer"
        >
          Cetak Label
        </button>
      </div>
      <div className="specimen-label-sheet flex flex-wrap gap-2">
        {orders.map((info) => (
          <div key={info.orderNumber} className="space-y-0.5">
            <SpecimenBarcode
              code={info.orderNumber}
              snomedCode={info.snomedCode}
              subtitle={`${info.patientName} · ${info.patientMrn}`}
            />
            <p className="text-[10px] text-[var(--color-muted)] px-1 max-w-[260px] truncate">
              {info.specimenName ?? info.testName} · {PRIORITY_META[info.priority].label} ·{' '}
              {formatDateTime(info.createdAt)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
