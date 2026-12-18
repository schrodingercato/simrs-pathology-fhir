import { NextRequest, NextResponse } from 'next/server';
import { canAct, resolveRequestRole } from '@/lib/access-matrix';
import { recordAuditLog } from '@/lib/audit';
import { evaluateTatStatus } from '@/lib/clinical';
import {
  MOCK_AUDIT_LOGS,
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_LOINC_CATALOG,
  MOCK_SPECIMENS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  AuditLog,
  LabOrder,
  LabResult,
  OrderPriority,
  Specimen,
} from '@/types/simrs';
import {
  ALLOWED_STATUS_TRANSITIONS,
  ORDER_PRIORITIES,
  ORDER_STATUS_LABEL,
  badRequest,
  conflict,
  isLoincCode,
  isOrderPriority,
  isUuid,
  notFound,
  readJsonBody,
  serverError,
  trimOrNull,
} from '../_lib/helpers';

/**
 * DETAIL SATU ORDER (Anggota 3) — src/app/api/orders/[id]/route.ts
 * ----------------------------------------------------------------------------
 * GET /api/orders/<id>
 *   <id> boleh berupa UUID order atau nomor order (misal ORD-PAT-2026-0001).
 *
 * Mengembalikan order lengkap dalam satu panggilan:
 *   - data pasien & katalog LOINC
 *   - seluruh spesimen & hasil lab
 *   - riwayat audit trail (timeline) order tersebut
 *   - evaluasi Turnaround Time (TAT) dan status berikutnya yang diizinkan
 */

type OrderDetail = LabOrder & {
  specimens: Specimen[];
  lab_results: LabResult[];
};

function buildResponse(
  source: 'supabase' | 'mock-fallback',
  order: OrderDetail,
  auditTrail: AuditLog[]
) {
  const tat = evaluateTatStatus(order.created_at, order.priority, order.status);
  return NextResponse.json({
    source,
    data: order,
    status_label: ORDER_STATUS_LABEL[order.status],
    allowed_next_statuses: ALLOWED_STATUS_TRANSITIONS[order.status] ?? [],
    tat,
    has_critical_result: order.lab_results.some(
      (r) => r.abnormal_flag === 'critical_low' || r.abnormal_flag === 'critical_high'
    ),
    audit_trail: auditTrail,
  });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await params;
  const id = decodeURIComponent(rawId).trim();
  const byUuid = isUuid(id);

  if (!isSupabaseConfigured) {
    const order = MOCK_LAB_ORDERS.find((o) =>
      byUuid ? o.id === id : o.order_number === id
    );
    if (!order) return notFound(`Order ${id} tidak ditemukan.`);

    const specimens = MOCK_SPECIMENS.filter((s) => s.order_id === order.id);
    const results = MOCK_LAB_RESULTS.filter((r) => r.order_id === order.id);
    const relatedIds = new Set<string>([
      order.order_number,
      ...specimens.map((s) => s.barcode),
      ...results.map((r) => r.fhir_diagnostic_report_id ?? ''),
    ]);
    const auditTrail = MOCK_AUDIT_LOGS.filter((a) =>
      relatedIds.has(a.resource_id)
    ).sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    return buildResponse(
      'mock-fallback',
      { ...order, specimens, lab_results: results },
      auditTrail
    );
  }

  const { data, error } = await supabase
    .from('lab_orders')
    .select(
      '*, patient:patients(*), loinc_test:loinc_catalog(*), specimens(*), lab_results(*)'
    )
    .eq(byUuid ? 'id' : 'order_number', id)
    .maybeSingle();

  if (error) return serverError('Gagal mengambil detail order.', error.message);
  if (!data) return notFound(`Order ${id} tidak ditemukan.`);

  const order = data as OrderDetail;
  const relatedIds = [
    order.order_number,
    ...(order.specimens ?? []).map((s) => s.barcode),
    ...(order.lab_results ?? [])
      .map((r) => r.fhir_diagnostic_report_id)
      .filter((v): v is string => Boolean(v)),
  ];

  // Audit trail bersifat pelengkap: bila gagal, detail order tetap dikirim.
  const quoted = relatedIds.map((v) => `"${v.replace(/"/g, '')}"`).join(',');
  const { data: auditData } = await supabase
    .from('audit_logs')
    .select('*')
    .or(`resource_id.in.(${quoted}),metadata->>order_id.eq.${order.id}`)
    .order('created_at', { ascending: true });

  return buildResponse(
    'supabase',
    {
      ...order,
      specimens: order.specimens ?? [],
      lab_results: order.lab_results ?? [],
    },
    (auditData as AuditLog[] | null) ?? []
  );
}

/**
 * PATCH /api/orders/[id]
 * Mengedit atau membatalkan order CPOE dari Portal Dokter Pengirim.
 * - action: 'edit'   -> hanya saat status === 'ordered' (sebelum spesimen diterima)
 * - action: 'cancel' -> saat status 'ordered' atau 'specimen_collected' (wajib alasan)
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await params;
  const id = decodeURIComponent(rawId).trim();
  const byUuid = isUuid(id);

  const body = await readJsonBody(request);
  if (!body) {
    return badRequest('Body request harus berupa objek JSON yang valid.');
  }

  const callerRole = resolveRequestRole(request.headers, body.actor_role);
  if (!canAct(callerRole, 'portal_dokter')) {
    await recordAuditLog({
      actorName: trimOrNull(body.actor_name) ?? 'Pengguna Tidak Berwenang',
      actorRole: callerRole ?? 'Tidak diketahui',
      action: 'ORDER_MODIFY_DENIED',
      resourceType: 'lab_orders',
      resourceId: id,
      metadata: { action: body.action ?? 'unknown', reason: 'role_not_allowed' },
    });
    return NextResponse.json(
      {
        error:
          'Hanya Dokter Pengirim yang berwenang mengubah atau membatalkan order CPOE.',
      },
      { status: 403 }
    );
  }

  const action = body.action === 'cancel' ? 'cancel' : body.action === 'edit' ? 'edit' : null;
  if (!action) {
    return badRequest("Parameter `action` wajib bernilai 'edit' atau 'cancel'.");
  }

  const actorName = trimOrNull(body.actor_name) ?? 'Dokter Pengirim';

  // ---- Ambil order saat ini -------------------------------------------------
  let current: LabOrder | null = null;
  if (!isSupabaseConfigured) {
    current =
      MOCK_LAB_ORDERS.find((o) =>
        byUuid ? o.id === id : o.order_number === id
      ) ?? null;
  } else {
    const { data, error } = await supabase
      .from('lab_orders')
      .select('*, patient:patients(*), loinc_test:loinc_catalog(*)')
      .eq(byUuid ? 'id' : 'order_number', id)
      .maybeSingle();
    if (error) return serverError('Gagal mengambil data order.', error.message);
    current = data as LabOrder | null;
  }

  if (!current) {
    return notFound(`Order ${id} tidak ditemukan.`);
  }

  // ---- AKSI 1: EDIT ORDER (hanya saat status masih 'ordered') ---------------
  if (action === 'edit') {
    if (current.status !== 'ordered') {
      return conflict(
        `Order ${current.order_number} tidak dapat diedit karena statusnya sudah "${ORDER_STATUS_LABEL[current.status]}". Perubahan hanya diizinkan sebelum spesimen diterima lab.`
      );
    }

    const nextLoinc = trimOrNull(body.loinc_code) ?? current.loinc_code;
    const nextPriorityInput = body.priority ?? current.priority;
    const nextNotes =
      body.clinical_notes !== undefined
        ? trimOrNull(body.clinical_notes)
        : current.clinical_notes;

    const fieldErrors: Record<string, string> = {};
    if (!isLoincCode(nextLoinc)) {
      fieldErrors.loinc_code = 'Format kode LOINC tidak valid.';
    }
    if (!isOrderPriority(nextPriorityInput)) {
      fieldErrors.priority = `Harus salah satu dari: ${ORDER_PRIORITIES.join(', ')}.`;
    }
    if (nextNotes && nextNotes.length > 2000) {
      fieldErrors.clinical_notes = 'Catatan klinis maksimal 2000 karakter.';
    }
    if (Object.keys(fieldErrors).length > 0) {
      return badRequest('Validasi edit order gagal.', { fields: fieldErrors });
    }

    const validPriority = nextPriorityInput as OrderPriority;

    if (!isSupabaseConfigured) {
      const mockTest = MOCK_LOINC_CATALOG.find((l) => l.code === nextLoinc);
      if (!mockTest) {
        return notFound(`Kode LOINC ${nextLoinc} tidak ditemukan di katalog.`);
      }
      const updated: LabOrder = {
        ...current,
        loinc_code: nextLoinc,
        loinc_test: mockTest,
        priority: validPriority,
        clinical_notes: nextNotes,
      };
      const audit = await recordAuditLog({
        actorName,
        actorRole: callerRole as string,
        action: 'EDIT_LAB_ORDER',
        resourceType: 'lab_orders',
        resourceId: current.order_number,
        metadata: {
          order_id: current.id,
          before: {
            loinc_code: current.loinc_code,
            priority: current.priority,
            clinical_notes: current.clinical_notes,
          },
          after: {
            loinc_code: nextLoinc,
            priority: validPriority,
            clinical_notes: nextNotes,
          },
          mode: 'mock-fallback',
        },
      });
      return NextResponse.json({
        source: 'mock-fallback',
        data: updated,
        audit: audit.log,
      });
    }

    // Pastikan kode LOINC valid di Supabase
    if (nextLoinc !== current.loinc_code) {
      const { data: loincRow } = await supabase
        .from('loinc_catalog')
        .select('code')
        .eq('code', nextLoinc)
        .maybeSingle();
      if (!loincRow) {
        return notFound(`Kode LOINC ${nextLoinc} tidak terdaftar di katalog.`);
      }
    }

    const { data: updated, error: updateErr } = await supabase
      .from('lab_orders')
      .update({
        loinc_code: nextLoinc,
        priority: validPriority,
        clinical_notes: nextNotes,
      })
      .eq('id', current.id)
      .eq('status', 'ordered')
      .select('*, patient:patients(*), loinc_test:loinc_catalog(*)')
      .maybeSingle();

    if (updateErr) {
      return serverError('Gagal menyimpan perubahan order.', updateErr.message);
    }
    if (!updated) {
      return conflict(
        'Status order sudah berubah oleh petugas lab. Muat ulang halaman lalu periksa kembali.'
      );
    }

    const audit = await recordAuditLog({
      actorName,
      actorRole: callerRole as string,
      action: 'EDIT_LAB_ORDER',
      resourceType: 'lab_orders',
      resourceId: current.order_number,
      metadata: {
        order_id: current.id,
        before: {
          loinc_code: current.loinc_code,
          priority: current.priority,
          clinical_notes: current.clinical_notes,
        },
        after: {
          loinc_code: nextLoinc,
          priority: validPriority,
          clinical_notes: nextNotes,
        },
      },
    });

    return NextResponse.json({
      source: 'supabase',
      data: updated,
      audit: audit.log,
    });
  }

  // ---- AKSI 2: BATALKAN ORDER (saat 'ordered' atau 'specimen_collected') ----
  if (!['ordered', 'specimen_collected'].includes(current.status)) {
    return conflict(
      `Order ${current.order_number} tidak dapat dibatalkan karena sudah berstatus "${ORDER_STATUS_LABEL[current.status]}".`
    );
  }

  const reason = trimOrNull(body.reason);
  if (!reason || reason.length < 3) {
    return badRequest('Alasan pembatalan wajib diisi (minimal 3 karakter).');
  }

  const cancelStamp = `[DIBATALKAN oleh ${actorName}: ${reason}]`;
  const mergedNotes = current.clinical_notes
    ? `${current.clinical_notes} | ${cancelStamp}`
    : cancelStamp;

  if (!isSupabaseConfigured) {
    const updated: LabOrder = {
      ...current,
      status: 'rejected',
      clinical_notes: mergedNotes,
    };
    const audit = await recordAuditLog({
      actorName,
      actorRole: callerRole as string,
      action: 'CANCEL_LAB_ORDER',
      resourceType: 'lab_orders',
      resourceId: current.order_number,
      metadata: {
        order_id: current.id,
        from_status: current.status,
        to_status: 'rejected',
        reason,
        mode: 'mock-fallback',
      },
    });
    return NextResponse.json({
      source: 'mock-fallback',
      data: updated,
      audit: audit.log,
    });
  }

  const { data: cancelled, error: cancelErr } = await supabase
    .from('lab_orders')
    .update({
      status: 'rejected',
      clinical_notes: mergedNotes,
    })
    .eq('id', current.id)
    .eq('status', current.status)
    .select('*, patient:patients(*), loinc_test:loinc_catalog(*)')
    .maybeSingle();

  if (cancelErr) {
    return serverError('Gagal membatalkan order.', cancelErr.message);
  }
  if (!cancelled) {
    return conflict(
      'Status order sudah berubah oleh petugas lain. Muat ulang data lalu coba lagi.'
    );
  }

  const audit = await recordAuditLog({
    actorName,
    actorRole: callerRole as string,
    action: 'CANCEL_LAB_ORDER',
    resourceType: 'lab_orders',
    resourceId: current.order_number,
    metadata: {
      order_id: current.id,
      from_status: current.status,
      to_status: 'rejected',
      reason,
    },
  });

  return NextResponse.json({
    source: 'supabase',
    data: cancelled,
    audit: audit.log,
  });
}
