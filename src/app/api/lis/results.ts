import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { recordAuditLog } from '@/lib/audit';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { LabResult, OrderStatus } from '@/types/simrs';
import type { LisAccess } from './auth';
import { LisError } from './shared';

export type ResultStatus = Extract<OrderStatus, 'preliminary' | 'final' | 'amended'>;
type ResultInput = Omit<LabResult, 'id' | 'version' | 'verified_at' | 'verified_by'> & {
  fhir_diagnostic_report_id: string;
};

// Result-bearing transitions from Orders. Same-state reports are handled as replays or versioned edits.
const resultTransitions: Record<OrderStatus, readonly ResultStatus[]> = {
  ordered: [],
  specimen_collected: [],
  in_progress: ['preliminary', 'final'],
  preliminary: ['preliminary', 'final', 'amended'],
  final: ['final', 'amended'],
  amended: ['amended'],
  rejected: [],
};

function resultId(orderId: string) {
  const hash = createHash('sha256').update(`simrs:lis:result:${orderId}`).digest('hex');
  // The existing primary key prevents two first inserts by LIS for the same order.
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function resultVersion(request: Request) {
  const header = request.headers.get('If-Match');
  if (header === null) return undefined;
  const match = /^(?:W\/)?"([1-9]\d*)"$/.exec(header);
  const version = Number(match?.[1]);
  if (!Number.isSafeInteger(version)) throw new LisError(400, 'If-Match harus memuat versi hasil.');
  return version;
}

export async function processResult(
  { db, actor }: LisAccess,
  input: ResultInput,
  nextStatus: ResultStatus,
  options: { simulate?: boolean; commit: boolean; expectedVersion?: number; reason?: string },
) {
  const { simulate, commit, expectedVersion } = options;
  let data: LabResult | null = null;
  let observedStatus: OrderStatus | null = null;
  let stateError: { status: number; error: string } | undefined;
  const reportId = input.fhir_diagnostic_report_id;

  if (commit && isSupabaseConfigured) {
    const { data: order, error: readError } = await db
      .from('lab_orders').select('status').eq('id', input.order_id).maybeSingle();
    if (readError) throw new LisError(503, 'Gagal memeriksa status order.');
    if (!order) throw new LisError(404, 'Order tidak ditemukan.');
    const status = order.status as OrderStatus;
    if (!resultTransitions[status]?.includes(nextStatus)) {
      throw new LisError(409, 'Transisi status hasil tidak diizinkan oleh alur Orders.');
    }

    const { data: rows, error: lookupError } = await db
      .from('lab_results').select('*').eq('order_id', input.order_id).limit(2);
    if (lookupError) throw new LisError(503, 'Gagal memeriksa hasil LIS sebelumnya.');
    if (rows.length > 1) throw new LisError(409, 'Order memiliki beberapa hasil. Rekonsiliasi diperlukan.');
    const existing = rows[0] as LabResult | undefined;
    if ((existing?.verified_by || existing?.verified_at) && nextStatus === 'preliminary') {
      throw new LisError(409, 'Hasil terverifikasi tidak dapat ditimpa oleh laporan preliminary.');
    }

    const verifiedBy = nextStatus === 'preliminary' ? null : actor.id;
    const updates = { ...input, verified_by: verifiedBy };
    const unchanged = existing && Object.entries(updates).every(([key, value]) =>
      isDeepStrictEqual(existing[key as keyof LabResult], value)
    );

    if (unchanged) {
      data = existing;
    } else {
      if (status === 'final' && nextStatus === 'final') {
        throw new LisError(409, 'Perubahan hasil final harus dikirim sebagai revisi.');
      }
      if (existing && simulate) {
        throw new LisError(409, 'Order sudah memiliki hasil. Simulasi tidak dapat mengganti hasil tersimpan.');
      }
      if (expectedVersion !== undefined && existing?.version !== expectedVersion) {
        throw new LisError(412, 'Versi hasil telah berubah.');
      }
      if (existing && (status === nextStatus || nextStatus === 'amended') && expectedVersion === undefined) {
        throw new LisError(428, 'Sertakan If-Match untuk mengubah hasil pada status yang sama atau mengirim revisi.');
      }
      if (!existing && (status === 'final' || status === 'amended' || nextStatus === 'amended')) {
        throw new LisError(409, 'Hasil awal harus tersedia sebelum mengirim revisi.');
      }

      const verifiedAt = verifiedBy ? new Date().toISOString() : null;
      if (existing) {
        const { data: updated, error } = await db.from('lab_results')
          .update({ ...updates, verified_at: verifiedAt, version: existing.version + 1 })
          .eq('id', existing.id)
          .eq('version', existing.version)
          .select()
          .maybeSingle();
        if (error) throw new LisError(503, 'Gagal memperbarui hasil LIS.', { report_id: reportId, stage: 'result' });
        if (!updated) throw new LisError(409, 'Hasil LIS sudah berubah. Periksa versi terbaru.');
        data = updated as LabResult;
      } else {
        const { data: inserted, error } = await db.from('lab_results')
          .insert({ id: resultId(input.order_id), ...updates, verified_at: verifiedAt })
          .select()
          .single();
        if (error?.code === '23505') throw new LisError(409, 'Order sudah memiliki hasil. Periksa hasil sebelum mengulang.');
        if (error) throw new LisError(503, 'Gagal menyimpan hasil LIS.', { report_id: reportId, stage: 'result' });
        data = inserted as LabResult;
      }
    }

    // Compare the order status separately from the result version. The schema has no transaction RPC.
    const { data: orderAfter, error } = await db.from('lab_orders')
      .update({ status: nextStatus })
      .eq('id', input.order_id)
      .eq('status', status)
      .select('id')
      .maybeSingle();
    if (orderAfter && !error) observedStatus = nextStatus;
    else stateError = {
      status: error ? 503 : 409,
      error: 'Hasil tersimpan, tetapi status order belum terkonfirmasi.',
    };
  }

  const audit = await recordAuditLog({
    actorName: actor.id,
    actorRole: actor.role,
    action: simulate ? 'SIMULATE_ANALYZER_RUN' : 'RECEIVE_FHIR_DIAGNOSTIC_REPORT',
    resourceType: 'lab_results',
    resourceId: reportId,
    metadata: {
      order_id: input.order_id || null,
      abnormal_flag: input.abnormal_flag,
      mode: !isSupabaseConfigured ? 'mock-fallback' : commit ? 'supabase' : 'preview',
      stored: Boolean(data),
      result_version: data?.version ?? null,
      order_status_updated_to: observedStatus,
      reason: options.reason ?? null,
    },
  });

  const operation = {
    fhir_diagnostic_report_id: reportId,
    stored: Boolean(data),
    result_version: data?.version ?? null,
    order_status_updated_to: observedStatus,
    audit_persisted: audit.persisted,
  };
  if (stateError) throw new LisError(stateError.status, stateError.error, { ...operation, stage: 'order' });
  if (!audit.ok || (isSupabaseConfigured && !audit.persisted)) {
    throw new LisError(503, 'Audit LIS gagal disimpan.', { ...operation, stage: 'audit' });
  }

  return {
    source: isSupabaseConfigured ? 'supabase' : 'mock-fallback',
    ...operation,
    data,
    audit: audit.log,
  };
}
