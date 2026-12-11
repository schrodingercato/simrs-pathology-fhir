import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import {
  MOCK_LAB_ORDERS,
  MOCK_SPECIMENS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  LabOrder,
  LoincTest,
  OrderStatus,
  Specimen,
  SpecimenStatus,
} from '@/types/simrs';
import {
  PG_UNIQUE_VIOLATION,
  SPECIMEN_STATUSES,
  STANDARD_REJECTION_REASONS,
  badRequest,
  conflict,
  generateSpecimenBarcode,
  isSnomedCode,
  isSpecimenStatus,
  isUuid,
  isValidBarcode,
  notFound,
  readJsonBody,
  readListParam,
  serverError,
  trimOrNull,
} from '../_lib/helpers';

/**
 * REST API SPECIMENS (Anggota 3) — src/app/api/orders/specimens/route.ts
 * ----------------------------------------------------------------------------
 * GET  /api/orders/specimens   Daftar spesimen + info order & pasien.
 * POST /api/orders/specimens   Penerimaan / penolakan spesimen (pre-analitik).
 */

const SPECIMEN_SELECT = `
  *,
  order:lab_orders(
    *,
    patient:patients(*),
    loinc_test:loinc_catalog(*)
  )
`;

/** Order hanya boleh menerima spesimen pada status-status ini. */
const ORDER_STATUSES_ACCEPTING_SPECIMEN: OrderStatus[] = [
  'ordered',
  'specimen_collected',
  'rejected', // pengambilan ulang setelah spesimen sebelumnya ditolak
];

// ============================================================================
// GET /api/orders/specimens
// Query yang didukung:
//   ?order_id=<uuid>
//   ?barcode=SPEC-2026-0001
//   ?status=acceptable         (boleh banyak: ?status=hemolyzed,rejected)
// ============================================================================
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const orderId = trimOrNull(params.get('order_id'));
  const barcode = trimOrNull(params.get('barcode'))?.toUpperCase() ?? null;
  const statuses = readListParam(params, 'status');

  if (orderId && !isUuid(orderId)) {
    return badRequest('order_id harus berformat UUID.');
  }
  const invalidStatus = statuses.find((s) => !isSpecimenStatus(s));
  if (invalidStatus) {
    return badRequest(`Nilai status spesimen tidak dikenal: "${invalidStatus}".`, {
      allowed: SPECIMEN_STATUSES,
    });
  }

  const filters = { order_id: orderId, barcode, status: statuses };

  if (!isSupabaseConfigured) {
    const data = MOCK_SPECIMENS.filter(
      (s) =>
        (!orderId || s.order_id === orderId) &&
        (!barcode || s.barcode === barcode) &&
        (statuses.length === 0 || statuses.includes(s.status))
    ).map((s) => ({
      ...s,
      order: MOCK_LAB_ORDERS.find((o) => o.id === s.order_id) ?? null,
    }));

    return NextResponse.json({
      source: 'mock-fallback',
      count: data.length,
      filters,
      data,
    });
  }

  let query = supabase
    .from('specimens')
    .select(SPECIMEN_SELECT)
    .order('received_at', { ascending: false, nullsFirst: false });

  if (orderId) query = query.eq('order_id', orderId);
  if (barcode) query = query.eq('barcode', barcode);
  if (statuses.length > 0) query = query.in('status', statuses);

  const { data, error } = await query;

  if (error) {
    return serverError('Gagal mengambil data specimens', error.message);
  }

  return NextResponse.json({
    source: 'supabase',
    count: data?.length ?? 0,
    filters,
    data: data ?? [],
  });
}

// ============================================================================
// POST /api/orders/specimens
// Body: {
//   order_id,                  UUID order
//   snomed_code,               kode SNOMED CT spesimen (angka 6-18 digit)
//   status?,                   acceptable | hemolyzed | insufficient | rejected
//   barcode?,                  jika kosong, dibuatkan otomatis
//   rejection_reason?,         WAJIB bila status bukan 'acceptable'
//   rejection_reason_code?,    alternatif: kode baku (lihat /rejection-reasons)
//   handled_by,                nama petugas ATLM
//   collected_at?              waktu pengambilan (ISO 8601), default sekarang
// }
// ============================================================================
export async function POST(request: NextRequest) {
  const body = await readJsonBody(request);
  if (!body) {
    return badRequest('Body request harus berupa objek JSON yang valid.');
  }

  const orderId = trimOrNull(body.order_id);
  const snomedCode = trimOrNull(body.snomed_code);
  const statusInput = body.status ?? 'acceptable';
  const barcodeInput = trimOrNull(body.barcode)?.toUpperCase() ?? null;
  const handledBy = trimOrNull(body.handled_by);
  const reasonCode = trimOrNull(body.rejection_reason_code)?.toUpperCase() ?? null;
  const collectedAtInput = trimOrNull(body.collected_at);

  // Alasan penolakan: teks bebas, atau diterjemahkan dari kode baku.
  const reasonFromCode = reasonCode ? STANDARD_REJECTION_REASONS[reasonCode] : null;
  const rejectionReason = trimOrNull(body.rejection_reason) ?? reasonFromCode ?? null;

  // ---- Validasi format ------------------------------------------------------
  const fieldErrors: Record<string, string> = {};
  if (!orderId) fieldErrors.order_id = 'Wajib diisi.';
  else if (!isUuid(orderId)) fieldErrors.order_id = 'Harus berformat UUID.';

  if (!snomedCode) fieldErrors.snomed_code = 'Wajib diisi.';
  else if (!isSnomedCode(snomedCode))
    fieldErrors.snomed_code =
      'Kode SNOMED CT harus berupa 6-18 digit angka (contoh: 119297000).';

  if (!isSpecimenStatus(statusInput))
    fieldErrors.status = `Harus salah satu dari: ${SPECIMEN_STATUSES.join(', ')}.`;

  if (barcodeInput && !isValidBarcode(barcodeInput))
    fieldErrors.barcode =
      'Barcode hanya boleh huruf, angka, dan tanda hubung (4-50 karakter).';

  if (!handledBy) fieldErrors.handled_by = 'Wajib diisi (nama petugas ATLM).';

  if (reasonCode && !reasonFromCode)
    fieldErrors.rejection_reason_code = `Kode tidak dikenal. Pilihan: ${Object.keys(
      STANDARD_REJECTION_REASONS
    ).join(', ')}.`;

  if (isSpecimenStatus(statusInput) && statusInput !== 'acceptable' && !rejectionReason)
    fieldErrors.rejection_reason = `Alasan penolakan wajib diisi untuk status '${statusInput}'.`;

  let collectedAt = new Date().toISOString();
  if (collectedAtInput) {
    const parsed = new Date(collectedAtInput);
    if (Number.isNaN(parsed.getTime())) {
      fieldErrors.collected_at = 'Format waktu tidak valid (gunakan ISO 8601).';
    } else if (parsed.getTime() > Date.now() + 60_000) {
      fieldErrors.collected_at = 'Waktu pengambilan tidak boleh di masa depan.';
    } else {
      collectedAt = parsed.toISOString();
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return badRequest('Validasi input spesimen gagal.', { fields: fieldErrors });
  }

  const validOrderId = orderId as string;
  const validSnomed = snomedCode as string;
  const validHandledBy = handledBy as string;
  const status = statusInput as SpecimenStatus;
  const isAccepted = status === 'acceptable';
  const receivedAt = new Date().toISOString();

  // ---- Ambil order terkait ----------------------------------------------------
  type OrderLookup = Pick<LabOrder, 'id' | 'order_number' | 'status'> & {
    loinc_test?: Pick<LoincTest, 'snomed_specimen_code' | 'specimen_name'> | null;
  };
  let order: OrderLookup | null = null;

  if (!isSupabaseConfigured) {
    order = MOCK_LAB_ORDERS.find((o) => o.id === validOrderId) ?? null;
  } else {
    const { data, error } = await supabase
      .from('lab_orders')
      .select('id, order_number, status, loinc_test:loinc_catalog(snomed_specimen_code, specimen_name)')
      .eq('id', validOrderId)
      .maybeSingle();
    if (error) return serverError('Gagal mengambil data order.', error.message);
    order = data as OrderLookup | null;
  }

  if (!order) {
    return notFound(`Order ${validOrderId} tidak ditemukan.`);
  }

  if (!ORDER_STATUSES_ACCEPTING_SPECIMEN.includes(order.status)) {
    return conflict(
      `Order ${order.order_number} berstatus '${order.status}' dan tidak dapat menerima spesimen baru.`,
      { current_status: order.status, accepted_statuses: ORDER_STATUSES_ACCEPTING_SPECIMEN }
    );
  }

  // Peringatan bila jenis spesimen tidak sesuai dengan yang diminta katalog LOINC.
  const warnings: string[] = [];
  const expectedSnomed = order.loinc_test?.snomed_specimen_code;
  if (expectedSnomed && expectedSnomed !== validSnomed) {
    warnings.push(
      `Kode SNOMED spesimen (${validSnomed}) berbeda dari yang diharapkan pemeriksaan ini (${expectedSnomed} - ${order.loinc_test?.specimen_name ?? 'spesimen'}).`
    );
  }

  // Status order berikutnya:
  //  - spesimen diterima -> specimen_collected
  //  - spesimen ditolak  -> rejected, KECUALI order sudah punya spesimen layak
  //    (status specimen_collected), maka status order dipertahankan.
  const nextOrderStatus: OrderStatus = isAccepted
    ? 'specimen_collected'
    : order.status === 'specimen_collected'
      ? 'specimen_collected'
      : 'rejected';

  const auditAction = isAccepted ? 'RECEIVE_SPECIMEN' : 'REJECT_SPECIMEN';

  // ---- Mode Demo ------------------------------------------------------------
  if (!isSupabaseConfigured) {
    const barcode = barcodeInput ?? generateSpecimenBarcode();
    if (MOCK_SPECIMENS.some((s) => s.barcode === barcode)) {
      return conflict(`Barcode ${barcode} sudah terdaftar pada spesimen lain.`);
    }

    const simulatedSpecimen: Specimen = {
      id: crypto.randomUUID(),
      barcode,
      order_id: validOrderId,
      snomed_code: validSnomed,
      status,
      rejection_reason: isAccepted ? null : rejectionReason,
      collected_at: collectedAt,
      received_at: receivedAt,
      handled_by: validHandledBy,
    };

    const audit = await recordAuditLog({
      actorName: validHandledBy,
      actorRole: 'Analis Lab / ATLM',
      action: auditAction,
      resourceType: 'specimens',
      resourceId: barcode,
      metadata: {
        order_id: validOrderId,
        order_number: order.order_number,
        snomed_code: validSnomed,
        status,
        rejection_reason: simulatedSpecimen.rejection_reason,
        order_status_updated_to: nextOrderStatus,
        mode: 'mock-fallback',
      },
    });

    return NextResponse.json(
      {
        source: 'mock-fallback',
        data: simulatedSpecimen,
        order_status: nextOrderStatus,
        warnings,
        audit: audit.log,
      },
      { status: 201 }
    );
  }

  // ---- Mode Supabase --------------------------------------------------------
  if (barcodeInput) {
    const { data: existing, error } = await supabase
      .from('specimens')
      .select('id, order_id')
      .eq('barcode', barcodeInput)
      .maybeSingle();
    if (error) return serverError('Gagal memeriksa keunikan barcode.', error.message);
    if (existing) {
      return conflict(`Barcode ${barcodeInput} sudah terdaftar pada spesimen lain.`, {
        existing_order_id: existing.order_id,
      });
    }
  }

  let inserted: Specimen | null = null;
  const MAX_ATTEMPTS = barcodeInput ? 1 : 3;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const barcode = barcodeInput ?? generateSpecimenBarcode();
    const { data, error } = await supabase
      .from('specimens')
      .insert({
        barcode,
        order_id: validOrderId,
        snomed_code: validSnomed,
        status,
        rejection_reason: isAccepted ? null : rejectionReason,
        collected_at: collectedAt,
        received_at: receivedAt,
        handled_by: validHandledBy,
      })
      .select()
      .single();

    if (error?.code === PG_UNIQUE_VIOLATION) {
      if (barcodeInput) {
        return conflict(`Barcode ${barcodeInput} sudah terdaftar pada spesimen lain.`);
      }
      continue; // barcode otomatis bentrok, coba buat lagi
    }
    if (error) return serverError('Gagal menyimpan spesimen', error.message);
    inserted = data as Specimen;
    break;
  }

  if (!inserted) {
    return serverError('Gagal membuat barcode unik. Silakan coba lagi.');
  }

  let orderUpdateError: string | null = null;
  if (nextOrderStatus !== order.status) {
    const { error } = await supabase
      .from('lab_orders')
      .update({ status: nextOrderStatus })
      .eq('id', validOrderId);
    if (error) {
      orderUpdateError = error.message;
      warnings.push(`Spesimen tersimpan, tetapi status order gagal diperbarui: ${error.message}`);
    }
  }

  const audit = await recordAuditLog({
    actorName: validHandledBy,
    actorRole: 'Analis Lab / ATLM',
    action: auditAction,
    resourceType: 'specimens',
    resourceId: inserted.barcode,
    metadata: {
      order_id: validOrderId,
      order_number: order.order_number,
      snomed_code: validSnomed,
      status,
      rejection_reason: inserted.rejection_reason,
      order_status_updated_to: orderUpdateError ? order.status : nextOrderStatus,
    },
  });

  return NextResponse.json(
    {
      source: 'supabase',
      data: inserted,
      order_status: orderUpdateError ? order.status : nextOrderStatus,
      warnings,
      audit: audit.log,
    },
    { status: 201 }
  );
}
