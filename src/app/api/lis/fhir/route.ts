import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { FHIRServiceRequest, LabOrder } from '@/types/simrs';
import { authorizeLis } from '../auth';
import { processResult, resultVersion } from '../results';
import { findOrder, lisErrorResponse, listOrders, LOINC, readBody, serviceRequestId, type OrderWithSpecimens } from '../shared';
import { validateReport } from './validate';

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

export async function POST(request: NextRequest) {
  try {
    const access = await authorizeLis(request);
    const { input, nextStatus, reason } = await validateReport(access, await readBody(request));
    const result = await processResult(access, input, nextStatus, { commit: true, expectedVersion: resultVersion(request), reason });

    return NextResponse.json({
      ...result,
      result_value: input.result_value,
      numeric_value: input.numeric_value,
      abnormal_flag: input.abnormal_flag,
      synoptic_data: input.synoptic_data,
      order_status: nextStatus,
    }, {
      status: 201,
      headers: result.data ? { ETag: `"${result.data.version}"`, 'Cache-Control': 'no-store' } : { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return lisErrorResponse(error);
  }
}
