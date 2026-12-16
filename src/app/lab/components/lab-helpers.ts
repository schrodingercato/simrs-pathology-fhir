import type {
  AbnormalFlag,
  LabOrder,
  LoincTest,
  OrderPriority,
  OrderStatus,
  SpecimenStatus,
} from '@/types/simrs';

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  ordered: 'Menunggu spesimen',
  specimen_collected: 'Spesimen diterima',
  in_progress: 'Sedang diperiksa',
  preliminary: 'Hasil awal',
  final: 'Final',
  amended: 'Revisi',
  rejected: 'Ditolak',
};

export const ORDER_STATUS_BADGE: Record<OrderStatus, string> = {
  ordered: 'bg-sky-50 text-sky-700 border-sky-200',
  specimen_collected: 'bg-teal-50 text-teal-700 border-teal-200',
  in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
  preliminary: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  final: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amended: 'bg-slate-100 text-slate-700 border-slate-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const PRIORITY_BADGE: Record<OrderPriority, string> = {
  stat: 'bg-[var(--color-critical-soft)] text-[var(--color-critical)] border-[var(--color-critical-rule)]',
  urgent:
    'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[var(--color-warn-rule)]',
  routine:
    'bg-[var(--color-paper-2)] text-[var(--color-ink-2)] border-[var(--color-rule)]',
};

export const SPECIMEN_STATUS_OPTIONS: Array<{
  value: SpecimenStatus;
  label: string;
}> = [
  { value: 'acceptable', label: 'Layak periksa (Acceptable)' },
  { value: 'hemolyzed', label: 'Lisis (Hemolyzed)' },
  { value: 'insufficient', label: 'Volume kurang (Insufficient)' },
  { value: 'rejected', label: 'Ditolak (Rejected)' },
];

export const SPECIMEN_STATUS_BADGE: Record<SpecimenStatus, string> = {
  acceptable:
    'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]',
  hemolyzed:
    'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[var(--color-warn-rule)]',
  insufficient:
    'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[var(--color-warn-rule)]',
  rejected:
    'bg-[var(--color-critical-soft)] text-[var(--color-critical)] border-[var(--color-critical-rule)]',
};

export const ABNORMAL_FLAG_LABEL: Record<AbnormalFlag, string> = {
  normal: 'Normal',
  low: 'Rendah (Low)',
  high: 'Tinggi (High)',
  critical_low: 'KRITIS RENDAH',
  critical_high: 'KRITIS TINGGI',
};

export const ABNORMAL_FLAG_BADGE: Record<AbnormalFlag, string> = {
  normal: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  low: 'bg-amber-50 text-amber-800 border-amber-200',
  high: 'bg-amber-50 text-amber-800 border-amber-200',
  critical_low: 'bg-rose-50 text-rose-700 border-rose-300 font-bold',
  critical_high: 'bg-rose-50 text-rose-700 border-rose-300 font-bold',
};

export const IHC_PANEL_OPTIONS = [
  'ER',
  'PR',
  'HER2',
  'Ki-67',
  'p53',
  'CDX2',
  'CK7',
  'CK20',
] as const;

export function isCriticalFlag(flag?: AbnormalFlag | null): boolean {
  return flag === 'critical_low' || flag === 'critical_high';
}

/**
 * Evaluasi flag abnormal/kritis di sisi klien sesuai ambang batas LOINC.
 */
export function evaluateClinicalFlag(
  value: number,
  loinc?: LoincTest
): AbnormalFlag {
  if (!loinc || Number.isNaN(value)) return 'normal';
  if (loinc.critical_low !== null && value <= loinc.critical_low) {
    return 'critical_low';
  }
  if (loinc.critical_high !== null && value >= loinc.critical_high) {
    return 'critical_high';
  }
  if (loinc.ref_low !== null && value < loinc.ref_low) {
    return 'low';
  }
  if (loinc.ref_high !== null && value > loinc.ref_high) {
    return 'high';
  }
  return 'normal';
}

export function formatReferenceRange(loinc?: LoincTest): string {
  if (!loinc) return '-';
  if (loinc.ref_low === null && loinc.ref_high === null) return 'Kualitatif / Sinoptik';
  const low = loinc.ref_low !== null ? String(loinc.ref_low) : '0';
  const high = loinc.ref_high !== null ? String(loinc.ref_high) : '-';
  return `${low} – ${high} ${loinc.unit ?? ''}`.trim();
}

export function defaultSpecimenBarcodeForOrder(order: LabOrder): string {
  const tail = order.order_number.split('-').pop() ?? '0000';
  return `SPEC-${new Date().getFullYear()}-${tail}`;
}
