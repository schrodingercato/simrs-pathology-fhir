const nonnegativeUnits = new Set(['g/dL', 'ng/mL', 'mg/dL', '10^3/uL', '10*3/uL', 'cm']);

export function numericDomainError(value: number, unit: string | null | undefined): string | null {
  if (!Number.isFinite(value)) return 'Masukkan angka dengan nilai terbatas.';

  const measureUnit = unit?.trim();
  if (measureUnit === '%' && (value < 0 || value > 100)) {
    return 'Nilai persentase harus berada di antara 0 dan 100.';
  }
  if (value < 0 && measureUnit && nonnegativeUnits.has(measureUnit)) {
    return 'Nilai pemeriksaan ini harus nol atau lebih.';
  }
  return null;
}

export function parseNumericInput(input: string, unit: string | null | undefined) {
  const text = input.trim();
  if (!text) return { value: null, error: null };
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
    return { value: null, error: 'Masukkan angka yang valid. Gunakan koma atau titik untuk desimal.' };
  }

  const value = Number(text.replace(',', '.'));
  const error = numericDomainError(value, unit);
  return error ? { value: null, error } : { value, error: null };
}
