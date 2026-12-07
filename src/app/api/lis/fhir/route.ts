import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { MOCK_LAB_ORDERS } from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  AbnormalFlag,
  FHIRDiagnosticReport,
  FHIRServiceRequest,
  LabOrder,
} from '@/types/simrs';

/**
 * SANDBOX ANGGOTA 4: HL7 FHIR R4 INTEROPERABILITY BRIDGE (src/app/api/lis/fhir/route.ts)
 * ----------------------------------------------------------------------------
 * GET : Mengonversi lab_orders menjadi payload standar HL7 FHIR R4 ServiceRequest.
 * POST: Menerima HL7 FHIR R4 DiagnosticReport dari LIS dan menyimpannya ke lab_results.
 */

function toFhirServiceRequest(order: LabOrder): FHIRServiceRequest {
  const statusMap: Record<LabOrder['status'], FHIRServiceRequest['status']> = {
    ordered: 'active',
    specimen_collected: 'active',
    in_progress: 'active',
    preliminary: 'active',
    final: 'completed',
    amended: 'completed',
    rejected: 'revoked',
  };

  return {
    resourceType: 'ServiceRequest',
    id: order.fhir_service_request_id ?? `sr-${order.id}`,
    identifier: [
      {
        system: 'urn:simrs:pathology:order-number',
        value: order.order_number,
      },
    ],
    status: statusMap[order.status] ?? 'active',
    intent: 'order',
    category: [
      {
        coding: [
          {
            system: 'http://snomed.info/sct',
            code:
              order.loinc_test?.pathology_type === 'anatomical'
                ? '394595002'
                : '394596001',
            display:
              order.loinc_test?.pathology_type === 'anatomical'
                ? 'Anatomic pathology'
                : 'Clinical pathology',
          },
        ],
      },
    ],
    priority: order.priority,
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: order.loinc_code,
          display: order.loinc_test?.test_name ?? order.loinc_code,
        },
      ],
      text: order.loinc_test?.test_name,
    },
    subject: {
      reference: `Patient/${order.patient_id}`,
      display: order.patient
        ? `${order.patient.full_name} (${order.patient.mrn})`
        : undefined,
    },
    authoredOn: order.created_at,
    requester: {
      reference: 'Practitioner/dpjp',
      display: order.doctor_name,
    },
    note: order.clinical_notes ? [{ text: order.clinical_notes }] : undefined,
  };
}

export async function GET(request: NextRequest) {
  const orderId = request.nextUrl.searchParams.get('order_id');

  if (!isSupabaseConfigured) {
    const targets = orderId
      ? MOCK_LAB_ORDERS.filter((o) => o.id === orderId)
      : MOCK_LAB_ORDERS;

    return NextResponse.json({
      resourceType: 'Bundle',
      type: 'searchset',
      source: 'mock-fallback',
      total: targets.length,
      entry: targets.map((order) => ({
        resource: toFhirServiceRequest(order),
      })),
    });
  }

  let query = supabase
    .from('lab_orders')
    .select('*, patient:patients(*), loinc_test:loinc_catalog(*)')
    .order('created_at', { ascending: false });

  if (orderId) {
    query = query.eq('id', orderId);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: 'Gagal membangun FHIR Bundle', detail: error.message },
      { status: 500 }
    );
  }

  const orders = (data as LabOrder[] | null) ?? [];
  return NextResponse.json({
    resourceType: 'Bundle',
    type: 'searchset',
    source: 'supabase',
    total: orders.length,
    entry: orders.map((order) => ({
      resource: toFhirServiceRequest(order),
    })),
  });
}

interface IncomingFhirDiagnosticPayload {
  order_id?: string;
  diagnosticReport?: FHIRDiagnosticReport;
  numeric_value?: number | null;
  abnormal_flag?: AbnormalFlag;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as IncomingFhirDiagnosticPayload;
    const report = body.diagnosticReport;

    if (!body.order_id || !report || report.resourceType !== 'DiagnosticReport') {
      return NextResponse.json(
        {
          error:
            'Payload tidak valid: wajib menyertakan order_id dan diagnosticReport (resourceType: DiagnosticReport).',
        },
        { status: 400 }
      );
    }

    const reportId = report.id || `dr-fhir-${crypto.randomUUID().slice(0, 8)}`;
    const resultValue =
      report.conclusion ??
      report.contained?.[0]?.valueString ??
      (report.contained?.[0]?.valueQuantity
        ? `${report.contained[0].valueQuantity.value} ${report.contained[0].valueQuantity.unit}`
        : 'Reported via FHIR DiagnosticReport');

    const numericValue =
      body.numeric_value ??
      report.contained?.[0]?.valueQuantity?.value ??
      null;

    const abnormalFlag: AbnormalFlag = body.abnormal_flag ?? 'normal';

    if (!isSupabaseConfigured) {
      const audit = await recordAuditLog({
        actorName: 'LIS FHIR R4 Bridge',
        actorRole: 'Interoperability System',
        action: 'RECEIVE_FHIR_DIAGNOSTIC_REPORT',
        resourceType: 'lab_results',
        resourceId: reportId,
        metadata: {
          order_id: body.order_id,
          abnormal_flag: abnormalFlag,
          mode: 'mock-fallback',
        },
      });

      return NextResponse.json(
        {
          source: 'mock-fallback',
          stored: false,
          fhir_diagnostic_report_id: reportId,
          result_value: resultValue,
          audit: audit.log,
        },
        { status: 201 }
      );
    }

    const { data, error } = await supabase
      .from('lab_results')
      .insert({
        order_id: body.order_id,
        fhir_diagnostic_report_id: reportId,
        result_value: resultValue,
        numeric_value: numericValue,
        abnormal_flag: abnormalFlag,
        pathologist_notes: report.conclusion ?? null,
        verified_by: report.performer?.[0]?.display ?? 'LIS Automated Bridge',
        verified_at: report.issued || new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Gagal menyimpan lab_results dari FHIR', detail: error.message },
        { status: 500 }
      );
    }

    const nextStatus =
      report.status === 'final' ? 'final' : 'preliminary';
    await supabase
      .from('lab_orders')
      .update({ status: nextStatus })
      .eq('id', body.order_id);

    const audit = await recordAuditLog({
      actorName: 'LIS FHIR R4 Bridge',
      actorRole: 'Interoperability System',
      action: 'RECEIVE_FHIR_DIAGNOSTIC_REPORT',
      resourceType: 'lab_results',
      resourceId: reportId,
      metadata: {
        order_id: body.order_id,
        abnormal_flag: abnormalFlag,
        order_status_updated_to: nextStatus,
      },
    });

    return NextResponse.json(
      {
        source: 'supabase',
        data,
        audit: audit.log,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
