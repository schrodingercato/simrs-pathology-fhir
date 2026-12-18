import type { LabOrder, LabResult } from '@/types/simrs';

/**
 * Pra-validasi payload sebelum dikirim ke SATUSEHAT. Kesalahan ditangkap di
 * sisi kita lebih dulu, sehingga tidak membuang kuota API Kemenkes dan tidak
 * meninggalkan Encounter "yatim" ketika ServiceRequest ditolak.
 *
 * Bentuk hasil meniru FHIR OperationOutcome.issue agar mudah dibaca tim IT.
 */
export interface PrevalidationIssue {
  severity: 'error' | 'warning' | 'information';
  code: 'required' | 'value' | 'code-invalid' | 'business-rule' | 'informational';
  field: string;
  message: string;
}

export interface PrevalidationReport {
  ok: boolean;
  errors: number;
  warnings: number;
  issues: PrevalidationIssue[];
  willSend: Array<'Encounter' | 'ServiceRequest' | 'Observation'>;
}

const FHIR_PRIORITIES = ['routine', 'urgent', 'asap', 'stat'];

/**
 * Validasi check digit kode LOINC (algoritma mod-10 / Luhn), mis. `718-7`.
 * Kode dengan check digit salah hampir pasti salah ketik.
 */
export function isValidLoincCode(code: string): boolean {
  const match = /^(\d{1,7})-(\d)$/.exec(code.trim());
  if (!match) return false;
  const digits = match[1].split('').reverse().map(Number);
  const sum = digits.reduce((acc, digit, i) => {
    if (i % 2 === 1) return acc + digit;
    const doubled = digit * 2;
    return acc + (doubled > 9 ? doubled - 9 : doubled);
  }, 0);
  return (10 - (sum % 10)) % 10 === Number(match[2]);
}

export function prevalidateSatusehat(
  order: Partial<LabOrder> | undefined,
  result?: Partial<LabResult> | null
): PrevalidationReport {
  const issues: PrevalidationIssue[] = [];
  const add = (issue: PrevalidationIssue) => issues.push(issue);

  if (!order) {
    add({ severity: 'error', code: 'required', field: 'order', message: 'Data order tidak ada.' });
    return summarize(issues, []);
  }

  if (!order.order_number) {
    add({
      severity: 'error',
      code: 'required',
      field: 'ServiceRequest.identifier',
      message: 'Nomor order wajib ada sebagai identifier ServiceRequest.',
    });
  }

  if (!order.loinc_code) {
    add({
      severity: 'error',
      code: 'required',
      field: 'ServiceRequest.code',
      message: 'Kode LOINC pemeriksaan wajib ada.',
    });
  } else if (!isValidLoincCode(order.loinc_code)) {
    add({
      severity: 'error',
      code: 'code-invalid',
      field: 'ServiceRequest.code',
      message: `Kode LOINC "${order.loinc_code}" tidak valid (format atau check digit salah).`,
    });
  }

  if (!order.priority || !FHIR_PRIORITIES.includes(order.priority)) {
    add({
      severity: 'error',
      code: 'value',
      field: 'ServiceRequest.priority',
      message: `Prioritas "${order.priority ?? '-'}" bukan nilai FHIR (routine | urgent | asap | stat).`,
    });
  }

  if (!order.patient?.full_name) {
    add({
      severity: 'error',
      code: 'required',
      field: 'subject',
      message: 'Identitas pasien (nama) wajib ada untuk Encounter & ServiceRequest.',
    });
  }
  if (!order.patient?.mrn) {
    add({
      severity: 'warning',
      code: 'required',
      field: 'subject.identifier',
      message: 'No. RM kosong; pasien tidak bisa dicocokkan ke IHS Number.',
    });
  }

  if (!order.doctor_name?.trim()) {
    add({
      severity: 'error',
      code: 'required',
      field: 'ServiceRequest.requester',
      message: 'Nama dokter pengirim (requester) wajib ada.',
    });
  }

  if (order.status === 'rejected') {
    add({
      severity: 'warning',
      code: 'business-rule',
      field: 'ServiceRequest.status',
      message: 'Spesimen ditolak; ServiceRequest akan berstatus "revoked".',
    });
  }

  const willSend: PrevalidationReport['willSend'] = ['Encounter', 'ServiceRequest'];
  if (!result) {
    add({
      severity: 'information',
      code: 'informational',
      field: 'Observation',
      message: 'Belum ada hasil; Observation dikirim sebagai catatan registrasi order.',
    });
  } else {
    if (!result.verified_by) {
      add({
        severity: 'warning',
        code: 'business-rule',
        field: 'Observation.status',
        message: 'Hasil belum diverifikasi Dokter Sp. Patologi (belum sign-off).',
      });
    }
    if (typeof result.numeric_value === 'number' && !order.loinc_test?.unit) {
      add({
        severity: 'warning',
        code: 'value',
        field: 'Observation.valueQuantity.unit',
        message: 'Hasil numerik tanpa satuan; dikirim sebagai valueString.',
      });
    }
  }
  willSend.push('Observation');

  return summarize(issues, willSend);
}

function summarize(
  issues: PrevalidationIssue[],
  willSend: PrevalidationReport['willSend']
): PrevalidationReport {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  return { ok: errors === 0, errors, warnings, issues, willSend };
}
