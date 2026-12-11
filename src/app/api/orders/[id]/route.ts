import { NextRequest, NextResponse } from 'next/server';
import { evaluateTatStatus } from '@/lib/clinical';
import {
  MOCK_AUDIT_LOGS,
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_SPECIMENS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { AuditLog, LabOrder, LabResult, Specimen } from '@/types/simrs';
import {
  ALLOWED_STATUS_TRANSITIONS,
  ORDER_STATUS_LABEL,
  isUuid,
  notFound,
  serverError,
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
