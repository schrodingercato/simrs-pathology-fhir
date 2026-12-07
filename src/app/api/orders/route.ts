import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import {
  MOCK_LAB_ORDERS,
  MOCK_LOINC_CATALOG,
  MOCK_PATIENTS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { LabOrder, OrderPriority } from '@/types/simrs';

/**
 * SANDBOX ANGGOTA 3: REST API ORDERS (src/app/api/orders/route.ts)
 * ----------------------------------------------------------------------------
 * Kerangka endpoint GET & POST untuk manajemen order pemeriksaan patologi.
 */
export async function GET(request: NextRequest) {
  const statusFilter = request.nextUrl.searchParams.get('status');

  if (!isSupabaseConfigured) {
    const filtered = statusFilter
      ? MOCK_LAB_ORDERS.filter((o) => o.status === statusFilter)
      : MOCK_LAB_ORDERS;

    return NextResponse.json({
      source: 'mock-fallback',
      count: filtered.length,
      data: filtered,
    });
  }

  let query = supabase
    .from('lab_orders')
    .select('*, patient:patients(*), loinc_test:loinc_catalog(*)')
    .order('created_at', { ascending: false });

  if (statusFilter) {
    query = query.eq('status', statusFilter);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: 'Gagal mengambil data lab_orders', detail: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    source: 'supabase',
    count: data?.length ?? 0,
    data: data ?? [],
  });
}

interface CreateOrderBody {
  patient_id?: string;
  doctor_name?: string;
  loinc_code?: string;
  clinical_notes?: string;
  priority?: OrderPriority;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as CreateOrderBody;

    if (!body.patient_id || !body.doctor_name || !body.loinc_code) {
      return NextResponse.json(
        {
          error:
            'Field wajib tidak lengkap: patient_id, doctor_name, dan loinc_code wajib diisi.',
        },
        { status: 400 }
      );
    }

    const orderNumber = `ORD-PAT-${new Date().getFullYear()}-${String(
      Math.floor(1000 + Math.random() * 9000)
    )}`;
    const fhirServiceRequestId = `sr-fhir-${crypto.randomUUID().slice(0, 8)}`;

    if (!isSupabaseConfigured) {
      const mockPatient = MOCK_PATIENTS.find((p) => p.id === body.patient_id);
      const mockLoinc = MOCK_LOINC_CATALOG.find(
        (l) => l.code === body.loinc_code
      );
      const simulatedOrder: LabOrder = {
        id: crypto.randomUUID(),
        order_number: orderNumber,
        fhir_service_request_id: fhirServiceRequestId,
        patient_id: body.patient_id,
        doctor_name: body.doctor_name,
        loinc_code: body.loinc_code,
        clinical_notes: body.clinical_notes ?? null,
        priority: body.priority ?? 'routine',
        status: 'ordered',
        created_at: new Date().toISOString(),
        patient: mockPatient,
        loinc_test: mockLoinc,
      };

      const audit = await recordAuditLog({
        actorName: body.doctor_name,
        actorRole: 'Dokter Pengirim',
        action: 'CREATE_LAB_ORDER',
        resourceType: 'lab_orders',
        resourceId: orderNumber,
        metadata: {
          loinc_code: body.loinc_code,
          priority: simulatedOrder.priority,
          mode: 'mock-fallback',
        },
      });

      return NextResponse.json(
        {
          source: 'mock-fallback',
          data: simulatedOrder,
          audit: audit.log,
        },
        { status: 201 }
      );
    }

    const { data, error } = await supabase
      .from('lab_orders')
      .insert({
        order_number: orderNumber,
        fhir_service_request_id: fhirServiceRequestId,
        patient_id: body.patient_id,
        doctor_name: body.doctor_name,
        loinc_code: body.loinc_code,
        clinical_notes: body.clinical_notes ?? null,
        priority: body.priority ?? 'routine',
        status: 'ordered',
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Gagal menyimpan lab_order', detail: error.message },
        { status: 500 }
      );
    }

    const audit = await recordAuditLog({
      actorName: body.doctor_name,
      actorRole: 'Dokter Pengirim',
      action: 'CREATE_LAB_ORDER',
      resourceType: 'lab_orders',
      resourceId: data.order_number,
      metadata: {
        order_id: data.id,
        loinc_code: data.loinc_code,
        fhir_service_request_id: fhirServiceRequestId,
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
