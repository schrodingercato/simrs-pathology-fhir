import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import {
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_LOINC_CATALOG,
  MOCK_PATIENTS,
  MOCK_SPECIMENS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { LabOrder, OrderPriority, OrderStatus } from '@/types/simrs';
import {
  ALLOWED_STATUS_TRANSITIONS,
  ORDER_PRIORITIES,
  ORDER_STATUSES,
  ORDER_STATUS_LABEL,
  PG_UNIQUE_VIOLATION,
  badRequest,
  canTransition,
  conflict,
  generateFhirServiceRequestId,
  generateOrderNumber,
  isLoincCode,
  isOrderPriority,
  isOrderStatus,
  isUuid,
  notFound,
  readJsonBody,
  readListParam,
  serverError,
  trimOrNull,
} from './_lib/helpers';

/**
 * REST API ORDERS (Anggota 3) — src/app/api/orders/route.ts
 * ----------------------------------------------------------------------------
 * GET   /api/orders    Daftar order + filter, pagination, join relasi.
 * POST  /api/orders    Membuat order CPOE baru (status awal `ordered`).
 * PATCH /api/orders    Memperbarui status order sesuai alur state machine.
 *
 * Semua endpoint memiliki fallback Mode Demo (mock data) bila Supabase
 * belum dikonfigurasi, sehingga aplikasi tidak pernah crash.
 */

const ORDER_SELECT = `
  *,
  patient:patients(*),
  loinc_test:loinc_catalog(*),
  specimens(*),
  lab_results(*)
`;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

// ============================================================================
// GET /api/orders
// Query yang didukung:
//   ?status=ordered            (boleh banyak: ?status=ordered,specimen_collected)
//   ?priority=stat             (boleh banyak: ?priority=stat,urgent)
//   ?patient_id=<uuid>
//   ?loinc_code=718-7
//   ?page=1&limit=50           (pagination, limit maksimal 200)
//   ?sort=asc|desc             (urutan created_at, default desc / terbaru dulu)
// ============================================================================
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;

  const statuses = readListParam(params, 'status');
  const priorities = readListParam(params, 'priority');
  const patientId = trimOrNull(params.get('patient_id'));
  const loincCode = trimOrNull(params.get('loinc_code'));
  const ascending = params.get('sort') === 'asc';

  const invalidStatus = statuses.find((s) => !isOrderStatus(s));
  if (invalidStatus) {
    return badRequest(`Nilai status tidak dikenal: "${invalidStatus}".`, {
      allowed: ORDER_STATUSES,
    });
  }
  const invalidPriority = priorities.find((p) => !isOrderPriority(p));
  if (invalidPriority) {
    return badRequest(`Nilai priority tidak dikenal: "${invalidPriority}".`, {
      allowed: ORDER_PRIORITIES,
    });
  }
  if (patientId && !isUuid(patientId)) {
    return badRequest('patient_id harus berformat UUID.');
  }

  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const limit = Math.min(
    MAX_LIMIT,
    Math.max(
      1,
      Number.parseInt(params.get('limit') ?? String(DEFAULT_LIMIT), 10) ||
        DEFAULT_LIMIT
    )
  );
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const filters = {
    status: statuses,
    priority: priorities,
    patient_id: patientId,
    loinc_code: loincCode,
  };

  if (!isSupabaseConfigured) {
    const filtered = MOCK_LAB_ORDERS.filter(
      (o) =>
        (statuses.length === 0 || statuses.includes(o.status)) &&
        (priorities.length === 0 || priorities.includes(o.priority)) &&
        (!patientId || o.patient_id === patientId) &&
        (!loincCode || o.loinc_code === loincCode)
    )
      .sort((a, b) => {
        const diff =
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return ascending ? diff : -diff;
      })
      .map((o) => ({
        ...o,
        specimens: MOCK_SPECIMENS.filter((s) => s.order_id === o.id),
        lab_results: MOCK_LAB_RESULTS.filter((r) => r.order_id === o.id),
      }));

    const data = filtered.slice(from, to + 1);
    return NextResponse.json({
      source: 'mock-fallback',
      count: data.length,
      total: filtered.length,
      page,
      limit,
      filters,
      data,
    });
  }

  let query = supabase
    .from('lab_orders')
    .select(ORDER_SELECT, { count: 'exact' })
    .order('created_at', { ascending })
    .range(from, to);

  if (statuses.length > 0) query = query.in('status', statuses);
  if (priorities.length > 0) query = query.in('priority', priorities);
  if (patientId) query = query.eq('patient_id', patientId);
  if (loincCode) query = query.eq('loinc_code', loincCode);

  const { data, error, count } = await query;

  if (error) {
    return serverError('Gagal mengambil data lab_orders', error.message);
  }

  return NextResponse.json({
    source: 'supabase',
    count: data?.length ?? 0,
    total: count ?? data?.length ?? 0,
    page,
    limit,
    filters,
    data: data ?? [],
  });
}

// ============================================================================
// POST /api/orders
// Body: { patient_id, doctor_name, loinc_code, priority?, clinical_notes? }
// ============================================================================
export async function POST(request: NextRequest) {
  const body = await readJsonBody(request);
  if (!body) {
    return badRequest('Body request harus berupa objek JSON yang valid.');
  }

  const patientId = trimOrNull(body.patient_id);
  const doctorName = trimOrNull(body.doctor_name);
  const loincCode = trimOrNull(body.loinc_code);
  const clinicalNotes = trimOrNull(body.clinical_notes);
  const priorityInput = body.priority ?? 'routine';

  // ---- Validasi format ------------------------------------------------------
  const fieldErrors: Record<string, string> = {};
  if (!patientId) fieldErrors.patient_id = 'Wajib diisi.';
  else if (!isUuid(patientId)) fieldErrors.patient_id = 'Harus berformat UUID.';

  if (!doctorName) fieldErrors.doctor_name = 'Wajib diisi.';
  else if (doctorName.length > 150)
    fieldErrors.doctor_name = 'Maksimal 150 karakter.';

  if (!loincCode) fieldErrors.loinc_code = 'Wajib diisi.';
  else if (!isLoincCode(loincCode))
    fieldErrors.loinc_code = 'Format kode LOINC tidak valid (contoh: 718-7).';

  if (!isOrderPriority(priorityInput))
    fieldErrors.priority = `Harus salah satu dari: ${ORDER_PRIORITIES.join(', ')}.`;

  if (clinicalNotes && clinicalNotes.length > 2000)
    fieldErrors.clinical_notes = 'Maksimal 2000 karakter.';

  if (Object.keys(fieldErrors).length > 0) {
    return badRequest('Validasi input order gagal.', { fields: fieldErrors });
  }

  // Setelah validasi, nilai-nilai ini pasti terisi.
  const validPatientId = patientId as string;
  const validDoctorName = doctorName as string;
  const validLoincCode = loincCode as string;
  const priority = priorityInput as OrderPriority;

  // ---- Mode Demo (tanpa Supabase) ------------------------------------------
  if (!isSupabaseConfigured) {
    const mockPatient = MOCK_PATIENTS.find((p) => p.id === validPatientId);
    if (!mockPatient) {
      return notFound(`Pasien dengan id ${validPatientId} tidak ditemukan.`);
    }
    const mockLoinc = MOCK_LOINC_CATALOG.find((l) => l.code === validLoincCode);
    if (!mockLoinc) {
      return notFound(
        `Kode LOINC ${validLoincCode} tidak terdaftar di katalog pemeriksaan.`
      );
    }

    const orderNumber = generateOrderNumber();
    const fhirServiceRequestId = generateFhirServiceRequestId();
    const simulatedOrder: LabOrder = {
      id: crypto.randomUUID(),
      order_number: orderNumber,
      fhir_service_request_id: fhirServiceRequestId,
      patient_id: validPatientId,
      doctor_name: validDoctorName,
      loinc_code: validLoincCode,
      clinical_notes: clinicalNotes,
      priority,
      status: 'ordered',
      created_at: new Date().toISOString(),
      patient: mockPatient,
      loinc_test: mockLoinc,
    };

    const audit = await recordAuditLog({
      actorName: validDoctorName,
      actorRole: 'Dokter Pengirim',
      action: 'CREATE_LAB_ORDER',
      resourceType: 'lab_orders',
      resourceId: orderNumber,
      metadata: {
        order_id: simulatedOrder.id,
        patient_mrn: mockPatient.mrn,
        loinc_code: validLoincCode,
        priority,
        fhir_service_request_id: fhirServiceRequestId,
        mode: 'mock-fallback',
      },
    });

    return NextResponse.json(
      { source: 'mock-fallback', data: simulatedOrder, audit: audit.log },
      { status: 201 }
    );
  }

  // ---- Mode Supabase: pastikan pasien & LOINC benar-benar ada --------------
  const [patientRes, loincRes] = await Promise.all([
    supabase
      .from('patients')
      .select('id, mrn, full_name')
      .eq('id', validPatientId)
      .maybeSingle(),
    supabase
      .from('loinc_catalog')
      .select('code, test_name, pathology_type')
      .eq('code', validLoincCode)
      .maybeSingle(),
  ]);

  if (patientRes.error || loincRes.error) {
    return serverError(
      'Gagal memvalidasi data pasien / katalog LOINC.',
      patientRes.error?.message ?? loincRes.error?.message
    );
  }
  if (!patientRes.data) {
    return notFound(`Pasien dengan id ${validPatientId} tidak ditemukan.`);
  }
  if (!loincRes.data) {
    return notFound(
      `Kode LOINC ${validLoincCode} tidak terdaftar di katalog pemeriksaan.`
    );
  }

  // Generate nomor order unik. Jika (sangat jarang) bentrok, coba ulang.
  const fhirServiceRequestId = generateFhirServiceRequestId();
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const orderNumber = generateOrderNumber();
    const { data, error } = await supabase
      .from('lab_orders')
      .insert({
        order_number: orderNumber,
        fhir_service_request_id: fhirServiceRequestId,
        patient_id: validPatientId,
        doctor_name: validDoctorName,
        loinc_code: validLoincCode,
        clinical_notes: clinicalNotes,
        priority,
        status: 'ordered',
      })
      .select('*, patient:patients(*), loinc_test:loinc_catalog(*)')
      .single();

    if (error?.code === PG_UNIQUE_VIOLATION && attempt < MAX_ATTEMPTS) {
      continue;
    }
    if (error) {
      return serverError('Gagal menyimpan lab_order', error.message);
    }

    const audit = await recordAuditLog({
      actorName: validDoctorName,
      actorRole: 'Dokter Pengirim',
      action: 'CREATE_LAB_ORDER',
      resourceType: 'lab_orders',
      resourceId: data.order_number,
      metadata: {
        order_id: data.id,
        patient_mrn: patientRes.data.mrn,
        loinc_code: data.loinc_code,
        priority,
        fhir_service_request_id: fhirServiceRequestId,
      },
    });

    return NextResponse.json(
      { source: 'supabase', data, audit: audit.log },
      { status: 201 }
    );
  }

  return serverError('Gagal membuat nomor order unik. Silakan coba lagi.');
}

// ============================================================================
// PATCH /api/orders
// Body: {
//   order_id,                 (UUID order, atau kirim `order_number`)
//   status,                   status tujuan
//   actor_name,               nama petugas yang mengubah
//   actor_role?,              default 'Analis Lab / ATLM'
//   reason?                   WAJIB untuk status 'amended' dan 'rejected'
// }
// ============================================================================
export async function PATCH(request: NextRequest) {
  const body = await readJsonBody(request);
  if (!body) {
    return badRequest('Body request harus berupa objek JSON yang valid.');
  }

  const orderId = trimOrNull(body.order_id);
  const orderNumber = trimOrNull(body.order_number);
  const nextStatus = body.status;
  const actorName = trimOrNull(body.actor_name);
  const actorRole = trimOrNull(body.actor_role) ?? 'Analis Lab / ATLM';
  const reason = trimOrNull(body.reason);

  const fieldErrors: Record<string, string> = {};
  if (!orderId && !orderNumber)
    fieldErrors.order_id = 'Wajib mengirim order_id atau order_number.';
  else if (orderId && !isUuid(orderId))
    fieldErrors.order_id = 'Harus berformat UUID.';
  if (!isOrderStatus(nextStatus))
    fieldErrors.status = `Harus salah satu dari: ${ORDER_STATUSES.join(', ')}.`;
  if (!actorName) fieldErrors.actor_name = 'Wajib diisi (petugas yang mengubah).';
  if ((nextStatus === 'amended' || nextStatus === 'rejected') && !reason) {
    fieldErrors.reason = `Alasan wajib diisi untuk status '${String(nextStatus)}'.`;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return badRequest('Validasi update status gagal.', { fields: fieldErrors });
  }

  const targetStatus = nextStatus as OrderStatus;
  const validActorName = actorName as string;

  // ---- Ambil order saat ini --------------------------------------------------
  let current: Pick<LabOrder, 'id' | 'order_number' | 'status'> | null = null;

  if (!isSupabaseConfigured) {
    current =
      MOCK_LAB_ORDERS.find((o) =>
        orderId ? o.id === orderId : o.order_number === orderNumber
      ) ?? null;
  } else {
    const lookup = supabase.from('lab_orders').select('id, order_number, status');
    const { data, error } = await (orderId
      ? lookup.eq('id', orderId)
      : lookup.eq('order_number', orderNumber as string)
    ).maybeSingle();
    if (error) return serverError('Gagal mengambil data order.', error.message);
    current = data as typeof current;
  }

  if (!current) {
    return notFound(`Order ${orderId ?? orderNumber} tidak ditemukan.`);
  }

  // ---- Validasi alur status --------------------------------------------------
  if (!canTransition(current.status, targetStatus)) {
    return conflict(
      `Perubahan status tidak diizinkan: ${ORDER_STATUS_LABEL[current.status]} (${current.status}) -> ${ORDER_STATUS_LABEL[targetStatus]} (${targetStatus}).`,
      {
        current_status: current.status,
        requested_status: targetStatus,
        allowed_next_statuses: ALLOWED_STATUS_TRANSITIONS[current.status],
      }
    );
  }

  const auditMetadata = {
    order_id: current.id,
    from_status: current.status,
    to_status: targetStatus,
    ...(reason ? { reason } : {}),
  };
  const auditAction =
    targetStatus === 'amended'
      ? 'AMEND_LAB_ORDER'
      : targetStatus === 'rejected'
        ? 'REJECT_LAB_ORDER'
        : 'UPDATE_ORDER_STATUS';

  if (!isSupabaseConfigured) {
    const audit = await recordAuditLog({
      actorName: validActorName,
      actorRole,
      action: auditAction,
      resourceType: 'lab_orders',
      resourceId: current.order_number,
      metadata: { ...auditMetadata, mode: 'mock-fallback' },
    });
    const mockOrder = MOCK_LAB_ORDERS.find((o) => o.id === current?.id);
    return NextResponse.json({
      source: 'mock-fallback',
      data: { ...mockOrder, status: targetStatus },
      previous_status: current.status,
      audit: audit.log,
    });
  }

  // `.eq('status', current.status)` mencegah dua petugas saling menimpa
  // perubahan bila mengubah order yang sama pada waktu bersamaan.
  const { data, error } = await supabase
    .from('lab_orders')
    .update({ status: targetStatus })
    .eq('id', current.id)
    .eq('status', current.status)
    .select('*, patient:patients(*), loinc_test:loinc_catalog(*)')
    .maybeSingle();

  if (error) return serverError('Gagal memperbarui status order.', error.message);
  if (!data) {
    return conflict(
      'Status order sudah diubah oleh petugas lain. Muat ulang data lalu coba lagi.'
    );
  }

  const audit = await recordAuditLog({
    actorName: validActorName,
    actorRole,
    action: auditAction,
    resourceType: 'lab_orders',
    resourceId: current.order_number,
    metadata: auditMetadata,
  });

  return NextResponse.json({
    source: 'supabase',
    data,
    previous_status: current.status,
    audit: audit.log,
  });
}
