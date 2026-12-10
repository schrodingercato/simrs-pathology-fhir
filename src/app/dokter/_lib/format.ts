import type {
  AbnormalFlag,
  Gender,
  LoincTest,
  OrderPriority,
  OrderStatus,
  PathologyType,
} from '@/types/simrs';

export type Tone = 'neutral' | 'accent' | 'warn' | 'critical' | 'info';

/** Menghitung usia (tahun) dari tanggal lahir pasien. */
export function calculateAge(birthDate: string, nowMs: number = Date.now()): number {
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return 0;
  return Math.floor((nowMs - dob.getTime()) / (365.25 * 24 * 3600 * 1000));
}

export function genderLabel(gender: Gender): string {
  return gender === 'male' ? 'Laki-laki' : 'Perempuan';
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export const PATHOLOGY_LABEL: Record<PathologyType, string> = {
  clinical: 'Patologi Klinik',
  anatomical: 'Patologi Anatomi',
};

export const PRIORITY_META: Record<
  OrderPriority,
  { label: string; sla: string; tone: Tone }
> = {
  routine: { label: 'Routine', sla: 'SLA 4 jam', tone: 'neutral' },
  urgent: { label: 'Urgent', sla: 'SLA 2 jam', tone: 'warn' },
  stat: { label: 'STAT / Cito', sla: 'SLA 60 menit', tone: 'critical' },
};

export const STATUS_META: Record<OrderStatus, { label: string; tone: Tone }> = {
  ordered: { label: 'Order Diterima', tone: 'info' },
  specimen_collected: { label: 'Spesimen Diterima', tone: 'info' },
  in_progress: { label: 'Sedang Diproses', tone: 'warn' },
  preliminary: { label: 'Hasil Sementara', tone: 'warn' },
  final: { label: 'Final', tone: 'accent' },
  amended: { label: 'Final (Revisi)', tone: 'accent' },
  rejected: { label: 'Spesimen Ditolak', tone: 'critical' },
};

export const FLAG_META: Record<AbnormalFlag, { label: string; short: string; tone: Tone }> = {
  normal: { label: 'Normal', short: 'N', tone: 'accent' },
  low: { label: 'Rendah', short: 'L', tone: 'warn' },
  high: { label: 'Tinggi', short: 'H', tone: 'warn' },
  critical_low: { label: 'Kritis Rendah', short: 'LL', tone: 'critical' },
  critical_high: { label: 'Kritis Tinggi', short: 'HH', tone: 'critical' },
};

export function isCriticalFlag(flag: AbnormalFlag | null | undefined): boolean {
  return flag === 'critical_low' || flag === 'critical_high';
}

/** Kelas Tailwind untuk tiap nada badge (mengikuti token warna globals.css). */
export const TONE_CLASS: Record<Tone, string> = {
  neutral:
    'bg-[var(--color-paper)] text-[var(--color-ink-2)] border-[var(--color-rule)]',
  accent:
    'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]',
  warn: 'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[var(--color-warn-rule)]',
  critical:
    'bg-[var(--color-critical-soft)] text-[var(--color-critical)] border-[var(--color-critical-rule)]',
  info: 'bg-sky-50 text-sky-700 border-sky-200',
};

/** Menampilkan rentang nilai rujukan dari katalog LOINC. */
export function formatReferenceRange(test: LoincTest | null | undefined): string {
  if (!test) return '-';
  if (test.pathology_type === 'anatomical') return 'Laporan deskriptif / sinoptik';
  const unit = test.unit ? ` ${test.unit}` : '';
  if (test.ref_low !== null && test.ref_high !== null) {
    return `${test.ref_low} – ${test.ref_high}${unit}`;
  }
  if (test.ref_high !== null) return `< ${test.ref_high}${unit}`;
  if (test.ref_low !== null) return `> ${test.ref_low}${unit}`;
  return '-';
}

/** Menampilkan batas nilai kritis (critical value) dari katalog LOINC. */
export function formatCriticalRange(test: LoincTest | null | undefined): string {
  if (!test || test.pathology_type === 'anatomical') return '-';
  const unit = test.unit ? ` ${test.unit}` : '';
  const parts: string[] = [];
  if (test.critical_low !== null) parts.push(`< ${test.critical_low}${unit}`);
  if (test.critical_high !== null) parts.push(`> ${test.critical_high}${unit}`);
  return parts.length ? parts.join(' atau ') : '-';
}

const SYNOPTIC_LABELS: Record<string, string> = {
  histologic_type: 'Tipe Histologik',
  nottingham_grade: 'Nottingham Grade',
  tumor_size_cm: 'Ukuran Tumor',
  margins: 'Batas Sayatan (Margin)',
  lymph_node_status: 'Status Kelenjar Getah Bening',
  ptnm_stage: 'Stadium pTNM',
  ihc_panel_recommended: 'Rekomendasi Panel IHK',
  bethesda_category: 'Kategori Bethesda',
};

export function synopticLabel(key: string): string {
  if (SYNOPTIC_LABELS[key]) return SYNOPTIC_LABELS[key];
  return key
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function synopticValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (Array.isArray(value)) return value.join(', ');
  if (key === 'tumor_size_cm' && typeof value === 'number') return `${value} cm`;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/**
 * Menyusun ringkasan hasil pemeriksaan dalam format teks singkat yang siap
 * ditempel ke CPPT / rekam medis (bagian O pada catatan SOAP).
 */
export function buildResultSummary(order: {
  order_number: string;
  loinc_code: string;
  created_at: string;
  patient?: { full_name: string; mrn: string };
  loinc_test?: LoincTest;
  result: {
    result_value: string;
    abnormal_flag: AbnormalFlag;
    synoptic_data: Record<string, unknown> | null;
    pathologist_notes: string | null;
    verified_by: string | null;
  } | null;
}): string {
  const lines = [
    `[Hasil Lab Patologi] ${order.order_number}`,
    `Pasien: ${order.patient?.full_name ?? '-'} (${order.patient?.mrn ?? '-'})`,
    `Pemeriksaan: ${order.loinc_test?.test_name ?? order.loinc_code} (LOINC ${order.loinc_code})`,
  ];
  if (!order.result) {
    lines.push('Hasil: belum tersedia');
    return lines.join('\n');
  }
  const flag = FLAG_META[order.result.abnormal_flag];
  lines.push(
    `Hasil: ${order.result.result_value} [${flag.short} - ${flag.label}]`,
    `Nilai rujukan: ${formatReferenceRange(order.loinc_test)}`
  );
  if (order.result.synoptic_data) {
    for (const [key, value] of Object.entries(order.result.synoptic_data)) {
      lines.push(`- ${synopticLabel(key)}: ${synopticValue(key, value)}`);
    }
  }
  if (order.result.pathologist_notes) {
    lines.push(`Catatan patolog: ${order.result.pathologist_notes}`);
  }
  lines.push(
    order.result.verified_by
      ? `Diverifikasi: ${order.result.verified_by}`
      : 'Status: hasil sementara (belum diverifikasi)'
  );
  return lines.join('\n');
}
