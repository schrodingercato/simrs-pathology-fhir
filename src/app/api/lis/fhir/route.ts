import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase';
import { MOCK_LOINC_CATALOG } from '@/lib/mock-data';
import type { FHIRServiceRequest, LabOrder } from '@/types/simrs';
import { authorizeLis } from '../auth';
import { processResult, resultVersion } from '../results';
import { loincCodes, mapObservation, readReferences, rejectModifiers } from './observation';
import {
  asObject, asText, catalogUcum, evaluateAbnormalFlag, findOrder, interpretationCodes,
  LisError, lisErrorResponse, listOrders, LOINC, readBody, serviceRequestId,
  validateQuantity, type OrderWithSpecimens,
} from '../shared';

const statusMap: Record<LabOrder['status'], FHIRServiceRequest['status']> = {
  ordered: 'active',
  specimen_collected: 'active',
  in_progress: 'active',
  preliminary: 'active',
  final: 'completed',
  amended: 'completed',
  rejected: 'revoked',
};

const SNOMED = 'http://snomed.info/sct';

function toFhirServiceRequest(order: OrderWithSpecimens) {
  const subject = {
    reference: `Patient/${order.patient_id}`,
    display: order.patient ? `${order.patient.full_name} (${order.patient.mrn})` : undefined,
  };
  const test = order.loinc_test;
  const specimenType = test && {
    coding: [{ system: SNOMED, code: test.snomed_specimen_code, display: test.specimen_name }],
  };
  const specimens = order.specimens.map((specimen) => ({
    resourceType: 'Specimen',
    id: specimen.id,
    identifier: [{ system: 'urn:simrs:pathology:specimen-barcode', value: specimen.barcode }],
    status: specimen.status === 'acceptable' ? 'available' : 'unsatisfactory',
    type: {
      coding: [{
        system: SNOMED,
        code: specimen.snomed_code,
        display: specimen.snomed_code === test?.snomed_specimen_code ? test.specimen_name : undefined,
      }],
    },
    subject,
    receivedTime: specimen.received_at ?? undefined,
    collection: specimen.collected_at ? { collectedDateTime: specimen.collected_at } : undefined,
  }));

  const planned = !specimens.length && specimenType ? [{
    resourceType: 'Specimen', id: 'requested-specimen', type: specimenType, subject,
  }] : [];
  const contained = specimens.length ? specimens : planned;
  const resource: Omit<FHIRServiceRequest, 'requester'> = {
    resourceType: 'ServiceRequest',
    id: serviceRequestId(order),
    identifier: [{ system: 'urn:simrs:pathology:order-number', value: order.order_number }],
    status: statusMap[order.status],
    intent: 'order',
    category: [{
      coding: [{
        system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
        code: test?.pathology_type === 'anatomical' ? 'PAT' : 'LAB',
        display: test?.pathology_type === 'anatomical' ? 'Pathology' : 'Laboratory',
      }],
    }],
    priority: order.priority,
    code: {
      coding: [{ system: LOINC, code: order.loinc_code, display: test?.test_name ?? order.loinc_code }],
      text: test?.test_name,
    },
    subject,
    authoredOn: order.created_at,
    specimen: contained.length ? contained.map((item) => ({ reference: `#${item.id}` })) : undefined,
    note: order.clinical_notes ? [{ text: order.clinical_notes }] : undefined,
  };

  return {
    ...resource,
    requester: { display: order.doctor_name },
    contained: contained.length ? contained : undefined,
  };
}

export async function GET(request: NextRequest) {
  try {
    const { db } = await authorizeLis(request);
    const orderId = request.nextUrl.searchParams.get('order_id');
    const order = orderId ? await findOrder(db, orderId) : undefined;
    const orders = orderId ? (order ? [order] : []) : await listOrders(db);
    const timestamp = new Date().toISOString();
    const source = isSupabaseConfigured ? 'supabase' : 'mock-fallback';
    const entry = orders.map((item) => ({
      fullUrl: `urn:uuid:${item.id}`,
      resource: toFhirServiceRequest(item),
      search: { mode: 'match' },
    }));

    return NextResponse.json({
      resourceType: 'Bundle',
      id: crypto.randomUUID(),
      meta: { source: `urn:simrs:pathology:${source}`, lastUpdated: timestamp },
      type: 'searchset',
      timestamp,
      total: orders.length,
      link: [{ relation: 'self', url: request.nextUrl.href }],
      entry: entry.length ? entry : undefined,
    }, { headers: { 'Content-Type': 'application/fhir+json', 'Cache-Control': 'no-store' } });
  } catch (error) {
    return lisErrorResponse(error);
  }
}

function resultStatus(status: unknown) {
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
      throw new LisError(422, 'Status DiagnosticReport tidak dapat disimpan sebagai hasil.');
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await authorizeLis(request);
    const body = await readBody(request);
    const report = body.resourceType === 'DiagnosticReport' ? body : asObject(body.diagnosticReport);
    if (report?.resourceType !== 'DiagnosticReport') {
      throw new LisError(400, 'Payload harus menyertakan resource DiagnosticReport.');
    }
    rejectModifiers(report);

    const nextStatus = resultStatus(report.status);
    if (nextStatus !== 'preliminary' && access.actor.role !== 'pathologist' && access.actor.role !== 'demo') {
      throw new LisError(403, 'Hanya patolog terverifikasi yang boleh mengirim hasil final atau revisi.');
    }
    const reason = asText(body.reason);
    if (nextStatus === 'amended' && (!reason || reason.length > 500)) {
      throw new LisError(422, 'Sertakan alasan revisi (reason) paling banyak 500 karakter.');
    }

    const reportId = asText(report.id) ?? (!isSupabaseConfigured ? `dr-fhir-${crypto.randomUUID()}` : undefined);
    if (!reportId || !/^[A-Za-z0-9.-]{1,64}$/.test(reportId)) {
      throw new LisError(400, 'ID DiagnosticReport yang stabil dan valid wajib disertakan.');
    }
    if (report.issued !== undefined && (typeof report.issued !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(report.issued) ||
      !Number.isFinite(Date.parse(report.issued)))) {
      throw new LisError(400, 'issued harus berupa FHIR instant dengan zona waktu.');
    }
    const codes = [...new Set(loincCodes(report.code))];
    if (codes.length !== 1) throw new LisError(422, 'DiagnosticReport.code harus memuat satu kode LOINC.');
    const [code] = codes;

    const orderId = asText(body.order_id);
    if (body.order_id !== undefined && !orderId) throw new LisError(400, 'order_id tidak valid.');
    const basedOn = readReferences(report.basedOn, 'ServiceRequest');
    if (!orderId && basedOn.length !== 1) {
      throw new LisError(400, 'Sertakan order_id atau satu referensi basedOn ServiceRequest.');
    }
    const order = orderId
      ? await findOrder(access.db, orderId)
      : await findOrder(access.db, basedOn[0], true);
    if (!order && (isSupabaseConfigured || !orderId)) throw new LisError(404, 'Order tidak ditemukan.');

    const [patientId] = readReferences(report.subject === undefined ? undefined : [report.subject], 'Patient');
    if (!patientId) throw new LisError(422, 'DiagnosticReport.subject harus merujuk pasien.');
    if (order && (
      basedOn.some((id) => id !== serviceRequestId(order) && id !== order.id) ||
      patientId !== order.patient_id || code !== order.loinc_code
    )) {
      throw new LisError(409, 'ServiceRequest, pasien, atau kode LOINC laporan tidak cocok dengan order.');
    }

    const test = order?.loinc_test ?? (!isSupabaseConfigured
      ? MOCK_LOINC_CATALOG.find((item) => item.code === code)
      : undefined);
    if (!test) throw new LisError(422, 'Kode LOINC laporan belum tersedia di katalog order.');

    const { quantity, text, synoptic } = mapObservation(body, report, patientId, code, test.pathology_type === 'anatomical');
    const numericValue = quantity ? validateQuantity(quantity, catalogUcum(test)) : null;
    if (body.numeric_value != null && body.numeric_value !== numericValue) {
      throw new LisError(422, 'numeric_value harus sama dengan nilai Quantity Observation.');
    }
    if (body.abnormal_flag !== undefined &&
      (typeof body.abnormal_flag !== 'string' || !Object.hasOwn(interpretationCodes, body.abnormal_flag))) {
      throw new LisError(400, 'abnormal_flag tidak valid.');
    }
    // The legacy envelope can carry a flag, but the catalog determines the stored interpretation.
    const abnormalFlag = numericValue === null ? 'normal' : evaluateAbnormalFlag(numericValue, test);
    const conclusion = asText(report.conclusion);
    const resultValue = numericValue !== null ? `${numericValue} ${test.unit}`
      : text ?? conclusion ?? (synoptic ? 'Laporan sinoptik patologi anatomi' : undefined);
    if (!resultValue) throw new LisError(422, 'DiagnosticReport tidak memuat hasil yang dapat disimpan.');

    const result = await processResult(access, {
      order_id: order?.id ?? orderId!,
      fhir_diagnostic_report_id: reportId,
      result_value: resultValue,
      numeric_value: numericValue,
      synoptic_data: synoptic,
      abnormal_flag: abnormalFlag,
      pathologist_notes: conclusion ?? null,
    }, nextStatus, { commit: true, expectedVersion: resultVersion(request), reason });

    return NextResponse.json({
      ...result,
      result_value: resultValue,
      numeric_value: numericValue,
      abnormal_flag: abnormalFlag,
      synoptic_data: synoptic,
      order_status: nextStatus,
    }, {
      status: 201,
      headers: result.data ? { ETag: `"${result.data.version}"`, 'Cache-Control': 'no-store' } : { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return lisErrorResponse(error);
  }
}
