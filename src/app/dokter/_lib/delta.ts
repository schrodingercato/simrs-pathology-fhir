import type { OrderRecord } from './types';

/**
 * Delta check: membandingkan hasil lab terbaru dengan hasil sebelumnya pada
 * pasien & pemeriksaan (LOINC) yang sama. Perubahan besar dalam waktu singkat
 * bisa menandakan perburukan klinis atau kesalahan pra-analitik (salah
 * pasien / salah tabung), sehingga perlu dikonfirmasi dokter.
 */

/** Ambang perubahan relatif (%) per kode LOINC. Default 25%. */
export const DELTA_THRESHOLD_PERCENT: Record<string, number> = {
  '718-7': 20, // Hemoglobin
  '6690-2': 50, // Leukosit
  '777-3': 50, // Trombosit
  '2823-3': 20, // Kalium
  '2951-2': 10, // Natrium
  '2160-0': 50, // Kreatinin
  '4548-4': 15, // HbA1c
  '10839-9': 100, // Troponin I
};

export const DEFAULT_DELTA_THRESHOLD = 25;

export interface DeltaCheck {
  previousValue: number;
  previousDate: string;
  previousOrderNumber: string;
  currentValue: number;
  absoluteChange: number;
  percentChange: number;
  direction: 'up' | 'down' | 'flat';
  threshold: number;
  significant: boolean;
}

/** Mengambil angka pertama dari nilai hasil (mendukung koma desimal). */
export function parseNumericResult(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = value.replace(',', '.').match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

export function computeDeltaCheck(
  order: OrderRecord,
  allOrders: OrderRecord[]
): DeltaCheck | null {
  if (order.loinc_test?.pathology_type === 'anatomical') return null;
  const currentValue = parseNumericResult(order.result?.result_value);
  if (currentValue === null) return null;

  const currentTime = new Date(order.created_at).getTime();
  const previous = allOrders
    .filter(
      (o) =>
        o.id !== order.id &&
        o.patient_id === order.patient_id &&
        o.loinc_code === order.loinc_code &&
        o.result &&
        new Date(o.created_at).getTime() < currentTime
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .find((o) => parseNumericResult(o.result?.result_value) !== null);

  if (!previous) return null;
  const previousValue = parseNumericResult(previous.result?.result_value) as number;
  const absoluteChange = currentValue - previousValue;
  const percentChange =
    previousValue === 0 ? (absoluteChange === 0 ? 0 : 100) : (absoluteChange / Math.abs(previousValue)) * 100;
  const threshold = DELTA_THRESHOLD_PERCENT[order.loinc_code] ?? DEFAULT_DELTA_THRESHOLD;

  return {
    previousValue,
    previousDate: previous.created_at,
    previousOrderNumber: previous.order_number,
    currentValue,
    absoluteChange,
    percentChange,
    direction: absoluteChange > 0 ? 'up' : absoluteChange < 0 ? 'down' : 'flat',
    threshold,
    significant: Math.abs(percentChange) >= threshold,
  };
}

export function formatDeltaPercent(delta: DeltaCheck): string {
  const sign = delta.percentChange > 0 ? '+' : '';
  return `${sign}${delta.percentChange.toFixed(0)}%`;
}
