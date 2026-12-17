import { isSupabaseConfigured } from '@/lib/supabase';
import { MOCK_LOINC_CATALOG } from '@/lib/mock-data';
import type { LisAccess } from '../auth';
import type { ResultStatus } from '../results';
import { asObject, asText, catalogUcum, evaluateAbnormalFlag, findOrder, interpretationCodes, serviceRequestId, validateQuantity } from '../shared';
import { atField, FhirIssue } from './issue';
import { loincCodes, mapObservation, readReferences, rejectModifiers } from './observation';
import { validateSpecimens } from './specimen';
import { assertAnalyticEligibility } from '../eligibility';
import { numericDomainError } from '../numeric-domain';

function resultStatus(status: unknown, root: string): ResultStatus {
  switch (status) {
    case 'partial':
    case 'preliminary':
      return 'preliminary';
    case 'final':
      return 'final';
    case 'amended':
    case 'corrected':
    case 'appended':
      return 'amended';
    default:
      throw new FhirIssue(422, 'Status DiagnosticReport tidak dapat disimpan sebagai hasil.', `${root}.status`, status === undefined ? 'required' : 'value');
  }
}

export async function validateReport(access: LisAccess, body: Record<string, unknown>) {
  const report = body.resourceType === 'DiagnosticReport' ? body : asObject(body.diagnosticReport);
  if (report?.resourceType !== 'DiagnosticReport') {
    throw new FhirIssue(400, 'Payload harus menyertakan resource DiagnosticReport.', 'diagnosticReport.resourceType');
  }
  const root = report === body ? 'DiagnosticReport' : 'diagnosticReport';
  rejectModifiers(report, root);

  const nextStatus = resultStatus(report.status, root);
  if (nextStatus !== 'preliminary' && access.actor.role !== 'pathologist' && access.actor.role !== 'demo') {
    throw new FhirIssue(403, 'Hanya patolog terverifikasi yang boleh mengirim hasil final atau revisi.', `${root}.status`);
  }
  const reason = asText(body.reason);
  if (nextStatus === 'amended' && (!reason || reason.length > 500)) {
    throw new FhirIssue(422, 'Sertakan alasan revisi (reason) paling banyak 500 karakter.', 'reason');
  }

  const reportId = asText(report.id) ?? (!isSupabaseConfigured && report.id === undefined ? `dr-fhir-${crypto.randomUUID()}` : undefined);
  if (!reportId || !/^[A-Za-z0-9.-]{1,64}$/.test(reportId)) {
    throw new FhirIssue(400, 'ID DiagnosticReport yang stabil dan valid wajib disertakan.', `${root}.id`);
  }
  if (report.issued !== undefined && (typeof report.issued !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(report.issued) ||
    !Number.isFinite(Date.parse(report.issued)))) {
    throw new FhirIssue(400, 'issued harus berupa FHIR instant dengan zona waktu.', `${root}.issued`);
  }
  const codes = [...new Set(loincCodes(report.code))];
  if (codes.length !== 1) {
    throw new FhirIssue(422, 'DiagnosticReport.code harus memuat satu kode LOINC.',
      report.code === undefined ? `${root}.code` : `${root}.code.coding`, report.code === undefined ? 'required' : 'value');
  }
  const [code] = codes;

  const orderId = asText(body.order_id);
  if (body.order_id !== undefined && !orderId) throw new FhirIssue(400, 'order_id tidak valid.', 'order_id');
  const basedOn = readReferences(report.basedOn, 'ServiceRequest', `${root}.basedOn`);
  if (!orderId && basedOn.length !== 1) {
    throw new FhirIssue(400, 'Sertakan order_id atau satu referensi basedOn ServiceRequest.', `${root}.basedOn`);
  }
  const order = orderId
    ? await findOrder(access.db, orderId).catch((error: unknown) => atField(error, 'order_id'))
    : await findOrder(access.db, basedOn[0], true).catch((error: unknown) => atField(error, `${root}.basedOn`));
  if (!order) throw new FhirIssue(404, 'Order tidak ditemukan.', orderId ? 'order_id' : `${root}.basedOn`);

  const [patientId] = readReferences(report.subject === undefined ? undefined : [report.subject], 'Patient', `${root}.subject`);
  if (!patientId) throw new FhirIssue(422, 'DiagnosticReport.subject harus merujuk pasien.', `${root}.subject`, 'required');
  if (order && basedOn.some((id) => id !== serviceRequestId(order) && id !== order.id)) {
    throw new FhirIssue(409, 'ServiceRequest tidak cocok dengan order.', `${root}.basedOn`);
  }
  if (order && patientId !== order.patient_id) {
    throw new FhirIssue(409, 'Pasien tidak cocok dengan order.', `${root}.subject`);
  }
  if (order && code !== order.loinc_code) {
    throw new FhirIssue(409, 'Kode LOINC tidak cocok dengan order.', `${root}.code.coding`);
  }
  if (order) {
    try {
      assertAnalyticEligibility(order, nextStatus, access.actor.role === 'demo' ? body.demo_specimen : undefined);
    } catch (error) {
      atField(error, `${root}.specimen`);
    }
  }
  const checkSpecimen = validateSpecimens(report, order, patientId, root);

  const test = order?.loinc_test ?? (!isSupabaseConfigured
    ? MOCK_LOINC_CATALOG.find((item) => item.code === code)
    : undefined);
  if (!test) throw new FhirIssue(422, 'Kode LOINC laporan belum tersedia di katalog order.', `${root}.code.coding`);

  const { quantity, quantityPath, text, synoptic } = (() => {
    try {
      return mapObservation(body, report, patientId, code, test.pathology_type === 'anatomical', root, checkSpecimen);
    } catch (error) {
      atField(error, `${root}.result`);
    }
  })();
  let numericValue = null;
  if (quantity) {
    try {
      numericValue = validateQuantity(quantity, catalogUcum(test));
    } catch (error) {
      atField(error, quantityPath);
    }
    const domainError = numericDomainError(numericValue, test.unit);
    if (domainError) throw new FhirIssue(422, domainError, `${quantityPath}.value`);
  }
  if (body.numeric_value != null && body.numeric_value !== numericValue) {
    throw new FhirIssue(422, 'numeric_value harus sama dengan nilai Quantity Observation.', 'numeric_value');
  }
  if (body.abnormal_flag !== undefined &&
    (typeof body.abnormal_flag !== 'string' || !Object.hasOwn(interpretationCodes, body.abnormal_flag))) {
    throw new FhirIssue(400, 'abnormal_flag tidak valid.', 'abnormal_flag');
  }
  // Numerical interpretation always comes from the catalogue. PA flags are categorical.
  const reportedFlag = body.abnormal_flag as keyof typeof interpretationCodes | undefined;
  const abnormalFlag = numericValue !== null ? evaluateAbnormalFlag(numericValue, test)
    : test.pathology_type === 'anatomical' && reportedFlag ? reportedFlag : 'normal';
  const conclusion = asText(report.conclusion);
  const resultValue = numericValue !== null ? `${numericValue} ${test.unit}`
    : text ?? conclusion ?? (synoptic ? 'Laporan sinoptik patologi anatomi' : undefined);
  if (!resultValue) throw new FhirIssue(422, 'DiagnosticReport tidak memuat hasil yang dapat disimpan.', `${root}.result`);

  return {
    nextStatus,
    reason,
    input: {
      order_id: order?.id ?? orderId!,
      fhir_diagnostic_report_id: reportId,
      result_value: resultValue,
      numeric_value: numericValue,
      synoptic_data: synoptic,
      abnormal_flag: abnormalFlag,
      pathologist_notes: conclusion ?? null,
    },
  };
}
