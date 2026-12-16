import { NextRequest, NextResponse } from 'next/server';
import { MOCK_LAB_ORDERS, MOCK_LAB_RESULTS } from '@/lib/mock-data';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { LabOrder, LabResult, SynopticPathologyData } from '@/types/simrs';
import { authorizeLis, type LisAccess } from '../../auth';
import {
  asObject, asText, catalogUcum, INTERPRETATION, interpretationCodes, LOINC, serviceRequestId, UCUM, validateOrderId,
} from '../../shared';
import { atField, fhirHeaders, FhirIssue, outcomeError } from '../issue';
import { synopticSystem, textFields } from '../observation';

type OrderResults = Pick<LabOrder, 'id' | 'status' | 'patient_id' | 'loinc_code' |
  'fhir_service_request_id' | 'loinc_test'> & { lab_results: LabResult[] };

async function readOrder(db: LisAccess['db'], orderId: string): Promise<OrderResults | undefined> {
  if (!isSupabaseConfigured) {
    const order = MOCK_LAB_ORDERS.find((item) => item.id === orderId);
    return order && { ...order, lab_results: MOCK_LAB_RESULTS.filter((item) => item.order_id === order.id) };
  }

  // Read status, catalog and result in the same PostgREST statement.
  const { data, error } = await db.from('lab_orders')
    .select('id, status, patient_id, loinc_code, fhir_service_request_id, loinc_test:loinc_catalog(*), lab_results(*)')
    .eq('id', orderId)
    .limit(2, { referencedTable: 'lab_results' })
    .maybeSingle();
  if (error) throw new FhirIssue(503, 'Gagal membaca hasil LIS.', 'order_id');
  return (data as OrderResults | null) ?? undefined;
}

function synopticComponents(synoptic: SynopticPathologyData | null) {
  if (synoptic === null) return [];
  if (!asObject(synoptic)) throw new FhirIssue(422, 'Data sinoptik tersimpan tidak valid.', 'Observation.component');
  const concept = (field: string) => ({ coding: [{ system: synopticSystem, code: field }] });
  const textComponent = (field: string, value: unknown) => {
    const text = asText(value);
    if (!text) throw new FhirIssue(422, 'Nilai teks sinoptik tidak valid.', 'Observation.component.valueString');
    return { code: concept(field), valueString: text };
  };

  const components: object[] = [...textFields]
    .filter((field) => synoptic[field] !== undefined && synoptic[field] !== null)
    .map((field) => textComponent(field, synoptic[field]));
  if (synoptic.tumor_size_cm != null) {
    const value = synoptic.tumor_size_cm;
    if (!Number.isFinite(value) || value < 0) {
      throw new FhirIssue(422, 'Ukuran tumor tersimpan tidak valid.', 'Observation.component.valueQuantity');
    }
    components.push({ code: concept('tumor_size_cm'), valueQuantity: { value, system: UCUM, code: 'cm', unit: 'cm' } });
  }
  if (synoptic.ihc_panel_recommended != null) {
    if (!Array.isArray(synoptic.ihc_panel_recommended)) {
      throw new FhirIssue(422, 'Panel IHC tersimpan tidak valid.', 'Observation.component');
    }
    components.push(...synoptic.ihc_panel_recommended.map((value) => textComponent('ihc_panel_recommended', value)));
  }
  return components;
}

export async function GET(request: NextRequest) {
  try {
    const { db } = await authorizeLis(request);
    const orderIds = request.nextUrl.searchParams.getAll('order_id');
    if (orderIds.length !== 1) throw new FhirIssue(400, 'Sertakan satu order_id.', 'order_id');
    const [orderId] = orderIds;
    try {
      validateOrderId(orderId);
    } catch (error) {
      atField(error, 'order_id');
    }

    const order = await readOrder(db, orderId.toLowerCase());
    if (!order) throw new FhirIssue(404, 'Order tidak ditemukan.', 'order_id');
    if (order.status !== 'final' && order.status !== 'amended') {
      throw new FhirIssue(409, 'Hanya hasil final atau amended yang dapat diekspor.', 'DiagnosticReport.status');
    }
    const [result] = order.lab_results;
    if (order.lab_results.length !== 1 || !result || !Number.isSafeInteger(result.version) || result.version < 1) {
      throw new FhirIssue(409, 'Satu versi hasil aktif yang valid diperlukan untuk ekspor.', 'DiagnosticReport.result');
    }
    if (!asText(result.verified_by) || !result.verified_at || !Number.isFinite(Date.parse(result.verified_at))) {
      throw new FhirIssue(409, 'Verifikasi hasil belum tercatat lengkap.', 'DiagnosticReport.status');
    }
    if (!Object.hasOwn(interpretationCodes, result.abnormal_flag)) {
      throw new FhirIssue(422, 'Flag hasil tersimpan tidak didukung.', 'Observation.interpretation');
    }
    const test = order.loinc_test;
    if (!test || test.code !== order.loinc_code || !/^\d+-\d$/.test(test.code)) {
      throw new FhirIssue(422, 'Kode LOINC hasil tidak dapat dipetakan.', 'DiagnosticReport.code');
    }
    const code = { coding: [{ system: LOINC, code: test.code, display: test.test_name }] };
    const subject = { reference: `Patient/${order.patient_id}` };
    const components = synopticComponents(result.synoptic_data);
    const value = result.numeric_value;
    let quantity;
    if (value !== null) {
      if (!Number.isFinite(value) || test.pathology_type !== 'clinical') {
        throw new FhirIssue(422, 'Hasil numerik tersimpan tidak dapat dipetakan.', 'Observation.valueQuantity');
      }
      try {
        const unitCode = catalogUcum(test);
        // Numeric rows have no unit column. Confirm the unit recorded in the result text before export.
        const recorded = result.result_value.trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s+(\S.*)$/i);
        if (!recorded || Number(recorded[1]) !== value || (recorded[2] !== test.unit && recorded[2] !== unitCode)) {
          throw new FhirIssue(422, 'Nilai atau satuan hasil tersimpan tidak cocok dengan katalog.', 'Observation.valueQuantity');
        }
        quantity = { value, system: UCUM, code: unitCode, unit: test.unit };
      } catch (error) {
        atField(error, 'Observation.valueQuantity.code');
      }
    }
    const valueString = value === null ? asText(result.result_value) : undefined;
    if (!quantity && !valueString && !components.length) {
      throw new FhirIssue(422, 'Hasil tersimpan tidak memuat nilai yang dapat diekspor.', 'DiagnosticReport.result');
    }
    const observationId = `obs-${result.id}`;

    return NextResponse.json({
      resourceType: 'DiagnosticReport',
      id: result.id,
      identifier: result.fhir_diagnostic_report_id ? [{
        system: 'urn:simrs:pathology:report-id', value: result.fhir_diagnostic_report_id,
      }] : undefined,
      status: order.status,
      basedOn: [{ reference: `ServiceRequest/${serviceRequestId(order)}` }],
      code,
      subject,
      conclusion: asText(result.pathologist_notes),
      result: [{ reference: `#${observationId}` }],
      contained: [{
        resourceType: 'Observation',
        id: observationId,
        status: order.status,
        code,
        subject,
        valueQuantity: quantity,
        valueString,
        interpretation: [{ coding: [{ system: INTERPRETATION, code: interpretationCodes[result.abnormal_flag] }] }],
        component: components.length ? components : undefined,
      }],
    }, { headers: { ...fhirHeaders, 'X-LIS-Result-Version': String(result.version) } });
  } catch (error) {
    return outcomeError(error, 'Ekspor hasil LIS tidak dapat diselesaikan.');
  }
}
