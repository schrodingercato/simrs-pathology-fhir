import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { MOCK_LOINC_CATALOG } from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  Gender,
  LabOrder,
  LabResult,
  LoincTest,
  OrderPriority,
  Patient,
} from '@/types/simrs';

function normalizeOwner(raw: string | null): string {
  const cleaned = raw?.trim().toLowerCase() ?? '';
  if (!cleaned.startsWith('practice:')) return '';
  return cleaned;
}

/**
 * GET /api/practice/workspace?owner=practice:<email>
 * Mengambil data pasien, order, hasil, dan katalog LOINC terisolasi untuk Mode Praktik.
 */
export async function GET(request: NextRequest) {
  const owner = normalizeOwner(request.nextUrl.searchParams.get('owner'));
  if (!owner) {
    return NextResponse.json(
      { error: 'Parameter owner (practice:<email>) wajib disertakan.' },
      { status: 400 }
    );
  }

  if (!isSupabaseConfigured) {
    return NextResponse.json({
      source: 'local',
      patients: [],
      orders: [],
      results: [],
      loincCatalog: MOCK_LOINC_CATALOG,
      auditLogs: [],
    });
  }

  const [patientsRes, ordersRes, loincRes, auditRes] = await Promise.all([
    supabase
      .from('patients')
      .select('*')
      .eq('workspace_owner', owner)
      .order('created_at', { ascending: false }),
    supabase
      .from('lab_orders')
      .select('*')
      .eq('workspace_owner', owner)
      .order('created_at', { ascending: false }),
    supabase.from('loinc_catalog').select('*'),
    supabase
      .from('audit_logs')
      .select('*')
      .contains('metadata', { workspace_owner: owner })
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  if (patientsRes.error || ordersRes.error) {
    const errMsg = patientsRes.error?.message || ordersRes.error?.message || '';
    if (errMsg.includes('workspace_owner')) {
      return NextResponse.json(
        {
          error:
            'Kolom `workspace_owner` belum ada di Supabase. Jalankan `supabase/practice_schema.sql` di Supabase SQL Editor.',
          needsMigration: true,
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: `Gagal memuat workspace praktik: ${errMsg}` },
      { status: 500 }
    );
  }

  const patients = (patientsRes.data as Patient[] | null) ?? [];
  const rawOrders = (ordersRes.data as LabOrder[] | null) ?? [];
  const loincCatalog =
    (loincRes.data as LoincTest[] | null) ?? MOCK_LOINC_CATALOG;

  const patientMap = new Map(patients.map((p) => [p.id, p]));
  const loincMap = new Map(loincCatalog.map((l) => [l.code, l]));

  const orders = rawOrders.map((order) => ({
    ...order,
    patient: patientMap.get(order.patient_id),
    loinc_test: loincMap.get(order.loinc_code),
  }));

  let results: LabResult[] = [];
  if (rawOrders.length > 0) {
    const { data: resData } = await supabase
      .from('lab_results')
      .select('*')
      .in(
        'order_id',
        rawOrders.map((o) => o.id)
      );
    results = (resData as LabResult[] | null) ?? [];
  }

  return NextResponse.json({
    source: 'supabase',
    patients,
    orders,
    results,
    loincCatalog,
    auditLogs: auditRes.data ?? [],
  });
}

interface PracticePostBody {
  action?: 'create_patient' | 'create_order';
  owner?: string;
  actorName?: string;
  actorRole?: string;
  // patient fields
  full_name?: string;
  birth_date?: string;
  gender?: Gender;
  blood_type?: string;
  // order fields
  patient_id?: string;
  loinc_code?: string;
  priority?: OrderPriority;
  clinical_notes?: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as PracticePostBody;
    const owner = normalizeOwner(body.owner ?? null);
    if (!owner) {
      return NextResponse.json(
        { error: 'Workspace owner tidak valid.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      return NextResponse.json(
        { error: 'Supabase belum dikonfigurasi.' },
        { status: 503 }
      );
    }

    if (body.action === 'create_patient') {
      const fullName = body.full_name?.trim() ?? '';
      const birthDate = body.birth_date?.trim() ?? '';
      const gender: Gender = body.gender === 'female' ? 'female' : 'male';
      const bloodType = body.blood_type?.trim() || null;

      if (!fullName || !birthDate) {
        return NextResponse.json(
          { error: 'Nama lengkap dan tanggal lahir pasien wajib diisi.' },
          { status: 400 }
        );
      }

      const mrn = `RM-PRK-${String(Math.floor(10000 + Math.random() * 90000))}`;
      const { data, error } = await supabase
        .from('patients')
        .insert({
          mrn,
          full_name: fullName,
          birth_date: birthDate,
          gender,
          blood_type: bloodType,
          workspace_owner: owner,
        })
        .select('*')
        .single();

      if (error) {
        return NextResponse.json(
          { error: `Gagal mendaftarkan pasien: ${error.message}` },
          { status: 500 }
        );
      }

      await recordAuditLog({
        actorName: body.actorName ?? 'Praktisi',
        actorRole: body.actorRole ?? 'Dokter Pengirim',
        action: 'CREATE_PRACTICE_PATIENT',
        resourceType: 'patients',
        resourceId: data.mrn,
        metadata: { workspace_owner: owner, full_name: fullName },
      });

      return NextResponse.json({ ok: true, data }, { status: 201 });
    }

    if (body.action === 'create_order') {
      if (!body.patient_id || !body.loinc_code) {
        return NextResponse.json(
          { error: 'Pasien dan kode pemeriksaan LOINC wajib dipilih.' },
          { status: 400 }
        );
      }

      const orderNumber = `ORD-PRK-${new Date().getFullYear()}-${String(
        Math.floor(1000 + Math.random() * 9000)
      )}`;
      const fhirId = `sr-prk-${crypto.randomUUID().slice(0, 8)}`;

      const { data, error } = await supabase
        .from('lab_orders')
        .insert({
          order_number: orderNumber,
          fhir_service_request_id: fhirId,
          patient_id: body.patient_id,
          doctor_name: body.actorName ?? 'Praktisi',
          loinc_code: body.loinc_code,
          clinical_notes: body.clinical_notes?.trim() || null,
          priority: body.priority ?? 'routine',
          status: 'ordered',
          workspace_owner: owner,
        })
        .select('*')
        .single();

      if (error) {
        return NextResponse.json(
          { error: `Gagal membuat order praktik: ${error.message}` },
          { status: 500 }
        );
      }

      await recordAuditLog({
        actorName: body.actorName ?? 'Praktisi',
        actorRole: body.actorRole ?? 'Dokter Pengirim',
        action: 'CREATE_PRACTICE_ORDER',
        resourceType: 'lab_orders',
        resourceId: data.order_number,
        metadata: {
          workspace_owner: owner,
          loinc_code: body.loinc_code,
          priority: data.priority,
        },
      });

      return NextResponse.json({ ok: true, data }, { status: 201 });
    }

    return NextResponse.json(
      { error: 'Aksi tidak dikenali.' },
      { status: 400 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Payload tidak valid';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const owner = normalizeOwner(request.nextUrl.searchParams.get('owner'));
  if (!owner) {
    return NextResponse.json(
      { error: 'Parameter owner wajib disertakan.' },
      { status: 400 }
    );
  }

  if (!isSupabaseConfigured) {
    return NextResponse.json({ ok: true });
  }

  const { error: orderErr } = await supabase
    .from('lab_orders')
    .delete()
    .eq('workspace_owner', owner);

  const { error: patientErr } = await supabase
    .from('patients')
    .delete()
    .eq('workspace_owner', owner);

  if (orderErr || patientErr) {
    return NextResponse.json(
      {
        error:
          orderErr?.message ||
          patientErr?.message ||
          'Gagal mereset workspace praktik.',
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, reset: true });
}
